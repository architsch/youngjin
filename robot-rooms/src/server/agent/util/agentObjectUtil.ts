import Vec3 from "../../../shared/math/types/vec3";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import EncodableByteString from "../../../shared/networking/types/encodableByteString";
import ImageMap from "../../../shared/graphics/image/types/imageMap";
import ImageMetadata from "../../../shared/graphics/image/types/imageMetadata";
import ImageMapUtil from "../../../shared/graphics/image/util/imageMapUtil";
import PictureSearchUtil from "../../../shared/graphics/image/util/pictureSearchUtil";
import PreEncodedCompositionIndexMap from "../../../shared/graphics/mesh/composition/maps/preEncodedCompositionIndexMap";
import CompositionMetadataUtil from "../../../shared/graphics/mesh/composition/util/compositionMetadataUtil";
import ObjectCategoryConfigMap from "../../../shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import { ObjectMetadata } from "../../../shared/object/types/objectMetadata";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import CanvasObjectTypeConfig, {
    CANVAS_IMAGE_SUBFOLDER } from "../../../shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import FanObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import { CANNON_FIRE_INTERVAL_SECONDS, CANNON_INSTALLED_REST_SECONDS, CANNON_MAX_RANGE, CANNON_MIN_RANGE,
    CANNON_SHOTS_IN_A_ROW,
    CANNON_SWITCHED_ON_REST_SECONDS } from "../../../shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import CannonAimUtil from "../../../shared/object/util/cannonAimUtil";
import CannonStateUtil from "../../../shared/object/util/cannonStateUtil";
import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import LampObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/lampObjectTypeConfig";
import MirrorObjectTypeConfig, {
    MIRROR_COLOR_PALETTE_NAME } from "../../../shared/object/types/objectTypeConfig/mirrorObjectTypeConfig";
import ColorUtil from "../../../shared/math/util/colorUtil";
import PropObjectTypeConfig, {
    PROP_IMAGE_SUBFOLDER } from "../../../shared/object/types/objectTypeConfig/propObjectTypeConfig";
import VolumeObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/zoneRentObjectTypeConfig";
import RemoveObjectSignal from "../../../shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../shared/object/types/setObjectTransformSignal";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import PetIdentityUtil from "../../../shared/object/util/petIdentityUtil";
import PetOwnerUtil from "../../../shared/object/util/petOwnerUtil";
import PetScrapUtil from "../../../shared/object/util/petScrapUtil";
import HelperBehaviorUtil from "../../../shared/object/util/helperBehaviorUtil";
import ObjectAttachmentUtil from "../../../shared/object/util/objectAttachmentUtil";
import ObjectIdUtil from "../../../shared/object/util/objectIdUtil";
import ObjectScaleUtil from "../../../shared/object/util/objectScaleUtil";
import ObjectUpdateUtil from "../../../shared/object/util/objectUpdateUtil";
import QuarterTurnsUtil from "../../../shared/object/util/quarterTurnsUtil";
import Room from "../../../shared/room/types/room";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import { DIR_VEC_BY_NAME, UNIT_VEC3, VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";
import User from "../../../shared/user/types/user";
import RestrictedZoneUtil from "../../../shared/voxel/util/restrictedZoneUtil";
import VoxelQueryUtil from "../../../shared/voxel/util/voxelQueryUtil";
import { AGENT_LOOK_MAX_OBJECTS, IS_PUBLIC_SITE } from "../../system/serverConstants";
import AgentBudgetUtil from "./agentBudgetUtil";
import AgentFace from "../types/agentFace";
import AgentObjectEdit from "../types/agentObjectEdit";
import AgentObjectRequest from "../types/agentObjectRequest";
import { AgentSide } from "../types/agentSide";
import AgentUserContext from "../types/agentUserContext";
import AgentGridUtil from "./agentGridUtil";
import AgentRoomUtil from "./agentRoomUtil";
import AgentSignalUtil from "./agentSignalUtil";

const NOT_IN_A_ROOM = "You aren't in a room.";
const NOTHING_BY_THAT_ID = "Nothing by that id is here (look lists what is).";
const STILL_NPC_NOTE = "A character nobody plays, named by its text: it stands still and says nothing.";
const MIRROR_ADMIN_NOTE = "Only an admin changes one.";

// What agents may add, by the names they give the types: what any player may. Doors, labels and zones are a room's
// superuser's, and NPCs, mirrors and rent kiosks an admin's (see RoomValidationUtil): no agent is either, nor owns a room.
const ADDABLE_OBJECT_TYPES = ["Canvas", "Prop", "Lamp", "Fan", "Cannon"];
// The types whose look is chosen, by its number among their pre-encoded looks (a lamp's follows its size).
const LOOK_CHOOSING_OBJECT_TYPES = ["Canvas", "Label", "Door"];

// The picture map's subfolder of each kind of picture.
const PICTURE_SUBFOLDERS: {[kind: string]: string} = {painting: CANVAS_IMAGE_SUBFOLDER, object: PROP_IMAGE_SUBFOLDER};

// How many of a picture's keywords describe it, which come first.
const PICTURE_DESCRIPTION_WORDS = 3;

const doorTypeIndex = ObjectTypeConfigMap.getIndexByType("Door");
const npcTypeIndex = ObjectTypeConfigMap.getIndexByType("Npc");
const mirrorTypeIndex = ObjectTypeConfigMap.getIndexByType("Mirror");
const cannonTypeIndex = ObjectTypeConfigMap.getIndexByType("Cannon");
const petScrapTypeIndex = ObjectTypeConfigMap.getIndexByType("PetScrap");

const PET_SCRAP_NOTE = "What is left of a pet that ran out of health, under the pet's name (text). It does nothing, but "
    + "is still in the way, and a cannon ball bounces off it. The pet's owner (by) may bring it back to life from it "
    + "(resurrect_pet). Anyone may move it (move_object); only the owner or an admin removes it (remove_object).";
const REVIVING_SCRAP_NOTE = "A pet (text) coming back to life in a circle of light, which its owner (by) paid for. In a "
    + "moment it stands here again; until then nobody moves or removes this.";

const CANNON_NOTE = "A cannon: while on, it turns after the nearest person until it has pointed a while at one it can "
    + `fire at (within ${CANNON_MAX_RANGE / VOXEL_CELL_SIZE} cells of it, no nearer than ${CANNON_MIN_RANGE / VOXEL_CELL_SIZE}, `
    + `with nothing between), fires a ball that way, and waits ${CANNON_FIRE_INTERVAL_SECONDS.join(" to ")} seconds before it `
    + `turns again. It first turns ${CANNON_INSTALLED_REST_SECONDS.join(" to ")} seconds after it is set down, and `
    + `${CANNON_SWITCHED_ON_REST_SECONDS.join(" to ")} after it is switched on. Once it has fired ${CANNON_SHOTS_IN_A_ROW} `
    + "since it was switched on, it switches itself off; its last ball fired, it turns to scrap. Anyone may switch it off "
    + "or on (edit_object with switched_on) or move it, but only an admin may remove it before it is scrap.";
const SCRAP_NOTE = "Scrap: a cannon that has fired its last ball. It does nothing more, but is still in the way, and a "
    + "ball still bounces off it. pointing is the way its fallen barrel lies. Anyone may turn it (edit_object with turn) "
    + "or remove it (remove_object).";
const SCRAP_HAS_NO_SWITCH = "That cannon is scrap: it has fired its last ball, and has no switch left. remove_object "
    + "takes it away.";
const CANNON_STAYS = "Only an admin removes a cannon before it is scrap, once it has fired its last ball. Until then you "
    + "may switch it off (edit_object with switched_on: false) or move it.";
const CANNON_TURNS_ITSELF = "A working cannon turns itself, after whoever is near: turn is for its scrap, once it has "
    + "fired its last ball.";
const ONLY_SCRAP_TURNS = "Only a cannon's scrap turns this way. A picture on a floor or ceiling turns its top toward "
    + "the side move_object's top names.";

// What an agent places and arranges: canvases, props, lamps, fans and cannons. Each change is sent as the signal a
// browser sends for a person's, so it passes the same checks (see ObjectUpdateUtil); what they would refuse is refused
// here first, saying why.
const AgentObjectUtil =
{
    addableTypes: ADDABLE_OBJECT_TYPES.map(objectType => objectType.toLowerCase()),

    // The room's placed objects nearest a point, its doors, zones, helpers and homes' signs apart (look lists those). An
    // NPC nobody plays (an Idle one) is no helper, so it is one of them.
    describeObjects: (room: Room, from: Vec3): {objects: object[], more?: number} =>
    {
        const listed = Object.values(room.objectById)
            .filter(obj => isAttached(obj) && obj.objectTypeIndex != doorTypeIndex
                && !ZoneRentObjectTypeConfig.util.isKiosk(obj)
                && !(obj.objectTypeIndex == npcTypeIndex && HelperBehaviorUtil.isPlayed(obj)))
            .map(obj => ({obj, distance: Vector3DUtil.distSqr(from, obj.transform.pos)}))
            .sort((a, b) => a.distance - b.distance);
        const shown = listed.slice(0, AGENT_LOOK_MAX_OBJECTS);
        return {objects: shown.map(({obj}) => describeObject(obj)),
            more: (listed.length > shown.length) ? listed.length - shown.length : undefined};
    },
    // The room's restricted zones, and whether the user may build in each.
    describeZones: (room: Room, user: User): object[] =>
    {
        return RestrictedZoneUtil.getZones(room).map(zone => describeZone(room, user, zone));
    },
    // Pictures to hang, whose words hold every word given: paintings (for a canvas), and everyday objects and stickers
    // (for a prop). The new ones come first, as in a chooser, and say so.
    findPictures: (words: string, kind: string | undefined, count: number): object =>
    {
        const imageMap = ImageMapUtil.getImageMap("PictureImageMap");
        const kinds = (kind != undefined) ? [kind] : Object.keys(PICTURE_SUBFOLDERS);
        const offered = kinds.flatMap(k => getOfferedPictures(imageMap, k).map(image => ({kind: k, image})));
        const found = PictureSearchUtil.filter(offered, words, ({image}) => image.keywords ?? "");
        return {
            pictures: found.slice(0, count).map(({kind, image}) => ({
                id: image.path,
                kind,
                about: describePicture(image.keywords),
                // In blocks; a painting is fitted to its canvas instead.
                size: (kind == "object") ? toBlockSize(PropObjectTypeConfig.util.getImageScale(image.path, 0)) : undefined,
                new: image.isNew ? true : undefined,
            })),
            found: found.length,
            note: (found.length == 0) ? "No picture matched: try fewer or other words." : undefined,
        };
    },
    addObject: async (ctx: AgentUserContext, request: AgentObjectRequest): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: NOT_IN_A_ROOM};
        const objectType = ADDABLE_OBJECT_TYPES.find(objectType => objectType.toLowerCase() == request.type);
        if (objectType == undefined)
            return {error: `Only ${AgentObjectUtil.addableTypes.join(", ")} can be added.`};
        const objectTypeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
        const user = ctx.user;
        const spent = AgentBudgetUtil.describeSpentEdits(ctx.user.id, 1);
        if (spent != undefined)
            return {error: spent};

        const full = describeFull(room, objectTypeIndex);
        if (full != undefined)
            return {error: full};
        // What costs dollars the server takes as it adds it (see ServerObjectManager), and refuses whoever is short.
        const price = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex).price ?? 0;
        if (getDollars(ctx) < price)
            return {error: `A ${request.type} costs $${price}, and you hold $${getDollars(ctx)}. collect_bill gets you `
                + "dollars, and coming back gives you some once a day."};

        const quadIndex = AgentGridUtil.getFaceQuadIndex(request.on);
        if (quadIndex < 0 || !VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, quadIndex))
            return {error: describeHiddenFace(request.on)};
        const {center, dir} = AgentGridUtil.getFaceCenter(room.voxelGrid.voxels, quadIndex);
        if (!ObjectAttachmentUtil.allowsFacing(objectTypeIndex, dir))
            return {error: describeFacings(objectTypeIndex)};

        const made = makeContent(objectType, request, dir);
        if ("error" in made)
            return made;

        const objectId = ObjectIdUtil.generateUniqueObjectId(room.objectById);
        const accepts = (transform: ObjectTransform) => ObjectUpdateUtil.canAddObject(user, room,
            new AddObjectSignal(room.id, user.id, user.userName, objectTypeIndex, objectId, transform, made.metadata));
        const transform = findTransform(room, objectTypeIndex, center, dir, made.scale, accepts);
        if (transform == undefined)
            return {error: describeNoPlace(room, user, objectTypeIndex, center, dir, made.scale)};

        await AgentSignalUtil.send(ctx, "addObjectSignal",
            new AddObjectSignal(room.id, user.id, user.userName, objectTypeIndex, objectId, transform, made.metadata));
        const added = room.objectById[objectId];
        if (added == undefined)
            return {error: "It couldn't be added there."};
        return (price > 0) ? {added: describeObject(added), spent: price, dollars: getDollars(ctx)}
            : {added: describeObject(added)};
    },
    editObject: async (ctx: AgentUserContext, edit: AgentObjectEdit): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: NOT_IN_A_ROOM};
        const obj = room.objectById[edit.id];
        if (obj == undefined || !isEditable(obj))
            return {error: NOTHING_BY_THAT_ID};
        const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
        const typeName = objectType.toLowerCase();
        // Whose it is to change is said before what it has to change; the checks below have the last word.
        if (["Door", "Label", "Volume"].includes(objectType) && !RoomValidationUtil.isRoomSuperuser(ctx.user, room)
            && !RoomValidationUtil.userIsAdmin(ctx.user))
        {
            return {error: describeUntouchable(room, ctx.user, obj, "changes")};
        }
        if (["Mirror", "ZoneRent"].includes(objectType) && !RoomValidationUtil.userIsAdmin(ctx.user))
            return {error: describeUntouchable(room, ctx.user, obj, "changes")};

        const changes: {key: number, value: string}[] = [];
        const refuse = (field: string) => ({error: `A ${typeName} has no ${field} to change.`});
        if (edit.picture != undefined)
        {
            if (objectType == "Prop")
                return {error: "A prop is as large as its picture, so its picture stays: remove it and add another."};
            if (objectType != "Canvas")
                return refuse("picture");
            const problem = describeBadPicture(edit.picture, "painting");
            if (problem != undefined)
                return {error: problem};
            changes.push({key: ObjectMetadataKeyEnumMap.ImagePath, value: edit.picture});
        }
        if (edit.look != undefined)
        {
            const look = getLook(objectType, edit.look);
            if (look == undefined)
                return {error: describeLooks(objectType)};
            changes.push({key: ObjectMetadataKeyEnumMap.InstancedMeshComposition, value: look});
        }
        if (edit.switchedOn != undefined)
        {
            if (objectType != "Cannon")
                return refuse("switch");
            if (CannonStateUtil.isScrap(obj))
                return {error: SCRAP_HAS_NO_SWITCH};
            changes.push({key: ObjectMetadataKeyEnumMap.CannonState, value: CannonStateUtil.encodeSwitch(edit.switchedOn)});
        }
        if (edit.turn != undefined)
        {
            if (objectType != "Cannon")
                return {error: ONLY_SCRAP_TURNS};
            if (!CannonStateUtil.isScrap(obj))
                return {error: CANNON_TURNS_ITSELF};
            changes.push({key: ObjectMetadataKeyEnumMap.QuarterTurns,
                value: QuarterTurnsUtil.encode(QuarterTurnsUtil.getQuarterTurns(obj) + edit.turn)});
        }
        if (changes.length == 0)
            return {error: "Give something to change."};

        const signals = changes.map(({key, value}) => new SetObjectMetadataSignal(room.id, obj.objectId, key, value));
        if (!signals.every(signal => ObjectUpdateUtil.canSetObjectMetadata(ctx.user, room, signal)))
            return {error: describeUntouchable(room, ctx.user, obj, "changes")};
        const spent = AgentBudgetUtil.describeSpentEdits(ctx.user.id, signals.length);
        if (spent != undefined)
            return {error: spent};
        for (const signal of signals)
            await AgentSignalUtil.send(ctx, "setObjectMetadataSignal", signal);
        return {edited: describeObject(obj)};
    },
    // Rehangs it on another face, at the size it is. A picture on a floor or ceiling turns its top toward the side
    // given (north if none); on a wall it is upright.
    moveObject: async (ctx: AgentUserContext, objectId: string, on: AgentFace, top?: AgentSide): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: NOT_IN_A_ROOM};
        const obj = room.objectById[objectId];
        if (obj == undefined || !isEditable(obj))
            return {error: NOTHING_BY_THAT_ID};
        const user = ctx.user;
        if (!isAttached(obj))
            return {error: describeUntouchable(room, user, obj, "moves")};
        const config = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex);
        if (!config.canUserSetObjectTransform(user, room, obj,
            new SetObjectTransformSignal(room.id, objectId, obj.transform, true))
            || RestrictedZoneUtil.blocksObjectEdit(user, room, obj.objectTypeIndex, obj.transform))
        {
            return {error: describeUntouchable(room, user, obj, "moves")};
        }

        const quadIndex = AgentGridUtil.getFaceQuadIndex(on);
        if (quadIndex < 0 || !VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, quadIndex))
            return {error: describeHiddenFace(on)};
        const {center, dir} = AgentGridUtil.getFaceCenter(room.voxelGrid.voxels, quadIndex);
        if (!ObjectAttachmentUtil.allowsFacing(obj.objectTypeIndex, dir))
            return {error: describeFacings(obj.objectTypeIndex)};

        // A picture is turned to suit the face it goes on, which changes a prop's shape as it changes its turn. Scrap
        // keeps its own.
        const hasTurns = config.objectType != "Cannon" && obj.metadata[ObjectMetadataKeyEnumMap.QuarterTurns] != undefined;
        const turns = hasTurns ? getQuarterTurns(dir, top) : 0;
        const turnsChange = hasTurns && turns != QuarterTurnsUtil.getQuarterTurns(obj);
        const imagePath = obj.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str ?? "";
        const scale = (config.objectType == "Prop")
            ? PropObjectTypeConfig.util.getImageScale(imagePath, turns) ?? obj.transform.scale
            : ObjectScaleUtil.sanitize(obj.objectTypeIndex, obj.transform.scale);
        const signalFor = (transform: ObjectTransform) => turnsChange
            ? new SetObjectMetadataSignal(room.id, objectId, ObjectMetadataKeyEnumMap.QuarterTurns,
                QuarterTurnsUtil.encode(turns), transform)
            : new SetObjectTransformSignal(room.id, objectId, transform, true);
        const accepts = (transform: ObjectTransform) => {
            const signal = signalFor(transform);
            return (signal instanceof SetObjectMetadataSignal) ? ObjectUpdateUtil.canSetObjectMetadata(user, room, signal)
                : ObjectUpdateUtil.canSetObjectTransform(user, room, signal);
        };
        const transform = findTransform(room, obj.objectTypeIndex, center, dir, scale, accepts);
        if (transform == undefined)
            return {error: describeNoPlace(room, user, obj.objectTypeIndex, center, dir, scale)};
        const spent = AgentBudgetUtil.describeSpentEdits(ctx.user.id, 1);
        if (spent != undefined)
            return {error: spent};

        const signal = signalFor(transform);
        await AgentSignalUtil.send(ctx, (signal instanceof SetObjectMetadataSignal)
            ? "setObjectMetadataSignal" : "setObjectTransformSignal", signal);
        return {moved: describeObject(obj)};
    },
    removeObject: async (ctx: AgentUserContext, objectId: string): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        if (room == undefined)
            return {error: NOT_IN_A_ROOM};
        const obj = room.objectById[objectId];
        if (PetOwnerUtil.isPet(obj))
            return {error: "A pet isn't removed: its owner sells it (sell_pet)."};
        if (obj == undefined || !isEditable(obj))
            return {error: NOTHING_BY_THAT_ID};
        const signal = new RemoveObjectSignal(room.id, objectId);
        if (!ObjectUpdateUtil.canRemoveObject(ctx.user, room, signal))
            return {error: describeUntouchable(room, ctx.user, obj, "removes")};
        const spent = AgentBudgetUtil.describeSpentEdits(ctx.user.id, 1);
        if (spent != undefined)
            return {error: spent};

        await AgentSignalUtil.send(ctx, "removeObjectSignal", signal);
        return (room.objectById[objectId] == undefined) ? {removed: objectId} : {error: "It couldn't be removed."};
    },
}

// What it is, where it hangs (the block it lies on, and that block's side) and how large it is.
function describeObject(obj: AddObjectSignal): object
{
    const config = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex);
    const transform = ObjectAttachmentUtil.quantize(obj.objectTypeIndex, obj.transform);
    const imagePath = obj.metadata[ObjectMetadataKeyEnumMap.ImagePath]?.str;
    // (What is left of a pet is still under the pet's name.)
    const text = (obj.objectTypeIndex == petScrapTypeIndex) ? PetIdentityUtil.getObjectIdentity(obj).name
        : LabelTextUtil.getText(obj);
    const image = (imagePath != undefined && ImageMapUtil.getImageMap("PictureImageMap").hasImagePath(imagePath))
        ? ImageMapUtil.getImageMap("PictureImageMap").getImageMetadataByPath(imagePath) : undefined;
    return {
        id: obj.objectId,
        type: config.objectType.toLowerCase(),
        on: AgentGridUtil.getFaceBehind(transform.pos, transform.dir),
        size: toBlockSize(ObjectScaleUtil.getObjectSize(obj.objectTypeIndex, transform.scale)),
        picture: imagePath,
        shows: image ? describePicture(image.keywords) : undefined,
        text: (text.length > 0) ? text : undefined,
        look: getLookNumber(obj),
        by: (obj.sourceUserName.length > 0) ? obj.sourceUserName : undefined,
        ...((obj.objectTypeIndex == cannonTypeIndex) ? describeCannon(obj) : {}),
        note: (obj.objectTypeIndex == npcTypeIndex) ? STILL_NPC_NOTE
            : (obj.objectTypeIndex == petScrapTypeIndex) ? (PetScrapUtil.isReviving(obj) ? REVIVING_SCRAP_NOTE : PET_SCRAP_NOTE)
            : (obj.objectTypeIndex == mirrorTypeIndex) ? describeMirror(obj)
            : (obj.objectTypeIndex != cannonTypeIndex) ? undefined
            : CannonStateUtil.isScrap(obj) ? SCRAP_NOTE : CANNON_NOTE,
    };
}

// Whether a cannon is switched on, and how many balls it has left to fire; or that it is scrap, which has no switch, and
// the side of the room its fallen barrel lies toward.
function describeCannon(obj: AddObjectSignal): {switchedOn?: boolean, ballsLeft: number, scrap?: boolean,
    pointing?: AgentSide}
{
    const state = CannonStateUtil.getObjectState(obj);
    if (!CannonStateUtil.isScrap(obj))
        return {switchedOn: state.on, ballsLeft: state.ballsLeft};
    const {dir} = obj.transform;
    const lies = CannonStateUtil.getShownAim(state, dir, QuarterTurnsUtil.getQuarterTurns(obj));
    return {scrap: true, ballsLeft: state.ballsLeft,
        pointing: AgentGridUtil.getSide(CannonAimUtil.getDirection(dir, {yaw: lies.yaw, pitch: 0}))};
}

// Why a type can't go on the side asked for: which sides of a block it takes.
function describeFacings(objectTypeIndex: number): string
{
    const typeName = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex).objectType.toLowerCase();
    return ObjectAttachmentUtil.allowsFacing(objectTypeIndex, DIR_VEC_BY_NAME["+y"])
        ? `A ${typeName} stands only on a floor or a wall: an up, north, south, east or west side.`
        : `A ${typeName} hangs only on a wall: a north, south, east or west side.`;
}

function getDollars(ctx: AgentUserContext): number
{
    return ctx.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0;
}

// What a mirror shows, through its surface's color as far as that is opaque (see MirrorObjectTypeConfig).
function describeMirror(obj: AddObjectSignal): string
{
    const percent = Math.round(100 * MirrorObjectTypeConfig.util.getOpacity(obj));
    const color = ColorUtil.rgbToHex(ColorUtil.paletteIndexToRGB(MIRROR_COLOR_PALETTE_NAME,
        MirrorObjectTypeConfig.util.getColorIndex(obj)));
    if (percent <= 0)
        return `A mirror: it shows the room in front of it reflected, people too. ${MIRROR_ADMIN_NOTE}`;
    if (percent >= 100)
        return `A mirror covered over in ${color}: it shows no reflection. ${MIRROR_ADMIN_NOTE}`;
    return `A mirror tinted ${color}, ${percent}% opaque: it shows the room in front of it reflected through the `
        + `tint, people too. ${MIRROR_ADMIN_NOTE}`;
}

function describeZone(room: Room, user: User, zone: AddObjectSignal): object
{
    return {
        id: zone.objectId,
        name: VolumeObjectTypeConfig.util.getName(zone),
        ...AgentGridUtil.fromRoomVolume(VolumeObjectTypeConfig.util.getRoomVolume(zone.transform)),
        keptFor: VolumeObjectTypeConfig.util.getZoneUserName(zone),
        youMayBuild: !RestrictedZoneUtil.blocksUser(user, room, zone),
    };
}

// A picture's first few keywords, its categories aside: a painting's title and painter, an object's name.
function describePicture(keywords: string | undefined): string
{
    return ImageMap.getOwnKeywords(keywords).slice(0, PICTURE_DESCRIPTION_WORDS).join(", ");
}

// The pictures of a kind a chooser offers, in its order: staging ones only off the live server (see ImageChoiceUtil).
function getOfferedPictures(imageMap: ImageMap, kind: string): ImageMetadata[]
{
    return imageMap.getImageMetadataListInSubfolder(PICTURE_SUBFOLDERS[kind])
        .filter(image => !IS_PUBLIC_SITE || !image.staging)
        .sort(ImageMap.compareOffered);
}

function describeBadPicture(imagePath: string | undefined, kind: string): string | undefined
{
    if (imagePath == undefined || imagePath.length == 0)
        return `It needs a picture: find_pictures finds ${(kind == "painting") ? "paintings" : "objects"}.`;
    if (!getOfferedPictures(ImageMapUtil.getImageMap("PictureImageMap"), kind).some(image => image.path == imagePath))
        return `"${imagePath}" isn't one of the ${(kind == "painting") ? "paintings" : "objects"} find_pictures finds.`;
    return undefined;
}

// A size in blocks, from one in world units (its width along the face, then its height).
function toBlockSize(size: Vec3 | undefined): number[] | undefined
{
    return size && [size.x / VOXEL_CELL_SIZE, size.y / VOXEL_CELL_SIZE];
}

// The look of a type numbered as its looks are (see PreEncodedCompositionIndexMap), stored as its metadata is.
function getLook(objectType: string, look: number): string | undefined
{
    const compositionIndices = getLookCompositionIndices(objectType);
    if (!Number.isInteger(look) || look < 0 || look >= compositionIndices.length)
        return undefined;
    return CompositionMetadataUtil.encodeIndexed(compositionIndices[look], ObjectTypeConfigMap.getConfigByIndex(
        ObjectTypeConfigMap.getIndexByType(objectType)).components.spawnedByAny!.instancedMeshComposer!.codecVersion);
}

function getLookNumber(obj: AddObjectSignal): number | undefined
{
    const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
    const stored = obj.metadata[ObjectMetadataKeyEnumMap.InstancedMeshComposition]?.str;
    const look = getLookCompositionIndices(objectType).findIndex((_, look) => getLook(objectType, look) == stored);
    return (look >= 0) ? look : undefined;
}

function getLookCompositionIndices(objectType: string): number[]
{
    return LOOK_CHOOSING_OBJECT_TYPES.includes(objectType) ? (PreEncodedCompositionIndexMap[objectType] ?? []) : [];
}

function describeLooks(objectType: string): string
{
    const numLooks = getLookCompositionIndices(objectType).length;
    return (numLooks > 0) ? `A ${objectType.toLowerCase()}'s look is a number from 0 to ${numLooks - 1}.`
        : `A ${objectType.toLowerCase()} has no looks to choose from.`;
}

// The turn that shows a picture upright on a wall, or with its top toward a side on a floor or ceiling.
function getQuarterTurns(dir: Vec3, top: AgentSide | undefined): number
{
    if (dir.y == 0)
        return 0;
    const wanted = AgentGridUtil.getSideDir((top != undefined && top != "up" && top != "down") ? top : "north");
    for (let turns = 0; turns < 4; ++turns)
    {
        if (Vector3DUtil.equal(QuarterTurnsUtil.getContentUp(dir, turns), wanted))
            return turns;
    }
    return 0;
}

// The metadata a new object of the type starts with, as a browser's would (see ObjectPlacementUtil), and its scale
// where that is decided by more than room (a picture's, or the size asked for).
function makeContent(objectType: string, request: AgentObjectRequest,
    dir: Vec3): {metadata: ObjectMetadata, scale: Vec3 | undefined} | {error: string}
{
    const objectTypeIndex = ObjectTypeConfigMap.getIndexByType(objectType);
    const sized = getRequestedScale(objectTypeIndex, request);
    if (typeof sized == "string")
        return {error: sized};
    const turns = getQuarterTurns(dir, request.top);
    const look = (request.look != undefined) ? getLook(objectType, request.look) : undefined;
    if (request.look != undefined && look == undefined)
        return {error: describeLooks(objectType)};

    switch (objectType)
    {
        case "Canvas":
        {
            const problem = describeBadPicture(request.picture, "painting");
            if (problem != undefined)
                return {error: problem};
            return {scale: sized, metadata: toMetadata({
                [ObjectMetadataKeyEnumMap.ImagePath]: request.picture!,
                // Frameless unless a frame is asked for, as a canvas added by hand is.
                [ObjectMetadataKeyEnumMap.InstancedMeshComposition]: look ?? CanvasObjectTypeConfig.util.getFramelessLook(),
                [ObjectMetadataKeyEnumMap.QuarterTurns]: QuarterTurnsUtil.encode(turns),
            })};
        }
        case "Prop":
        {
            const problem = describeBadPicture(request.picture, "object");
            if (problem != undefined)
                return {error: problem};
            return {scale: PropObjectTypeConfig.util.getImageScale(request.picture!, turns), metadata: toMetadata({
                [ObjectMetadataKeyEnumMap.ImagePath]: request.picture!,
                [ObjectMetadataKeyEnumMap.QuarterTurns]: QuarterTurnsUtil.encode(turns),
            })};
        }
        case "Lamp":
            return {scale: sized, metadata: toMetadata({
                [ObjectMetadataKeyEnumMap.LightProperties]: LampObjectTypeConfig.util.getDefaultLightProperties(),
            })};
        case "Fan":
            return {scale: undefined, metadata: toMetadata({
                [ObjectMetadataKeyEnumMap.ForceProperties]: FanObjectTypeConfig.util.getDefaultForceProperties(),
                [ObjectMetadataKeyEnumMap.FanColor]: FanObjectTypeConfig.util.getDefaultColor(),
            })};
        // Switched on, as a browser adds one: the server plays it from there (see CannonUtil).
        case "Cannon":
            return {scale: undefined, metadata: toMetadata({
                [ObjectMetadataKeyEnumMap.CannonState]: CannonStateUtil.encodeSwitch(true),
            })};
        default:
            return {error: `Only ${AgentObjectUtil.addableTypes.join(", ")} can be added.`};
    }
}

// The scale of the size asked for, in blocks (a side not given is as long as the other); undefined if none was, or
// what is wrong with it.
function getRequestedScale(objectTypeIndex: number, request: AgentObjectRequest): Vec3 | undefined | string
{
    if (request.width == undefined && request.height == undefined)
        return undefined;
    const config = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex);
    const base = config.components.spawnedByAny?.collider?.baseHitboxSize;
    if (config.scaling?.getFixedScale != undefined)
        return `A ${config.objectType.toLowerCase()} is as large as its picture: leave out width and height.`;
    if (config.scaling == undefined || base == undefined)
        return `A ${config.objectType.toLowerCase()} comes in one size: leave out width and height.`;

    const width = request.width ?? request.height!;
    const height = request.height ?? request.width!;
    const scale = {x: width * VOXEL_CELL_SIZE / base.sizeX, y: height * VOXEL_CELL_SIZE / base.sizeY,
        z: config.scaling.minScale.z};
    const sanitized = ObjectScaleUtil.sanitize(objectTypeIndex, scale);
    if (sanitized.x == scale.x && sanitized.y == scale.y)
        return sanitized;
    const min = toBlockSize(ObjectScaleUtil.getObjectSize(objectTypeIndex, config.scaling.minScale))!;
    const max = toBlockSize(ObjectScaleUtil.getObjectSize(objectTypeIndex, config.scaling.maxScale))!;
    return `A ${config.objectType.toLowerCase()} is from ${min[0]} to ${max[0]} blocks wide and from ${min[1]} to `
        + `${max[1]} high, in whole blocks.`;
}

function toMetadata(values: {[key: number]: string}): ObjectMetadata
{
    const metadata: ObjectMetadata = {};
    for (const [key, value] of Object.entries(values))
        metadata[Number(key)] = new EncodableByteString(value);
    return metadata;
}

// Where an object of the type, at the scale given (or the type's default for where it goes), hangs on a face: as near
// its middle as it can.
function findTransform(room: Room, objectTypeIndex: number, center: Vec3, dir: Vec3,
    scale: Vec3 | undefined, accepts: (transform: ObjectTransform) => boolean): ObjectTransform | undefined
{
    const place = (placedScale: Vec3) => ObjectAttachmentUtil.findPlacement(room, objectTypeIndex, center, dir,
        placedScale, accepts);
    return place(scale ?? ObjectScaleUtil.getDefaultScale(objectTypeIndex, fitting => place(fitting) != undefined));
}

function describeNoPlace(room: Room, user: User, objectTypeIndex: number, center: Vec3, dir: Vec3,
    scale: Vec3 | undefined): string
{
    if (RestrictedZoneUtil.blocksObjectEdit(user, room, objectTypeIndex,
        new ObjectTransform(center, dir, scale ?? {...UNIT_VEC3})))
    {
        return "A restricted zone covers that spot (look lists the zones).";
    }
    return "There is no room for it on that face: something else hangs there, or the face is too small.";
}

function describeHiddenFace(face: AgentFace): string
{
    return `The ${face.side} side of the cell at row ${face.row}, column ${face.column}, layer ${face.layer} doesn't show: `
        + "there is no block there, or another block covers that side (the floor is layer -1's up side).";
}

function describeFull(room: Room, objectTypeIndex: number): string | undefined
{
    const config = ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex);
    const maxCountPerRoom = ObjectCategoryConfigMap.getConfig(config.category).maxCountPerRoom;
    if (maxCountPerRoom == undefined || room.objectGroup.getCategoryCount(config.category) < maxCountPerRoom)
        return undefined;
    return `This room already holds as many of those as it may (${maxCountPerRoom}`
        + ((objectTypeIndex == cannonTypeIndex) ? ", scrap included: remove_object makes room)." : ").");
}

// Why the user may not change an object: who it belongs to, or a zone over it.
function describeUntouchable(room: Room, user: User, obj: AddObjectSignal, change: string): string
{
    const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
    if ((objectType == "Door" || objectType == "Label" || objectType == "Volume")
        && !RoomValidationUtil.isRoomSuperuser(user, room))
    {
        return `Only the room's owner (in a hub, an admin) ${change} its doors, labels and zones.`;
    }
    if (objectType == "Mirror" && !RoomValidationUtil.userIsAdmin(user))
        return `Only an admin ${change} a mirror.`;
    if (objectType == "ZoneRent" && !RoomValidationUtil.userIsAdmin(user))
        return `Only an admin ${change} a home's sign: rent_home rents the home it names.`;
    if (objectType == "Cannon" && change == "removes" && !CannonStateUtil.isScrap(obj))
        return CANNON_STAYS;
    if (PetScrapUtil.isReviving(obj))
        return "That pet is coming back to life: nobody moves or removes its scrap meanwhile.";
    if (objectType == "PetScrap" && change == "removes")
        return "Only the owner of the pet it was (by), or an admin, removes a pet's scrap.";
    if (RestrictedZoneUtil.blocksObjectEdit(user, room, obj.objectTypeIndex, obj.transform))
        return "A restricted zone covers it (look lists the zones).";
    return "That can't be done to it.";
}

// Hung on a face (a canvas, prop, lamp, fan, label, door, NPC or mirror), rather than a player, a zone or the room's
// blocks.
function isAttached(obj: AddObjectSignal): boolean
{
    return ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).attachment != undefined;
}

// What the object tools act on: anything placed, zones included.
function isEditable(obj: AddObjectSignal): boolean
{
    return isAttached(obj) || ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex) == VolumeObjectTypeConfig;
}

export default AgentObjectUtil;
