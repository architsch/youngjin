import * as THREE from "three";
import AABB3 from "../../../../shared/math/types/aabb3";
import ObjectTypeConfigMap from "../../../../shared/object/maps/objectTypeConfigMap";
import AdminPrefsUtil from "../../../../shared/object/util/adminPrefsUtil";
import PhysicsRoom from "../../../../shared/physics/types/physicsRoom";
import PrecipitationCoverUtil, { PRECIPITATION_COVER_HEIGHT, PRECIPITATION_COVER_WIDTH }
    from "../util/precipitationCoverUtil";
import { PrecipitationCoverRect } from "../types/precipitationCoverRect";
import { PrecipitationStampedBox } from "../types/precipitationStampedBox";

const NUM_TEXELS = PRECIPITATION_COVER_WIDTH * PRECIPITATION_COVER_HEIGHT;

// Past this many rows changed in a frame, the whole map is sent to the GPU at once: each row goes in a call of its own.
const MAX_ROWS_SENT_APART = 48;

// What rain and snow fall onto in the room on screen (see PrecipitationCoverUtil), kept up to date as a texture:
// its blocks and floor, read anew when they or the slant change, and over them the colliders of whatever is drawn
// in it (as PhysicsManager.isLineClearOfObjects takes them), of which only those that moved are put in again.
export default class PrecipitationCoverMap
{
    readonly texture: THREE.DataTexture;

    // The blocks and the floor alone, which a box that moved is taken out against.
    private readonly blockTexels = new Float32Array(4 * NUM_TEXELS);
    private readonly blockDepths = new Float32Array(NUM_TEXELS);
    private readonly texels = new Float32Array(4 * NUM_TEXELS);
    private readonly depths = new Float32Array(NUM_TEXELS);

    private readonly stampedById = new Map<string, PrecipitationStampedBox>();
    private readonly moved: PrecipitationStampedBox[] = [];
    private readonly changedRects: PrecipitationCoverRect[] = [];
    private numChangedRects = 0;
    private readonly clipRect: PrecipitationCoverRect = {minX: 0, minZ: 0, maxX: 0, maxZ: 0};
    private readonly castsByTypeIndex: boolean[] = [];

    private slantX = NaN;
    private slantZ = NaN;
    private rebuildRequested = true;
    // Until the GPU has the whole map, no part of it is sent alone.
    private wholeUploadPending = true;
    private pass = 0;

    constructor()
    {
        this.texture = new THREE.DataTexture(this.texels, PRECIPITATION_COVER_WIDTH, PRECIPITATION_COVER_HEIGHT,
            THREE.RGBAFormat, THREE.FloatType);
        this.texture.magFilter = THREE.NearestFilter;
        this.texture.minFilter = THREE.NearestFilter;
        this.texture.generateMipmaps = false;
        this.texture.onUpdate = () => { this.wholeUploadPending = false; };
    }

    // The blocks are read anew at the next update: for a room whose shape changed, another room, or a GPU that lost
    // the texture.
    requestRebuild(): void
    {
        this.rebuildRequested = true;
    }

    update(physicsRoom: PhysicsRoom, slantX: number, slantZ: number): void
    {
        if (this.rebuildRequested || slantX != this.slantX || slantZ != this.slantZ)
        {
            this.rebuild(physicsRoom, slantX, slantZ);
            return;
        }

        // Taken out where they were (if anything fell on them there), then put in where they are.
        ++this.pass;
        this.moved.length = 0;
        this.numChangedRects = 0;
        for (const objectId in physicsRoom.objectById)
        {
            const box = this.getCastingBox(physicsRoom, objectId);
            if (box == undefined)
                continue;
            let stamped = this.stampedById.get(objectId);
            if (stamped == undefined)
            {
                stamped = makeStampedBox();
                this.stampedById.set(objectId, stamped);
            }
            else if (boxesAreEqual(stamped.box, box))
            {
                stamped.seenInPass = this.pass;
                continue;
            }
            else if (stamped.isMet)
                this.addChangedRect(stamped.rect);
            this.remember(stamped, box);
            this.moved.push(stamped);
        }
        for (const [objectId, stamped] of this.stampedById)
        {
            if (stamped.seenInPass == this.pass)
                continue;
            if (stamped.isMet)
                this.addChangedRect(stamped.rect);
            this.stampedById.delete(objectId);
        }

        const numRestoredRects = this.numChangedRects;
        for (let i = 0; i < numRestoredRects; ++i)
            this.restore(this.changedRects[i]);
        for (const stamped of this.moved)
        {
            if (stamped.hasRect && PrecipitationCoverUtil.stampBox(stamped.box, slantX, slantZ, this.texels, this.depths,
                stamped.rect))
            {
                stamped.isMet = true;
                this.addChangedRect(stamped.rect);
            }
        }
        this.upload();
    }

    private rebuild(physicsRoom: PhysicsRoom, slantX: number, slantZ: number): void
    {
        this.rebuildRequested = false;
        this.slantX = slantX;
        this.slantZ = slantZ;
        PrecipitationCoverUtil.castAtBlocks(physicsRoom.room.voxelGrid.voxels, slantX, slantZ, this.blockTexels,
            this.blockDepths);
        this.texels.set(this.blockTexels);
        this.depths.set(this.blockDepths);

        ++this.pass;
        this.stampedById.clear();
        for (const objectId in physicsRoom.objectById)
        {
            const box = this.getCastingBox(physicsRoom, objectId);
            if (box == undefined)
                continue;
            const stamped = makeStampedBox();
            this.remember(stamped, box);
            stamped.isMet = stamped.hasRect && PrecipitationCoverUtil.stampBox(box, slantX, slantZ, this.texels,
                this.depths, stamped.rect);
            this.stampedById.set(objectId, stamped);
        }

        this.texture.clearUpdateRanges();
        this.wholeUploadPending = true;
        this.texture.needsUpdate = true;
    }

    // The collider of an object that hides what lies behind it, or nothing for one that doesn't: a type that draws
    // nothing, or a ghost.
    private getCastingBox(physicsRoom: PhysicsRoom, objectId: string): AABB3 | undefined
    {
        const object = physicsRoom.objectById[objectId];
        let casts = this.castsByTypeIndex[object.objectTypeIndex];
        if (casts == undefined)
        {
            casts = ObjectTypeConfigMap.getConfigByIndex(object.objectTypeIndex).components.spawnedByAny
                ?.instancedMeshGraphics != undefined;
            this.castsByTypeIndex[object.objectTypeIndex] = casts;
        }
        if (!casts || AdminPrefsUtil.isGhost(physicsRoom.room.objectById[objectId]))
            return undefined;
        return object.colliderState.hitbox;
    }

    private remember(stamped: PrecipitationStampedBox, box: AABB3): void
    {
        stamped.box.center.x = box.center.x;
        stamped.box.center.y = box.center.y;
        stamped.box.center.z = box.center.z;
        stamped.box.halfSize.x = box.halfSize.x;
        stamped.box.halfSize.y = box.halfSize.y;
        stamped.box.halfSize.z = box.halfSize.z;
        stamped.hasRect = PrecipitationCoverUtil.getBoxRect(box, this.slantX, this.slantZ, stamped.rect);
        stamped.isMet = false;
        stamped.seenInPass = this.pass;
    }

    private addChangedRect(rect: PrecipitationCoverRect): void
    {
        if (this.numChangedRects == this.changedRects.length)
            this.changedRects.push({minX: 0, minZ: 0, maxX: 0, maxZ: 0});
        const changed = this.changedRects[this.numChangedRects++];
        changed.minX = rect.minX;
        changed.minZ = rect.minZ;
        changed.maxX = rect.maxX;
        changed.maxZ = rect.maxZ;
    }

    // Brings part of the map back to the blocks alone, with every box that reaches into it put in again.
    private restore(rect: PrecipitationCoverRect): void
    {
        for (let texelZ = rect.minZ; texelZ <= rect.maxZ; ++texelZ)
        {
            const rowStart = texelZ * PRECIPITATION_COVER_WIDTH;
            for (let index = rowStart + rect.minX; index <= rowStart + rect.maxX; ++index)
            {
                this.depths[index] = this.blockDepths[index];
                for (let i = 4 * index; i < 4 * index + 4; ++i)
                    this.texels[i] = this.blockTexels[i];
            }
        }
        const clip = this.clipRect;
        for (const stamped of this.stampedById.values())
        {
            if (!stamped.hasRect)
                continue;
            clip.minX = Math.max(rect.minX, stamped.rect.minX);
            clip.maxX = Math.min(rect.maxX, stamped.rect.maxX);
            clip.minZ = Math.max(rect.minZ, stamped.rect.minZ);
            clip.maxZ = Math.min(rect.maxZ, stamped.rect.maxZ);
            if (clip.minX <= clip.maxX && clip.minZ <= clip.maxZ && PrecipitationCoverUtil.stampBox(stamped.box,
                this.slantX, this.slantZ, this.texels, this.depths, clip))
                stamped.isMet = true;
        }
    }

    // Sends what changed to the GPU: its rows alone where they are few.
    private upload(): void
    {
        if (this.numChangedRects == 0)
            return;
        let numRows = 0;
        for (let i = 0; i < this.numChangedRects; ++i)
            numRows += this.changedRects[i].maxZ - this.changedRects[i].minZ + 1;
        if (this.wholeUploadPending || numRows > MAX_ROWS_SENT_APART)
        {
            this.texture.clearUpdateRanges();
            this.wholeUploadPending = true;
        }
        else
        {
            for (let i = 0; i < this.numChangedRects; ++i)
            {
                const rect = this.changedRects[i];
                for (let texelZ = rect.minZ; texelZ <= rect.maxZ; ++texelZ)
                {
                    this.texture.addUpdateRange(4 * (texelZ * PRECIPITATION_COVER_WIDTH + rect.minX),
                        4 * (rect.maxX - rect.minX + 1));
                }
            }
        }
        this.texture.needsUpdate = true;
    }
}

function makeStampedBox(): PrecipitationStampedBox
{
    return {box: {center: {x: 0, y: 0, z: 0}, halfSize: {x: 0, y: 0, z: 0}},
        rect: {minX: 0, minZ: 0, maxX: 0, maxZ: 0}, hasRect: false, isMet: false, seenInPass: 0};
}

function boxesAreEqual(a: AABB3, b: AABB3): boolean
{
    return a.center.x == b.center.x && a.center.y == b.center.y && a.center.z == b.center.z
        && a.halfSize.x == b.halfSize.x && a.halfSize.y == b.halfSize.y && a.halfSize.z == b.halfSize.z;
}
