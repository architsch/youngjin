/**
 * A small MaxMind DB file of our own, laid out as DB-IP's City Lite is (see MmdbUtil): places by the whole bytes that
 * their addresses, of 16 bytes each, begin with.
 */
const RECORD_SIZE = 28;

function encode(value: string | number | object): Buffer
{
    if (typeof value == "string")
    {
        const text = Buffer.from(value);
        return Buffer.concat([Buffer.from([(2 << 5) | text.length]), text]);
    }
    if (typeof value == "number")
        return Buffer.from([(6 << 5) | 4, value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255]);
    const entries = Object.entries(value);
    return Buffer.concat([Buffer.from([(7 << 5) | entries.length]), ...entries.flat().map(encode)]);
}

export default function buildIpRegionFile(places: {prefix: number[], country: string, city: string}[]): Buffer
{
    // A node's record is another node, a place's (negative) number, or nothing.
    const nodes: (number | undefined)[][] = [[undefined, undefined]];
    const data: Buffer[] = [];
    places.forEach(({prefix, country, city}, placeIndex) => {
        const bits = prefix.flatMap(byte => [...byte.toString(2).padStart(8, "0")].map(Number));
        let node = 0;
        for (const bit of bits.slice(0, -1))
            node = (nodes[node][bit] ??= nodes.push([undefined, undefined]) - 1);
        nodes[node][bits[bits.length - 1]] = -1 - placeIndex;
        data.push(encode({city: {names: {en: city}}, country: {iso_code: "??", names: {en: country}}}));
    });

    const toRecord = (record: number | undefined) => {
        if (record == undefined)
            return nodes.length;
        return (record >= 0) ? record : nodes.length + 16 + Buffer.concat(data.slice(0, -1 - record)).length;
    };
    const tree = nodes.map(records => {
        const [left, right] = records.map(toRecord);
        return Buffer.from([left >> 16, left >> 8, left, ((left >> 24) << 4) | (right >> 24), right >> 16, right >> 8, right]);
    });
    return Buffer.concat([...tree, Buffer.alloc(16), ...data, Buffer.from([0xab, 0xcd, 0xef]), Buffer.from("MaxMind.com"),
        encode({ip_version: 6, node_count: nodes.length, record_size: RECORD_SIZE})]);
}
