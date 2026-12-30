import ImageMetadata from "../../graphics/image/types/imageMetadata";
import ImageMapUtil from "../../graphics/image/util/imageMapUtil";
import { MAX_LAMP_INTENSITY, MAX_LAMP_RANGE, MIN_LAMP_INTENSITY, MIN_LAMP_RANGE } from "../../graphics/light/util/lampLightUtil";
import ColorUtil from "../../math/util/colorUtil";
import Vector3DUtil from "../../math/util/vector3DUtil";
import NpcPersonalityMap from "../../object/maps/npcPersonalityMap";
import { DoorTypeEnumMap } from "../../object/types/doorType";
import { ObjectMetadataKeyEnumMap } from "../../object/types/objectMetadataKey";
import ObjectTransform from "../../object/types/objectTransform";
import { CANVAS_IMAGE_SUBFOLDER } from "../../object/types/objectTypeConfig/canvasObjectTypeConfig";
import DoorObjectTypeConfig from "../../object/types/objectTypeConfig/doorObjectTypeConfig";
import FanObjectTypeConfig, { FAN_COLOR_PALETTE_NAME, FAN_SETTINGS } from "../../object/types/objectTypeConfig/fanObjectTypeConfig";
import LampObjectTypeConfig from "../../object/types/objectTypeConfig/lampObjectTypeConfig";
import MirrorObjectTypeConfig, { MIRROR_COLOR_PALETTE_NAME, NUM_MIRROR_OPACITY_STEPS } from "../../object/types/objectTypeConfig/mirrorObjectTypeConfig";
import { PROP_IMAGE_SUBFOLDER } from "../../object/types/objectTypeConfig/propObjectTypeConfig";
import VolumeObjectTypeConfig from "../../object/types/objectTypeConfig/volumeObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../../object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import PetIdentity from "../../object/types/petIdentity";
import BehaviorPrefsUtil, { DEFAULT_MIN_IDLE_TIME, DEFAULT_WANDER_RADIUS, LONGEST_IDLE_TIME, MAX_WANDER_RADIUS,
    SHORTEST_IDLE_TIME } from "../../object/util/behaviorPrefsUtil";
import CannonStateUtil from "../../object/util/cannonStateUtil";
import NpcFacingUtil from "../../object/util/npcFacingUtil";
import PetBodyUtil from "../../object/util/petBodyUtil";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS,
    PET_TRAIT_LEVELS } from "../../object/util/petIdentityUtil";
import { NUM_ZODIAC_SIGNS } from "../../object/util/petZodiacUtil";
import QuarterTurnsUtil from "../../object/util/quarterTurnsUtil";
import ZoneRentStateUtil from "../../object/util/zoneRentStateUtil";
import { DEFAULT_HOME_RENT_DOLLARS, DIR_VEC_BY_NAME, HUB_ROOM_ID_KEYWORD, LIGHT_COLOR_PALETTE_NAME, UNIT_VEC3,
    VOXEL_CELL_SIZE, ZONE_USER_NAME_FOR_NOBODY } from "../../system/sharedConstants";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ProceduralRoomBuild from "../types/proceduralRoomBuild";
import ProceduralRoomFace from "../types/proceduralRoomFace";
import RoomVolume from "../types/roomVolume";
import ProceduralRoomLightUtil from "./proceduralRoomLightUtil";
import ProceduralRoomPlacementUtil from "./proceduralRoomPlacementUtil";

const Key = ObjectMetadataKeyEnumMap;

// How many steps over its least a picture's or a sign's size is drawn up to, each way (see ObjectScalingConfig).
const MAX_SCALE_STEPS = 3;
// A mirror's surface is drawn no more opaque than this share of the steps, so that it still shows the room.
const MAX_MIRROR_OPACITY_SHARE = 0.5;
// How many lamps stand on the plaza's column, the sides they stand on by turns, and their light: the least strength at
// the longest reach, which falls off the least, so that a few of them light the plaza to its edges and glare nowhere.
export const COLUMN_LAMPS = 4;
const COLUMN_SIDES = [DIR_VEC_BY_NAME["-z"], DIR_VEC_BY_NAME["+x"], DIR_VEC_BY_NAME["+z"], DIR_VEC_BY_NAME["-x"]];
const COLUMN_LAMP_INTENSITY = 3;
const COLUMN_LAMP_RANGE = 4;
// The lamps elsewhere are plain: of a pale color, about as strong as a new lamp, and reaching no farther than lights a
// room evenly. But one in so many is of any color, strength and reach.
const MIN_PLAIN_LAMP_INTENSITY = 2;
const MAX_PLAIN_LAMP_INTENSITY = 4;
const MIN_PLAIN_LAMP_RANGE = 6;
const MAX_PLAIN_LAMP_RANGE = 10;
const ANY_LAMP_INTERVAL = 8;
// One canvas in so many is tried on the plaza's basin.
const BASIN_PICTURE_INTERVAL = 4;
// One canvas, prop and lamp in so many is on the room's roof.
const ROOF_INTERVAL = 8;

const DOOR_LABEL = "Hub";
const LABEL_TEXTS = ["Welcome", "This Way", "Mind the Cannons", "Home for Rent", "Upstairs", "Quiet, Please"];
const PET_NAMES = ["Rivet", "Bolt", "Gizmo", "Pixel", "Widget", "Cog", "Sprocket", "Noodle", "Pebble", "Dot", "Fizz",
    "Mochi"];
// What the room's volumes are called. Its kiosk rents out the home by that name (see HomeUtil).
const PLAZA_NAME = "Plaza";
const HOME_NAME = "Home 1";
const ENTRANCE_NAME = "Entrance";

// How a procedural room comes by one object of each type it places (see ProceduralRoomObjectMap, which lists them all):
// what the object is, drawn from what its type offers (its looks, sizes, settings and pictures, each read from the
// type), and which faces it goes on. Each says whether it added one (see ProceduralRoomPlacementUtil.addOnFace).
const ProceduralRoomObjectUtil =
{
    // Besides the entrance: the first by the plaza, where it is soon found. Every other one leads to the hub, as the
    // entrance does; the rest lead nowhere yet, as one just added by hand does.
    addDoor: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const destination = (index % 2 == 0)
            ? {[Key.DestinationRoomId]: HUB_ROOM_ID_KEYWORD, [Key.Label]: DOOR_LABEL} : {};
        const add = (wallFaces: ProceduralRoomFace[]) =>
        {
            // A door stands on its storey's floor, whatever part of the wall it is asked for on (see ObjectPlacementUtil).
            const faces = wallFaces.flatMap(face => {
                const y = DoorObjectTypeConfig.util.getOriginYOnWall(face.quadIndex);
                return (y == undefined) ? [] : [{...face, center: {...face.center, y}}];
            });
            return ProceduralRoomPlacementUtil.addOnFace(build, "Door", index, faces, () => ({exact: true,
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.DoorType]: `${DoorTypeEnumMap.CustomEntrance}`,
                    [Key.InstancedMeshComposition]: ProceduralRoomPlacementUtil.pickLook(build, "Door"),
                    ...destination,
                })}));
        };
        return (index == 0 && add(ProceduralRoomPlacementUtil.getPlazaWallFaces(build)))
            || add(ProceduralRoomPlacementUtil.getWallFaces(build));
    },
    // On the walls, at eye level and high in the hall, but for one in a few on the sides of the plaza's basin, at
    // whichever of a canvas's own first sizes fits there, and one in more any way round on the roof. Where either takes
    // none, on a wall after all.
    addCanvas: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const images = getImages(CANVAS_IMAGE_SUBFOLDER);
        if (images.length == 0)
            return false;
        const add = (faces: ProceduralRoomFace[], sized: boolean, lying: boolean) =>
            ProceduralRoomPlacementUtil.addOnFace(build, "Canvas", index, faces, () => ({
                scale: sized ? drawScale(build, "Canvas", index) : undefined,
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.ImagePath]: build.rand.pick(images).path,
                    [Key.InstancedMeshComposition]: ProceduralRoomPlacementUtil.pickLook(build, "Canvas"),
                    [Key.QuarterTurns]: QuarterTurnsUtil.encode(lying ? build.rand.randomInt(0, 4) : 0),
                })}));
        return (index % BASIN_PICTURE_INTERVAL == BASIN_PICTURE_INTERVAL - 1
                && add(ProceduralRoomPlacementUtil.getBasinFaces(build), false, false))
            || (isForRoof(index) && add(ProceduralRoomPlacementUtil.getRoofFaces(build), true, true))
            || add([...ProceduralRoomPlacementUtil.getWallFaces(build),
                ...ProceduralRoomPlacementUtil.getHighWallFaces(build)], true, false);
    },
    // By turns: upright on a wall; any way round on a floor, every other time the roof; any way round on the plaza's
    // floor; and upright on the sides of its basin, on a wall where that takes none. So half of them are where the
    // room's pets and helpers are. An image that keeps its own size decides the prop's (see PropObjectTypeConfig).
    addProp: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const images = getImages(PROP_IMAGE_SUBFOLDER);
        if (images.length == 0)
            return false;
        const add = (faces: ProceduralRoomFace[], lying: boolean) =>
            ProceduralRoomPlacementUtil.addOnFace(build, "Prop", index, faces, () => ({
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.ImagePath]: build.rand.pick(images).path,
                    [Key.QuarterTurns]: QuarterTurnsUtil.encode(lying ? build.rand.randomInt(0, 4) : 0),
                })}));
        const turn = index % 4;
        if (turn == 1 || turn == 2)
        {
            return add(isForRoof(index) ? ProceduralRoomPlacementUtil.getRoofFaces(build)
                : (turn == 1) ? ProceduralRoomPlacementUtil.getFloorFaces(build)
                : ProceduralRoomPlacementUtil.getPlazaFloorFaces(build), true);
        }
        return (turn == 3 && add(ProceduralRoomPlacementUtil.getBasinFaces(build), false))
            || add(ProceduralRoomPlacementUtil.getWallFaces(build), false);
    },
    // The first few on the plaza's column, a side each by turns and all of one pale color, which light the plaza from
    // its middle. The rest mostly overhead, where a light does most, and a few on the roof: plain ones, but for one in a
    // few of any color, strength and reach.
    addLamp: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const {rand} = build;
        const add = (faces: ProceduralRoomFace[], colorIndex: number, intensity: number, range: number) =>
            ProceduralRoomPlacementUtil.addOnFace(build, "Lamp", index, faces, () => ({
                scale: drawScale(build, "Lamp", index),
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.LightProperties]: LampObjectTypeConfig.util.encodeLightProperties(colorIndex, intensity, range),
                })}));
        if (index < COLUMN_LAMPS)
        {
            const side = COLUMN_SIDES[index % COLUMN_SIDES.length];
            const faces = ProceduralRoomPlacementUtil.getColumnFaces(build)
                .filter(face => Vector3DUtil.dot(face.dir, side) > 0.5);
            const colorIndex = build.once("columnLightColor", () => ProceduralRoomLightUtil.drawPaleColor(build));
            if (add(faces, colorIndex, COLUMN_LAMP_INTENSITY, COLUMN_LAMP_RANGE))
                return true;
        }
        const faces = isForRoof(index) ? ProceduralRoomPlacementUtil.getRoofFaces(build)
            : (index % 3 != 2) ? ProceduralRoomPlacementUtil.getCeilingFaces(build)
            : [...ProceduralRoomPlacementUtil.getWallFaces(build), ...ProceduralRoomPlacementUtil.getHighWallFaces(build)];
        if (index % ANY_LAMP_INTERVAL == ANY_LAMP_INTERVAL - 1)
        {
            return add(faces, rand.randomInt(0, ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME)),
                rand.randomInt(MIN_LAMP_INTENSITY, MAX_LAMP_INTENSITY + 1), rand.randomInt(MIN_LAMP_RANGE, MAX_LAMP_RANGE + 1));
        }
        return add(faces, ProceduralRoomLightUtil.drawPaleColor(build),
            rand.randomInt(MIN_PLAIN_LAMP_INTENSITY, MAX_PLAIN_LAMP_INTENSITY + 1),
            rand.randomInt(MIN_PLAIN_LAMP_RANGE, MAX_PLAIN_LAMP_RANGE + 1));
    },
    addLabel: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        return ProceduralRoomPlacementUtil.addOnFace(build, "Label", index,
            ProceduralRoomPlacementUtil.getWallFaces(build), () => ({
                scale: drawScale(build, "Label", index),
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.Label]: LABEL_TEXTS[index % LABEL_TEXTS.length],
                    [Key.InstancedMeshComposition]: ProceduralRoomPlacementUtil.pickLook(build, "Label"),
                })}));
    },
    // At eye level, where whoever passes sees themselves in it.
    addMirror: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const {rand} = build;
        return ProceduralRoomPlacementUtil.addOnFace(build, "Mirror", index,
            ProceduralRoomPlacementUtil.getWallFaces(build), () => ({
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.InstancedMeshComposition]: ProceduralRoomPlacementUtil.pickLook(build, "Mirror"),
                    [Key.MirrorProperties]: MirrorObjectTypeConfig.util.encodeMirrorProperties(
                        rand.randomInt(0, ColorUtil.getPaletteSize(MIRROR_COLOR_PALETTE_NAME)),
                        rand.randomInt(0, Math.ceil(MAX_MIRROR_OPACITY_SHARE * NUM_MIRROR_OPACITY_STEPS))),
                })}));
    },
    // A kiosk that rents out the room's home (see addVolume), at the usual fee, glowing in two pale colors, which its
    // dark words show on.
    addKiosk: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        return ProceduralRoomPlacementUtil.addOnFace(build, "ZoneRent", index,
            ProceduralRoomPlacementUtil.getWallFaces(build), () => ({
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.InstancedMeshComposition]: ProceduralRoomPlacementUtil.pickLook(build, "ZoneRent"),
                    [Key.ZoneRent]: ZoneRentStateUtil.encodeTerms(HOME_NAME, DEFAULT_HOME_RENT_DOLLARS),
                    [Key.ZoneRentColors]: ZoneRentObjectTypeConfig.util.encodeColors(
                        ProceduralRoomLightUtil.drawPaleColor(build), ProceduralRoomLightUtil.drawPaleColor(build)),
                })}));
    },
    // The first upstairs, blowing at its strongest up through the ceiling (see ProceduralRoomPlan.updraft). The others by
    // turns: blowing down from a ceiling, up from a floor, across a floor, across overhead, and up from the roof. Across a
    // floor only where its wind dies out in the open, so that nobody has to walk into it to come in through the wall it
    // reaches.
    addFan: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const {rand} = build;
        const add = (faces: ProceduralRoomFace[], setting: typeof FAN_SETTINGS[number], exact: boolean) =>
            ProceduralRoomPlacementUtil.addOnFace(build, "Fan", index, faces, () => ({exact,
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.ForceProperties]: FanObjectTypeConfig.util.encodeForceProperties(setting),
                    [Key.FanColor]: FanObjectTypeConfig.util.encodeColor(
                        rand.randomInt(0, ColorUtil.getPaletteSize(FAN_COLOR_PALETTE_NAME))),
                })}));
        if (index == 0)
        {
            const strongest = FAN_SETTINGS.reduce((a, b) => (b.strength > a.strength) ? b : a);
            if (add(ProceduralRoomPlacementUtil.getUpdraftFaces(build), strongest, true))
                return true;
        }
        const setting = rand.pick(FAN_SETTINGS);
        const voxels = build.room.voxelGrid.voxels;
        const turns = [
            () => ProceduralRoomPlacementUtil.getCeilingFaces(build),
            () => ProceduralRoomPlacementUtil.getFloorFaces(build),
            () => ProceduralRoomPlacementUtil.getWallFaces(build).filter(face => VoxelQueryUtil.getDistanceToOccupiedBlock(
                voxels, Vector3DUtil.add(face.center, Vector3DUtil.scale(face.dir, 0.5 * VOXEL_CELL_SIZE)), face.dir,
                setting.range) == Infinity),
            () => ProceduralRoomPlacementUtil.getHighWallFaces(build),
            () => ProceduralRoomPlacementUtil.getRoofFaces(build),
        ];
        return add(turns[index % turns.length](), setting, false);
    },
    // As solid as a block, so by turns on a room's floor where a block might stand, and right there; high on the hall's
    // walls, out of everyone's way; and on the roof. Switched off, each of them, until someone switches one on to try it.
    addCannon: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const turn = index % 3;
        const onFloor = turn == 0;
        const faces = onFloor ? ProceduralRoomPlacementUtil.getStandFaces(build)
            : (turn == 1) ? ProceduralRoomPlacementUtil.getHighWallFaces(build)
            : ProceduralRoomPlacementUtil.getRoofFaces(build);
        return ProceduralRoomPlacementUtil.addOnFace(build, "Cannon", index, faces, () => ({exact: onFloor,
            metadata: ProceduralRoomPlacementUtil.toMetadata({
                [Key.CannonState]: CannonStateUtil.encodeSwitch(false),
            })}));
    },
    // Each of another personality, in a drawn order, and called by it: on the plaza's floor.
    addNpc: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const {rand} = build;
        const personalities = build.once("personalities", () => rand.shuffle([...NpcPersonalityMap.getEntries()]));
        const personality = personalities[index % personalities.length];
        const round = Math.floor(index / personalities.length);
        const minIdleTime = rand.randomInt(SHORTEST_IDLE_TIME, DEFAULT_MIN_IDLE_TIME + 1);
        const behavior = BehaviorPrefsUtil.encode({
            personality: personality.id,
            wanderRadius: rand.randomInt(DEFAULT_WANDER_RADIUS, MAX_WANDER_RADIUS + 1),
            canClimb: rand.randomInt(0, 2) == 0,
            anchoredToHome: rand.randomInt(0, 2) == 0,
            minIdleTime,
            maxIdleTime: rand.randomInt(minIdleTime, LONGEST_IDLE_TIME + 1),
            description: "",
        });
        return ProceduralRoomPlacementUtil.addOnFace(build, "Npc", index,
            ProceduralRoomPlacementUtil.getPlazaFloorFaces(build), () => ({
                metadata: ProceduralRoomPlacementUtil.toMetadata({
                    [Key.Label]: (round == 0) ? personality.label : `${personality.label} ${round + 1}`,
                    [Key.QuarterTurns]: QuarterTurnsUtil.encode(rand.randomInt(0, 4)),
                    [Key.BehaviorPrefs]: behavior,
                })}));
    },
    // A pet the room keeps, of a drawn nature, standing on the plaza's floor.
    addRoomPet: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const metadata = ProceduralRoomPlacementUtil.toMetadata({
            [Key.PetIdentity]: PetIdentityUtil.encode(drawPetIdentity(build, true))});
        const dir = PetBodyUtil.getDir(build.rand.randomInt(0, 360));
        for (const face of ProceduralRoomPlacementUtil.drawFaces(build, index,
            ProceduralRoomPlacementUtil.getPlazaFloorFaces(build)))
        {
            const pos = PetBodyUtil.getStandingPos(face.center);
            if (PetBodyUtil.isClear(build.room, pos) && ProceduralRoomPlacementUtil.addAt(build, "ServerPet",
                new ObjectTransform(pos, dir, {...UNIT_VEC3}), metadata))
            {
                return true;
            }
        }
        return false;
    },
    // What a pet that died leaves (see PetServerUtil): of a pet of its own, facing a drawn way.
    addPetScrap: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const metadata = ProceduralRoomPlacementUtil.toMetadata({
            [Key.PetIdentity]: PetIdentityUtil.encode(drawPetIdentity(build, false)),
            [Key.Facing]: NpcFacingUtil.encode(build.rand.randomInt(0, 360)),
        });
        return ProceduralRoomPlacementUtil.addOnFace(build, "PetScrap", index,
            ProceduralRoomPlacementUtil.getFloorFaces(build), () => ({metadata}));
    },
    // In turn: the plaza by name; a room as a home, which the kiosk rents out; the hall's floor before the entrance, kept
    // from being built on. The last two are restricted zones.
    addVolume: (build: ProceduralRoomBuild, index: number): boolean =>
    {
        const {plan, rand} = build;
        const home = build.once("home", () => (plan.rooms.length > 0) ? rand.pick(plan.rooms).volume : undefined);
        const volumes: {name: string, zoneUserName: string, blocks: RoomVolume | undefined}[] = [
            {name: PLAZA_NAME, zoneUserName: "", blocks: plan.plaza},
            {name: HOME_NAME, zoneUserName: ZONE_USER_NAME_FOR_NOBODY, blocks: home},
            {name: ENTRANCE_NAME, zoneUserName: ZONE_USER_NAME_FOR_NOBODY, blocks: plan.arrival},
        ];
        const volume = volumes[index];
        if (volume?.blocks == undefined)
            return false;
        return ProceduralRoomPlacementUtil.addAt(build, "Volume",
            VolumeObjectTypeConfig.util.makeTransformOfRoomVolume(volume.blocks),
            ProceduralRoomPlacementUtil.toMetadata({
                [Key.Label]: volume.name,
                ...((volume.zoneUserName.length > 0) ? {[Key.ZoneUserName]: volume.zoneUserName} : {}),
            }));
    },
}

// The images of one of the picture map's subfolders that anyone may choose (see ImageMetadata.staging).
function getImages(subfolderName: string): ImageMetadata[]
{
    return ImageMapUtil.getImageMap("PictureImageMap").getImageMetadataListInSubfolder(subfolderName)
        .filter(image => !image.staging);
}

// Whether a canvas, a prop or a lamp is one of those for the roof: never the first of its type, nor one for the basin.
function isForRoof(index: number): boolean
{
    return index % ROOF_INTERVAL == 1;
}

// The first of a type at the size its type starts at, which is the likeliest to fit; another at a drawn one.
function drawScale(build: ProceduralRoomBuild, objectType: string, index: number)
{
    return (index == 0) ? undefined : ProceduralRoomPlacementUtil.pickScale(build, objectType, MAX_SCALE_STEPS);
}

// Who a pet is, all of it drawn: a name no other pet of the room's making has, its traits, its sign and its color;
// and, for one the room keeps, the health and the charge it is kept at.
function drawPetIdentity(build: ProceduralRoomBuild, keptByRoom: boolean): PetIdentity
{
    const {rand} = build;
    const names = build.once("petNames", () => ({order: rand.shuffle([...PET_NAMES]), numGiven: 0}));
    const numGiven = names.numGiven++;
    const round = Math.floor(numGiven / names.order.length);
    const name = names.order[numGiven % names.order.length];
    const level = () => rand.randomInt(0, PET_TRAIT_LEVELS);
    return {
        name: (round == 0) ? name : `${name} ${round + 1}`,
        traits: {dependence: level(), sociability: level(), aggressiveness: level(), bravery: level(),
            curiosity: level(), zodiac: rand.randomInt(0, NUM_ZODIAC_SIGNS)},
        fixedHealthLevel: keptByRoom ? 1 + rand.randomInt(0, PET_FIXED_HEALTHS.length) : 0,
        fixedEnergyLevel: keptByRoom ? 1 + rand.randomInt(0, PET_FIXED_ENERGIES.length) : 0,
        colorIndex: rand.randomInt(0, ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME)),
    };
}

export default ProceduralRoomObjectUtil;
