import { FileHandle, open } from "fs/promises";
import { isIPv4, isIPv6 } from "net";

const METADATA_MARKER = Buffer.concat([Buffer.from([0xab, 0xcd, 0xef]), Buffer.from("MaxMind.com")]);
const METADATA_MAX_LENGTH = 128 * 1024;
const TREE_END_LENGTH = 16;
const BLOCK_LENGTH = 4096;

const POINTER = 1, STRING = 2, UINT16 = 5, UINT32 = 6, MAP = 7, ARRAY = 11, BOOLEAN = 14;

// Looks up addresses in a MaxMind DB file (https://maxmind.github.io/MaxMind-DB/), whose tree must be an IPv6 one. Read from
// the disk as each lookup needs it, never loaded: the server's memory couldn't hold such a file (see max_memory_restart
// in ecosystem.config.js). Nothing is kept between lookups, so the file may be replaced at any time.
const MmdbUtil =
{
    // What the file holds of the address, its strings and small numbers alone; undefined if nothing.
    find: async (filePath: string, ip: string): Promise<unknown> =>
    {
        const address = toBytes(ip);
        if (address == undefined)
            return undefined;

        const file = await open(filePath);
        try
        {
            const {nodeCount, recordSize} = await readMetadata(file);
            const read = createBlockReader(file);
            const nodeLength = recordSize / 4;

            let record = 0;
            for (let i = 0; i < 128 && record < nodeCount; ++i)
            {
                const bit = (address[i >> 3] >> (7 - (i & 7))) & 1;
                record = getRecord(await read(record * nodeLength, nodeLength), bit, recordSize);
            }
            if (record <= nodeCount)
                return undefined;

            const dataStart = nodeCount * nodeLength + TREE_END_LENGTH;
            return (await decode(read, dataStart, dataStart + record - nodeCount - TREE_END_LENGTH)).value;
        }
        finally
        {
            await file.close();
        }
    },
}

// The address in 16 bytes, an IPv4 one after 12 zeros, as the tree holds it.
function toBytes(ip: string): number[] | undefined
{
    const unmapped = ip.replace(/^::ffff:(?=\d+\.)/i, "");
    if (isIPv4(unmapped))
        return [...new Array(12).fill(0), ...unmapped.split(".").map(Number)];
    if (!isIPv6(ip) || ip.includes("%"))
        return undefined;

    // URL writes any form of an address as hexadecimal groups, with at most one "::".
    const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::")
        .map(part => part.split(":").filter(group => group != "").map(group => parseInt(group, 16)));
    const groups = [...head, ...new Array(8 - head.length - (tail?.length ?? 0)).fill(0), ...(tail ?? [])];
    return groups.flatMap(group => [group >> 8, group & 255]);
}

async function readMetadata(file: FileHandle): Promise<{nodeCount: number, recordSize: number}>
{
    const {size} = await file.stat();
    const length = Math.min(size, METADATA_MAX_LENGTH);
    const {buffer} = await file.read(Buffer.alloc(length), 0, length, size - length);
    const markerIndex = buffer.lastIndexOf(METADATA_MARKER);
    if (markerIndex < 0)
        throw new Error("Not a MaxMind DB file");

    const start = markerIndex + METADATA_MARKER.length;
    const metadata = (await decode(async (offset, length) => buffer.subarray(offset, offset + length), start, start)).value;
    if (metadata.ip_version != 6 || ![24, 28, 32].includes(metadata.record_size))
        throw new Error(`Unsupported MaxMind DB file (IPv${metadata.ip_version}, records of ${metadata.record_size} bits)`);
    return {nodeCount: metadata.node_count, recordSize: metadata.record_size};
}

// Reads whole blocks, each once: a lookup's reads are small, and many of them close together.
function createBlockReader(file: FileHandle): (offset: number, length: number) => Promise<Buffer>
{
    const blocks = new Map<number, Buffer>();
    return async (offset, length) => {
        const parts: Buffer[] = [];
        const firstIndex = Math.floor(offset / BLOCK_LENGTH);
        for (let index = firstIndex; index * BLOCK_LENGTH < offset + length; ++index)
        {
            let block = blocks.get(index);
            if (block == undefined)
            {
                const {buffer, bytesRead} = await file.read(Buffer.alloc(BLOCK_LENGTH), 0, BLOCK_LENGTH, index * BLOCK_LENGTH);
                block = buffer.subarray(0, bytesRead);
                blocks.set(index, block);
            }
            parts.push(block);
        }
        const start = offset - firstIndex * BLOCK_LENGTH;
        return (parts.length == 1 ? parts[0] : Buffer.concat(parts)).subarray(start, start + length);
    };
}

// One of a node's two records. Of 28 bits, their highest four share the byte between them.
function getRecord(node: Buffer, bit: number, recordSize: number): number
{
    if (recordSize == 28)
    {
        const high = (bit == 0) ? node[3] >> 4 : node[3] & 15;
        return high * 2 ** 24 + node.readUIntBE(bit * 4, 3);
    }
    const length = recordSize / 8;
    return node.readUIntBE(bit * length, length);
}

// The value at the offset, and where the next one begins. Pointers count from the start of their section.
async function decode(read: (offset: number, length: number) => Promise<Buffer>, sectionStart: number,
    offset: number): Promise<{value: any, end: number}>
{
    const control = (await read(offset++, 1))[0];
    let type = control >> 5;

    if (type == POINTER)
    {
        const lengthCode = (control >> 3) & 3;
        const length = lengthCode + 1;
        const low = (await read(offset, length)).readUIntBE(0, length);
        const pointer = (lengthCode == 3) ? low : (control & 7) * 2 ** (8 * length) + low + [0, 2048, 526336][lengthCode];
        return {value: (await decode(read, sectionStart, sectionStart + pointer)).value, end: offset + length};
    }
    if (type == 0)
        type = 7 + (await read(offset++, 1))[0];

    let size = control & 31;
    if (size > 28)
    {
        const length = size - 28;
        size = [29, 285, 65821][length - 1] + (await read(offset, length)).readUIntBE(0, length);
        offset += length;
    }

    if (type == MAP || type == ARRAY)
    {
        const value: any = (type == MAP) ? {} : [];
        for (let i = 0; i < size; ++i)
        {
            let key: string | number = i;
            if (type == MAP)
                ({value: key, end: offset} = await decode(read, sectionStart, offset));
            ({value: value[key], end: offset} = await decode(read, sectionStart, offset));
        }
        return {value, end: offset};
    }
    if (type == BOOLEAN)
        return {value: size != 0, end: offset};

    const end = offset + size;
    if (type == STRING)
        return {value: (await read(offset, size)).toString("utf8"), end};
    if (type == UINT16 || type == UINT32)
        return {value: (size == 0) ? 0 : (await read(offset, size)).readUIntBE(0, size), end};
    return {value: undefined, end};
}

export default MmdbUtil;
