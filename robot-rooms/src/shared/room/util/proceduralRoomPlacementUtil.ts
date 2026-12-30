import PreEncodedCompositionIndexMap from "../../graphics/mesh/composition/maps/preEncodedCompositionIndexMap";
import CompositionMetadataUtil from "../../graphics/mesh/composition/util/compositionMetadataUtil";
import Vec3 from "../../math/types/vec3";
import EncodableByteString from "../../networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../object/types/addObjectSignal";
import { ObjectMetadata } from "../../object/types/objectMetadata";
import ObjectTransform from "../../object/types/objectTransform";
import ObjectAttachmentUtil from "../../object/util/objectAttachmentUtil";
import ObjectScaleUtil from "../../object/util/objectScaleUtil";
import ObjectUpdateUtil from "../../object/util/objectUpdateUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, COLLISION_LAYER_NULL, DIR_VEC_BY_NAME,
    VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import User from "../../user/types/user";
import { UserTypeEnumMap } from "../../user/types/userType";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomFace from "../types/proceduralRoomFace";
import RoomVolume from "../types/roomVolume";
import ProceduralRoomAreaUtil from "./proceduralRoomAreaUtil";
import RoomGenerationUtil from "./roomGenerationUtil";
import RoomVolumeUtil from "./roomVolumeUtil";

// Which layer of a storey, counted from its floor, a thing hung on a wall is centred in: about where a person looks.
const EYE_LEVEL_LAYER = 3;
// How many faces one more object of a type is tried on. The first of a type is tried on every one.
const TRIES_FOR_ANOTHER = 8;
// How many ids the objects of a room are drawn from.
const NUM_OBJECT_IDS = 36 ** 6;

// Whom the objects are added as: nobody, since the room is made by no one (see ObjectUpdateUtil.canAddObject, asked
// as the server).
const NOBODY = new User("", "", UserTypeEnumMap.Guest, "", "");

// Where the objects of a procedural room go, and how one is added (see ProceduralRoomObjectUtil): on the faces of its
// areas, by the rules a person's own adding goes by, so that nothing is put where the game wouldn't have it.
const ProceduralRoomPlacementUtil =
{
    // The faces of the areas' walls at eye level, each area's above its own floor.
    getWallFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        return build.once("wallFaces", () => build.plan.areas.flatMap(({volume}) =>
            findWallFaces(build, volume, volume.collisionLayerMin + EYE_LEVEL_LAYER)));
    },
    // Those round the plaza, along the walks on its own storey.
    getPlazaWallFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const {areas, plaza, rooms} = build.plan;
        return build.once("plazaWallFaces", () => areas.filter(area => !rooms.includes(area)
                && !ProceduralRoomAreaUtil.spansBothStoreys(area.volume)
                && area.volume.collisionLayerMin == plaza?.collisionLayerMin)
            .flatMap(({volume}) => findWallFaces(build, volume, volume.collisionLayerMin + EYE_LEVEL_LAYER)));
    },
    // The walls of whatever is as high as both storeys, at the eye level of the upper one: over everyone's head, and
    // opened by no passage.
    getHighWallFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const [, upper] = RoomGenerationUtil.getStoreys();
        return build.once("highWallFaces", () => build.plan.areas
            .filter(({volume}) => ProceduralRoomAreaUtil.spansBothStoreys(volume))
            .flatMap(({volume}) => findWallFaces(build, volume, upper.collisionLayerMin + EYE_LEVEL_LAYER)));
    },
    // The areas' floors, but for what is kept clear.
    getFloorFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        return build.once("floorFaces", () => build.plan.areas.flatMap(({volume}) => findFloorFaces(build, volume)));
    },
    // The plaza's own floor, where whoever stands is among everyone.
    getPlazaFloorFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const {plaza} = build.plan;
        return build.once("plazaFloorFaces", () => (plaza == undefined) ? [] : findFloorFaces(build, plaza));
    },
    // The sides of the basin in the plaza's middle, low enough for whoever is in the plaza to pass close by them.
    getBasinFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const {basin} = build.plan;
        return build.once("basinFaces", () => (basin == undefined) ? [] : findSideFaces(build, basin.volume));
    },
    // The sides of the column standing in the basin, bowl and all.
    getColumnFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        return build.once("columnFaces", () => build.plan.column.flatMap(({volume}) => findSideFaces(build, volume)));
    },
    getCeilingFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        return build.once("ceilingFaces", () => build.plan.areas.flatMap(({volume}) =>
            findLevelFaces(build, volume, volume.collisionLayerMax + 1, "-")));
    },
    // The room's roof, over the areas that reach its ceiling.
    getRoofFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        return build.once("roofFaces", () => build.plan.areas
            .filter(({volume}) => volume.collisionLayerMax == COLLISION_LAYER_MAX - 1)
            .flatMap(({volume}) => findLevelFaces(build, volume, COLLISION_LAYER_MAX, "+")));
    },
    // The middles of the spots where something as solid as a block may stand (see
    // ProceduralRoomAreaUtil.getStandSpots), of those no block stands on.
    getStandFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const voxels = build.room.voxelGrid.voxels;
        return build.once("standFaces", () => build.plan.rooms.flatMap(({volume}) =>
            ProceduralRoomAreaUtil.getStandSpots(build, volume)
                .filter(spot => !VoxelQueryUtil.isVoxelBlockPresentAt(voxels, spot.rowMin, spot.colMin, spot.collisionLayerMin))
                .map(getSpotFace)));
    },
    // The middle of the updraft's spot, right under the middle of the hole over it.
    getUpdraftFaces: (build: ProceduralRoomBuild): ProceduralRoomFace[] =>
    {
        const {updraft} = build.plan;
        return (updraft == undefined) ? [] : [getSpotFace(updraft)];
    },
    // The faces one more object of a type is tried on, in order: every one for the first of a type (index 0), so that
    // a room has one wherever one fits at all, and a few for another.
    drawFaces: (build: ProceduralRoomBuild, index: number, faces: ProceduralRoomFace[]): ProceduralRoomFace[] =>
    {
        return (index == 0) ? build.rand.shuffle([...faces])
            : Array.from({length: Math.min(TRIES_FOR_ANOTHER, faces.length)}, () => build.rand.pick(faces));
    },
    // Adds one object of a type on the first of the faces that takes it: where a person's adding it there would put
    // it (see ObjectAttachmentUtil.findPlacement), by the game's own rules (see ObjectUpdateUtil.canAddObject).
    // Whether one did. make: what goes on a face: its metadata; its scale, where the type's own first choice isn't
    // wanted; and exact, to have it right at the face's middle or not at all.
    addOnFace: (build: ProceduralRoomBuild, objectType: string, index: number, faces: ProceduralRoomFace[],
        make: (face: ProceduralRoomFace) => {metadata: ObjectMetadata, scale?: Vec3, exact?: boolean}): boolean =>
    {
        const {room} = build;
        const typeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
        const objectId = makeObjectId(build);
        const usable = faces.filter(face => ObjectAttachmentUtil.allowsFacing(typeIndex, face.dir));
        for (const face of ProceduralRoomPlacementUtil.drawFaces(build, index, usable))
        {
            const {metadata, scale, exact} = make(face);
            const makeObject = (transform: ObjectTransform) => new AddObjectSignal(room.id, "", "", typeIndex, objectId,
                transform, metadata);
            const accepts = (transform: ObjectTransform) => ObjectUpdateUtil.canAddObject(NOBODY, room,
                makeObject(transform), true);
            const find = (ofScale: Vec3): ObjectTransform | undefined =>
            {
                if (!exact)
                    return ObjectAttachmentUtil.findPlacement(room, typeIndex, face.center, face.dir, ofScale, accepts);
                const transform = ObjectAttachmentUtil.quantize(typeIndex,
                    new ObjectTransform({...face.center}, {...face.dir}, ofScale));
                return accepts(transform) ? transform : undefined;
            };
            const transform = find(ObjectScaleUtil.getFixedScale(typeIndex, metadata) ?? scale
                ?? ObjectScaleUtil.getDefaultScale(typeIndex, candidate => find(candidate) != undefined));
            if (transform != undefined)
                return ObjectUpdateUtil.addObject(NOBODY, room, makeObject(transform), false);
        }
        return false;
    },
    // Adds an object of a type that rests on no face, where the game's rules let it be there. Whether it did.
    addAt: (build: ProceduralRoomBuild, objectType: string, transform: ObjectTransform,
        metadata: ObjectMetadata): boolean =>
    {
        const obj = new AddObjectSignal(build.room.id, "", "", ObjectTypeConfigMap.getIndexByType(objectType),
            makeObjectId(build), transform, metadata);
        return ObjectUpdateUtil.canAddObject(NOBODY, build.room, obj, true)
            && ObjectUpdateUtil.addObject(NOBODY, build.room, obj, false);
    },
    // One of a type's ready-made looks, as its InstancedMeshComposition holds it (see PreEncodedCompositionIndexMap);
    // "" for a type with none.
    pickLook: (build: ProceduralRoomBuild, objectType: string): string =>
    {
        const looks = PreEncodedCompositionIndexMap[objectType] ?? [];
        const codecVersion = ObjectTypeConfigMap.getConfigByIndex(ObjectTypeConfigMap.getIndexByType(objectType))
            .components.spawnedByAny?.instancedMeshComposer?.codecVersion;
        return (looks.length == 0 || codecVersion == undefined) ? ""
            : CompositionMetadataUtil.encodeIndexed(build.rand.pick(looks), codecVersion);
    },
    // A scale on a type's own grid (see ObjectScalingConfig), each way up to so many steps over its least; undefined
    // for a type of one size.
    pickScale: (build: ProceduralRoomBuild, objectType: string, maxSteps: number): Vec3 | undefined =>
    {
        const scaling = ObjectTypeConfigMap.getConfigByIndex(ObjectTypeConfigMap.getIndexByType(objectType)).scaling;
        if (!scaling)
            return undefined;
        const draw = (axis: "x" | "y" | "z"): number =>
        {
            const step = scaling.scaleStep[axis];
            const numSteps = (step > 0) ? Math.round((scaling.maxScale[axis] - scaling.minScale[axis]) / step) : 0;
            return scaling.minScale[axis] + step * build.rand.randomInt(0, Math.min(maxSteps, numSteps) + 1);
        };
        return {x: draw("x"), y: draw("y"), z: draw("z")};
    },
    // The metadata an object is added with, from each key's value.
    toMetadata: (values: {[metadataKey: number]: string}): ObjectMetadata =>
    {
        return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, new EncodableByteString(value)]));
    },
}

// The faces of the walls round a volume, in one of its layers.
function findWallFaces(build: ProceduralRoomBuild, volume: RoomVolume, layer: number): ProceduralRoomFace[]
{
    const faces: ProceduralRoomFace[] = [];
    for (let row = volume.rowMin; row <= volume.rowMax; ++row)
    {
        pushFace(build, faces, row, volume.colMin - 1, "x", "+", layer);
        pushFace(build, faces, row, volume.colMax + 1, "x", "-", layer);
    }
    for (let col = volume.colMin; col <= volume.colMax; ++col)
    {
        pushFace(build, faces, volume.rowMin - 1, col, "z", "+", layer);
        pushFace(build, faces, volume.rowMax + 1, col, "z", "-", layer);
    }
    return faces;
}

// The faces of a box of blocks that look out of it sideways.
function findSideFaces(build: ProceduralRoomBuild, volume: RoomVolume): ProceduralRoomFace[]
{
    const faces: ProceduralRoomFace[] = [];
    for (let layer = volume.collisionLayerMin; layer <= volume.collisionLayerMax; ++layer)
    {
        for (let row = volume.rowMin; row <= volume.rowMax; ++row)
        {
            pushFace(build, faces, row, volume.colMin, "x", "-", layer);
            pushFace(build, faces, row, volume.colMax, "x", "+", layer);
        }
        for (let col = volume.colMin; col <= volume.colMax; ++col)
        {
            pushFace(build, faces, volume.rowMin, col, "z", "-", layer);
            pushFace(build, faces, volume.rowMax, col, "z", "+", layer);
        }
    }
    return faces;
}

// The faces of a volume's floor ("+", looking up from the layer under it) or of its ceiling ("-").
function findLevelFaces(build: ProceduralRoomBuild, volume: RoomVolume, layer: number,
    orientation: "-" | "+"): ProceduralRoomFace[]
{
    const faces: ProceduralRoomFace[] = [];
    for (let row = volume.rowMin; row <= volume.rowMax; ++row)
    {
        for (let col = volume.colMin; col <= volume.colMax; ++col)
            pushFace(build, faces, row, col, "y", orientation, layer);
    }
    return faces;
}

function findFloorFaces(build: ProceduralRoomBuild, volume: RoomVolume): ProceduralRoomFace[]
{
    return findLevelFaces(build, volume, volume.collisionLayerMin - 1, "+")
        .filter(face => !isKeptClear(build, face, volume.collisionLayerMin));
}

// The floor under a spot, taken as one face: its middle is the spot's.
function getSpotFace(spot: RoomVolume): ProceduralRoomFace
{
    return {
        center: {x: 0.5 * (spot.colMin + spot.colMax + 1) * VOXEL_CELL_SIZE,
            y: spot.collisionLayerMin * COLLISION_LAYER_HEIGHT,
            z: 0.5 * (spot.rowMin + spot.rowMax + 1) * VOXEL_CELL_SIZE},
        dir: {...DIR_VEC_BY_NAME["+y"]},
        quadIndex: getQuadIndex(spot.rowMin, spot.colMin, "y", "+", spot.collisionLayerMin - 1),
    };
}

// Adds the side of a block that looks that way, where it shows: an opening, or the floor under a flight of steps, has
// none.
function pushFace(build: ProceduralRoomBuild, faces: ProceduralRoomFace[], row: number, col: number,
    facingAxis: "x" | "y" | "z", orientation: "-" | "+", layer: number): void
{
    const voxels = build.room.voxelGrid.voxels;
    const quadIndex = getQuadIndex(row, col, facingAxis, orientation, layer);
    if (quadIndex < 0 || !VoxelQueryUtil.isVoxelQuadOpen(voxels, quadIndex))
        return;
    const dimensions = VoxelQueryUtil.getVoxelQuadTransformDimensions(voxels, quadIndex, true);
    faces.push({
        center: {x: VoxelQueryUtil.getWorldXAtVoxelColCenter(col) + dimensions.offsetX, y: dimensions.offsetY,
            z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(row) + dimensions.offsetZ},
        dir: {x: dimensions.dirX, y: dimensions.dirY, z: dimensions.dirZ},
        quadIndex,
    });
}

// The layer under the room's own is its floor (see COLLISION_LAYER_NULL).
function getQuadIndex(row: number, col: number, facingAxis: "x" | "y" | "z", orientation: "-" | "+",
    layer: number): number
{
    return VoxelQueryUtil.getVoxelQuadIndex(row, col, facingAxis, orientation,
        (layer < COLLISION_LAYER_MIN) ? COLLISION_LAYER_NULL : layer);
}

function isKeptClear(build: ProceduralRoomBuild, face: ProceduralRoomFace, layer: number): boolean
{
    const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(face.quadIndex);
    const col = VoxelQueryUtil.getVoxelColFromQuadIndex(face.quadIndex);
    const block = new RoomVolume(row, row, col, col, layer, layer);
    return build.plan.reserved.some(reserved => RoomVolumeUtil.volumesIntersect(reserved, block));
}

// An id none of the room's objects has, drawn as everything else of the room is, where ObjectIdUtil's are not.
function makeObjectId(build: ProceduralRoomBuild): string
{
    let objectId = "";
    do
        objectId = build.rand.randomInt(0, NUM_OBJECT_IDS).toString(36);
    while (build.room.objectById[objectId] != undefined);
    return objectId;
}

export default ProceduralRoomPlacementUtil;
