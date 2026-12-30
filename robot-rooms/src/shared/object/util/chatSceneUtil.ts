import Vec3 from "../../math/types/vec3";
import Room from "../../room/types/room";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, MAX_ROOM_X, MAX_ROOM_Y, MAX_ROOM_Z, STOREY_FLOOR_COLLISION_LAYER,
    VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import Voxel from "../../voxel/types/voxel";
import VoxelVertex from "../../voxel/types/voxelVertex";
import VoxelWalker from "../../voxel/types/voxelWalker";
import VoxelPathUtil, { NPC_WALKER } from "../../voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../voxel/util/voxelQueryUtil";
import ObjectCategoryConfigMap from "../maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../maps/objectTypeConfigMap";
import AddObjectSignal from "../types/addObjectSignal";
import { ChatPlaceKind } from "../types/chatPlaceKind";
import ChatSceneEntry from "../types/chatSceneEntry";
import ChatSceneSubject from "../types/chatSceneSubject";
import { ChatSceneTie } from "../types/chatSceneTie";
import ChatTask from "../types/chatTask";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../types/chatTaskKind";
import { ObjectCategoryEnumMap } from "../types/objectCategory";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import DoorObjectTypeConfig from "../types/objectTypeConfig/doorObjectTypeConfig";
import { PLAYER_HEIGHT } from "../types/objectTypeConfig/playerObjectTypeConfig";
import ZoneRentObjectTypeConfig from "../types/objectTypeConfig/zoneRentObjectTypeConfig";
import { PetActionEnumMap } from "../types/petAction";
import AdminPrefsUtil from "./adminPrefsUtil";
import { TOLD_OWNER, TOLD_UNNAMED } from "./chatTellUtil";
import HelperBehaviorUtil from "./helperBehaviorUtil";
import HomeUtil from "./homeUtil";
import LabelTextUtil from "./labelTextUtil";
import ObjectObstacleUtil from "./objectObstacleUtil";
import PetBodyUtil from "./petBodyUtil";
import PetIdentityUtil from "./petIdentityUtil";
import PetOwnerUtil from "./petOwnerUtil";
import PetShownStateUtil from "./petShownStateUtil";

// The most things placed in the room, homes, and pets, helpers and people a scene lists within reach, and the most of
// those out of it: the nearest of each, and of those alike in every way (two lamps of one color) only the nearest.
export const CHAT_SCENE_MAX_THINGS = 10;
export const CHAT_SCENE_MAX_HOMES = 6;
// Of doors, all a room can have: asked about one it wasn't told of, a helper says that there is none.
export const CHAT_SCENE_MAX_DOORS = ObjectCategoryConfigMap.getMaxCountPerRoom(ObjectCategoryEnumMap.Door);
export const CHAT_SCENE_MAX_MOVERS = 6;
export const CHAT_SCENE_MAX_MOVERS_ELSEWHERE = 12;
// Where a door leads out of the game, to a web page (see getDoorDestination): no room's id is this.
export const CHAT_DOOR_TO_WEB_PAGE = "web";
// Feet this much higher or lower stand on another level, where one that doesn't climb never goes; a thing hung on a
// wall is on the level under it.
export const CHAT_SCENE_FLOOR_HEIGHT = 1;
export const CHAT_SCENE_HUNG_HEIGHT = PLAYER_HEIGHT + CHAT_SCENE_FLOOR_HEIGHT;
// What is stood on over a room's first floor: the slab of its second, and its ceiling, the top of which is its roof (see
// VoxelQueryUtil.isRoofVoxelQuad). So nothing is more floors than this from anything else.
const SLAB_LAYERS = [STOREY_FLOOR_COLLISION_LAYER, COLLISION_LAYER_MAX];
export const CHAT_SCENE_MAX_FLOORS = SLAB_LAYERS.length;
// A place is told from where one stands only this far off, and "far" only from this far.
export const CHAT_SCENE_MIN_PLACE_DISTANCE = 3;
export const CHAT_SCENE_FAR_DISTANCE = 10;
// The walls about a place are looked for this far out from it, the eight ways across the floor, at about the height of
// a body's chest. Walled this many ways it is a nook, and this many a corner (one straight wall closes three); open
// with none.
export const CHAT_SCENE_WALL_REACH = 3;
const WALL_HEIGHT = 0.6 * PLAYER_HEIGHT;
export const CHAT_SCENE_NOOK_WALLS = 6;
export const CHAT_SCENE_CORNER_WALLS = 4;
const DIRECTIONS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// What is in the room of a helper or a pet as someone speaks to it, for its answer to know of and to send it somewhere
// (see ChatTask): within its reach, the things placed there that are worth going to, the homes by the kiosks they are
// rented at (see HomeUtil), the doors, the pets, helpers and people, and a few places with nothing of their own, found
// from the blocks about them; and beyond it, the room's other homes, doors, pets, helpers and people, which it knows of
// but goes to none of. Pets, helpers and people beyond the most it lists it is not told of (see ChatSceneEntry.untold),
// and still finds by name, where it is sent to tell one of them something (see toTask). Read from the room as whoever
// plays it holds it; what each is called is the server's to say (see ChatSceneWordsUtil).
const ChatSceneUtil =
{
    // Whoever it answers first, then the rest within reach, and those out of it after, marked so. from: its feet.
    // selfObjectId, speakerObjectId: its own object, which is left out, and the player of whoever it answers. helperPlaces:
    // where each helper of the room stands now, by its NPC's id, which the room keeps at home. range: how far it may go, and
    // climbs: whether to another level (see CHAT_SCENE_FLOOR_HEIGHT); no thing beyond either is listed. stays: whether it
    // keeps to its post, which puts all out of its reach.
    observe: (room: Room, from: Vec3, options: {selfObjectId: string, speakerObjectId: string,
        helperPlaces: {[objectId: string]: Vec3}, range: number, climbs: boolean, walker?: VoxelWalker,
        stays?: boolean}): ChatSceneEntry[] =>
    {
        const {voxelGrid: {voxels}, objectById} = room;
        const {selfObjectId, speakerObjectId, helperPlaces, range, climbs} = options;
        const self = objectById[selfObjectId];
        const speaker = objectById[speakerObjectId];
        const human = (self == undefined) ? "" : PetOwnerUtil.getOwnerUserID(self);
        const tiedTo = {speaker: speaker?.sourceUserID ?? "", human};
        // (A home is rented under its renter's name.)
        const namesTiedTo = {speaker: speaker?.sourceUserName ?? "", human: (human.length > 0) ? self.sourceUserName : ""};
        const answered: ChatSceneEntry[] = [];
        const things: ChatSceneEntry[] = [];
        const homes: ChatSceneEntry[] = [];
        const doors: ChatSceneEntry[] = [];
        const movers: ChatSceneEntry[] = [];
        const away: ChatSceneEntry[] = [];
        for (const obj of Object.values(objectById))
        {
            if (obj.objectId == selfObjectId)
                continue;
            const mover = describeMover(obj, tiedTo);
            const isKiosk = ZoneRentObjectTypeConfig.util.isKiosk(obj);
            const thing = (mover != undefined) ? undefined
                : isKiosk ? describeHome(room, obj, namesTiedTo) : HelperBehaviorUtil.describeThing(obj);
            if (mover == undefined && thing == undefined)
                continue;
            const at = (mover == undefined) ? obj.transform.pos
                : (mover.objectType == "Pet") ? PetBodyUtil.getFeet(obj.transform.pos)
                : (mover.objectType == "Npc") ? (helperPlaces[obj.objectId] ?? obj.transform.pos)
                : VoxelPathUtil.feetOf(obj.transform.pos);
            const rise = at.y - from.y;
            const level = (rise < -CHAT_SCENE_FLOOR_HEIGHT) ? -1
                : (rise > (mover == undefined ? CHAT_SCENE_HUNG_HEIGHT : CHAT_SCENE_FLOOR_HEIGHT)) ? 1 : 0;
            const distance = getSpan(at, from);
            const near = distance <= range && (climbs || level == 0);
            const entry: ChatSceneEntry = {subject: {...(mover ?? thing!), distance, ...tellLevel(level, at, from)},
                objectId: obj.objectId, at: {...at}, moves: mover != undefined};
            if (thing?.objectType == "Door")
            {
                entry.subject.leadsTo = ChatSceneUtil.getDoorDestination(obj);
                doors.push(near ? entry : toldOnly(entry));
            }
            else if (isKiosk)
                homes.push(near ? entry : toldOnly(entry));
            else if (mover?.tie == "speaker")
                answered.push(near ? entry : toldOnly(entry));
            else if (mover != undefined)
                (near ? movers : away).push(entry);
            else if (near)
                things.push(entry);
        }
        // Those that are someone else's last, so that no number of them leaves out one for rent.
        const nearestHomes = nearestOfEach(homes)
            .sort((a, b) => Number(a.subject.tie == "othersHome") - Number(b.subject.tie == "othersHome"))
            .slice(0, CHAT_SCENE_MAX_HOMES);
        const nearestDoors = nearestOfEach(doors).slice(0, CHAT_SCENE_MAX_DOORS);
        const nearestMovers = nearestOfEach(movers);
        const moversElsewhere = nearestOfEach([...nearestMovers.slice(CHAT_SCENE_MAX_MOVERS), ...away]).map(toldOnly);
        const entries = [
            ...answered,
            ...nearestOfEach(things).slice(0, CHAT_SCENE_MAX_THINGS),
            ...[...nearestHomes, ...nearestDoors].filter(({subject}) => !subject.outOfReach),
            ...nearestMovers.slice(0, CHAT_SCENE_MAX_MOVERS),
            ...(options.stays ? [] : findPlaces(voxels, objectById, from, range, climbs, options.walker ?? NPC_WALKER)),
            ...[...nearestHomes, ...nearestDoors].filter(({subject}) => subject.outOfReach),
            ...moversElsewhere.slice(0, CHAT_SCENE_MAX_MOVERS_ELSEWHERE),
            // (Last, so that the numbers of those it is told of stay theirs.)
            ...moversElsewhere.slice(CHAT_SCENE_MAX_MOVERS_ELSEWHERE).map(entry => ({...entry, untold: true})),
        ];
        return options.stays ? entries.map(toldOnly) : entries;
    },
    // What of a scene its answer is told of, in the scene's order.
    getTold: (entries: ChatSceneEntry[]): ChatSceneSubject[] =>
    {
        return entries.filter(entry => !entry.untold).map(entry => entry.subject);
    },
    // Where a door leads: a room's id, the hubs (HUB_ROOM_ID_KEYWORD), a web page out of the game
    // (CHAT_DOOR_TO_WEB_PAGE), or "" for nowhere, as one leading back into its own room does.
    getDoorDestination: (door: AddObjectSignal): string =>
    {
        if (DoorObjectTypeConfig.util.getDestinationUrl(door).length > 0)
            return CHAT_DOOR_TO_WEB_PAGE;
        const roomID = DoorObjectTypeConfig.util.getDestinationRoomId(door);
        return (roomID == door.roomID) ? "" : roomID;
    },
    // Whether feet stand on the second of a room's two floors.
    isOnSecondFloor: (feet: Vec3): boolean =>
    {
        return getFloor(feet) == 1;
    },
    // Whether they stand on its roof, over both.
    isOnRoof: (feet: Vec3): boolean =>
    {
        return getFloor(feet) == SLAB_LAYERS.length;
    },
    // What an answer has its speaker do, about the entry of that number in the scene it was asked with (from 1), if it
    // is about one within its reach; undefined where it needs one and names none. Going to someone who may move is
    // joining them, joining what stays put is going to it, and leading someone to a mover leads to where it now stands.
    // Going to whoever it answers is going along with them, and a hug that names anyone else is for that one.
    // Whoever it is to tell something is named by number, or else by name (told: see ChatReplyAction): the one of the
    // scene called so, within its reach or not, or nobody it knows of, which is its to find out as it sets off (see
    // ChatTellUtil); with no words for them, it only joins them. An attack is on a pet it was told it attacks if asked
    // (see ChatSceneSubject.wouldAttack), and on nobody else.
    toTask: (kind: ChatTaskKind, index: number | undefined, remark: string, entries: ChatSceneEntry[],
        told?: {name: string, answer: string}): ChatTask | undefined =>
    {
        const K = ChatTaskKindEnumMap;
        // (A number is only ever of one it was told of.)
        const numbered = (index == undefined || entries[index - 1]?.untold) ? undefined : entries[index - 1];
        if (kind == K.Attack)
        {
            return numbered?.subject.wouldAttack
                ? {kind, targetId: numbered.objectId, at: {...numbered.at}, remark: ""} : undefined;
        }
        const tells = kind == K.Tell;
        const entry = (tells && !numbered?.moves) ? findNamed(entries, told?.name ?? "") : numbered;
        const isToSpeaker = entry?.subject.tie == "speaker";
        const goes = kind == K.Go || kind == K.Lead || kind == K.Join || tells;
        // (Whoever it answers has its words already.)
        if (tells && isToSpeaker)
            return undefined;
        // (Its word for getting there is no excuse for leaving them, which is what following ends on.)
        if (goes && isToSpeaker)
            return {kind: K.Follow, targetId: "", at: undefined, remark: ""};
        // (A hug that names a thing has the number wrong: it is for whoever asked.)
        if (!goes && (kind != K.Hug || !entry?.moves || isToSpeaker))
            return {kind, targetId: "", at: undefined, remark};
        if (tells && remark.length > 0)
        {
            const name = (entry == undefined) ? (told?.name ?? "").trim() : ((entry.subject.name ?? "").length > 0)
                ? entry.subject.name! : (entry.subject.tie == "yourHuman") ? TOLD_OWNER : TOLD_UNNAMED;
            return (name.length == 0) ? undefined : {kind, targetId: entry?.objectId ?? "",
                at: (entry == undefined) ? undefined : {...entry.at}, remark, told: {name, answer: told?.answer ?? ""}};
        }
        if (entry == undefined || entry.subject.outOfReach)
            return undefined;
        if (kind == K.Lead)
            return {kind, targetId: entry.moves ? "" : entry.objectId, at: {...entry.at}, remark};
        if (kind == K.Hug)
            return {kind, targetId: entry.objectId, at: {...entry.at}, remark};
        return {kind: entry.moves ? K.Join : K.Go, targetId: entry.objectId, at: {...entry.at}, remark};
    },
}

// A pet that lives, a helper that is played, or a player that can be seen: by what it is, and its name; a pet with whose
// it is, by the user ids of whoever the answer is for and of the answering pet's own human ("" for none), and those two
// with no name: what either is called is told apart, if at all (see ChatVisitorUtil and PetChatUtil).
function describeMover(obj: AddObjectSignal, tiedTo: {speaker: string, human: string}):
    Omit<ChatSceneSubject, "distance" | "floors"> | undefined
{
    const objectType = ObjectTypeConfigMap.getConfigByIndex(obj.objectTypeIndex).objectType;
    if (PetOwnerUtil.isPet(obj))
    {
        if (PetShownStateUtil.getObjectState(obj).action == PetActionEnumMap.Dead)
            return undefined;
        const owner = PetOwnerUtil.getOwnerUserID(obj);
        const tie: ChatSceneTie = (owner.length == 0) ? "roomsPet" : (owner == tiedTo.speaker) ? "theirPet"
            : (owner == tiedTo.human) ? "yourHumansPet" : "othersPet";
        return {objectType: "Pet", name: PetIdentityUtil.getObjectIdentity(obj).name, tie,
            ...(tie == "othersPet" ? {ownerName: obj.sourceUserName} : {})};
    }
    if (objectType == "Npc")
    {
        return HelperBehaviorUtil.isPlayed(obj)
            ? {objectType, name: LabelTextUtil.toName(LabelTextUtil.getText(obj))} : undefined;
    }
    if (objectType != "Player" || AdminPrefsUtil.isGhost(obj))
        return undefined;
    const isAgent = (obj.metadata[ObjectMetadataKeyEnumMap.AgentMark]?.str ?? "") == "1";
    const tie: ChatSceneTie | undefined = (obj.sourceUserID == tiedTo.speaker) ? "speaker"
        : (obj.sourceUserID == tiedTo.human) ? "yourHuman" : undefined;
    return {objectType: isAgent ? "Agent" : "Player", ...(tie == undefined ? {name: obj.sourceUserName} : {name: "", tie})};
}

// Whoever of a scene a name written in a number's place means: the pet, helper or person called just so, else the one
// whose name is in it ("the pet Rusty"), the longest such name first; and a pet's own human, by "owner".
function findNamed(entries: ChatSceneEntry[], written: string): ChatSceneEntry | undefined
{
    const spaced = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
    const name = spaced(written);
    if (name.trim().length == 0)
        return undefined;
    const named = entries.filter(entry => entry.moves && spaced(entry.subject.name ?? "").trim().length > 0);
    return named.find(entry => spaced(entry.subject.name!) == name)
        ?? named.filter(entry => name.includes(spaced(entry.subject.name!)))
            .sort((a, b) => b.subject.name!.length - a.subject.name!.length)[0]
        ?? (name.includes(" owner ") ? entries.find(entry => entry.subject.tie == "yourHuman") : undefined);
}

// The home a kiosk rents out, if there is one, with whose it is, by the names of whoever the answer is for and of the
// answering pet's own human ("" for none).
function describeHome(room: Room, kiosk: AddObjectSignal, tiedTo: {speaker: string, human: string}):
    Omit<ChatSceneSubject, "distance" | "floors"> | undefined
{
    const {objectType} = ZoneRentObjectTypeConfig;
    const {exists, renterUserName} = HomeUtil.getStatus(room, kiosk);
    if (!exists)
        return undefined;
    if (renterUserName.length == 0)
        return {objectType};
    return (renterUserName == tiedTo.speaker) ? {objectType, tie: "theirHome"}
        : (renterUserName == tiedTo.human) ? {objectType, tie: "yourHumansHome"}
        : {objectType, tie: "othersHome", ownerName: renterUserName};
}

// What is told of something a level up (1) or down (-1) from where it is seen from, or level with it (0): another floor
// only where the two are on different ones of the room's, since stairs and platforms rise as much; else the rise.
function tellLevel(level: number, at: Vec3, from: Vec3): Pick<ChatSceneSubject, "floors" | "onRoof" | "rise">
{
    const floors = (level == 0) ? 0 : getFloor(at) - getFloor(from);
    if (floors != 0)
        return ChatSceneUtil.isOnRoof(at) ? {floors, onRoof: true} : {floors};
    return (level == 0) ? {floors} : {floors, rise: level};
}

// Which of a room's floors feet stand on, from 0, its roof the last: by the slabs they are over the middle of.
function getFloor(feet: Vec3): number
{
    return SLAB_LAYERS.filter(layer => feet.y > (layer + 0.5) * COLLISION_LAYER_HEIGHT).length;
}

// Something the scene tells of, which no answer may send it to.
function toldOnly(entry: ChatSceneEntry): ChatSceneEntry
{
    return {...entry, subject: {...entry.subject, outOfReach: true}};
}

// Nearest first, and of those alike in all a scene tells of them but where they are, only the nearest.
function nearestOfEach(entries: ChatSceneEntry[]): ChatSceneEntry[]
{
    const seen = new Set<string>();
    return entries.sort((a, b) => a.subject.distance - b.subject.distance).filter(({subject}) => {
        const key = [subject.objectType, subject.picture, subject.color, subject.text, subject.name, subject.tie,
            subject.ownerName, subject.leadsTo, subject.floors, subject.rise].join("\n");
        const first = !seen.has(key);
        seen.add(key);
        return first;
    });
}

// A few places it can walk to with nothing of their own to tell them by: the one most closed in by walls (a nook, or
// else a corner), one out in the open, a level one on another level (another floor, or a platform of its own), and one
// as far off as it can get; each only where the room has one, the nearest of its kind that is a walk away.
function findPlaces(voxels: Voxel[], objectById: {[objectId: string]: AddObjectSignal}, from: Vec3, range: number,
    climbs: boolean, walker: VoxelWalker): ChatSceneEntry[]
{
    const start = VoxelPathUtil.findStandingVertexNear(voxels, from, 1, undefined, walker);
    if (start == undefined)
        return [];
    const onFloor = (vertex: VoxelVertex) => Math.abs(VoxelPathUtil.toWorld(vertex).y - from.y) <= CHAT_SCENE_FLOOR_HEIGHT;
    const reach = VoxelPathUtil.findReach(voxels, start, range, vertex => climbs || onFloor(vertex),
        ObjectObstacleUtil.getClearance(objectById), walker);
    const picked = new Map<ChatPlaceKind, {vertex: VoxelVertex, walls: number}>();
    let last: VoxelVertex | undefined = undefined;
    // Nearest first, so the first of a kind is the nearest (of the walled kinds, the nearest of the most walled).
    for (const vertex of reach.vertices)
    {
        const place = VoxelPathUtil.toWorld(vertex);
        if (getSpan(place, from) < CHAT_SCENE_MIN_PLACE_DISTANCE)
            continue;
        last = vertex;
        if (!onFloor(vertex))
        {
            if (!picked.has("floor") && isLevel(voxels, vertex, walker))
                picked.set("floor", {vertex, walls: 0});
            continue;
        }
        const walls = countWalls(voxels, place);
        const kind: ChatPlaceKind | undefined = (walls >= CHAT_SCENE_NOOK_WALLS) ? "nook"
            : (walls >= CHAT_SCENE_CORNER_WALLS) ? "corner" : (walls == 0) ? "open" : undefined;
        if (kind != undefined && walls > (picked.get(kind)?.walls ?? -1))
            picked.set(kind, {vertex, walls});
    }
    // A nook is the better of the two walled kinds, and said alone.
    if (picked.has("nook"))
        picked.delete("corner");
    if (last != undefined && getSpan(VoxelPathUtil.toWorld(last), from) >= CHAT_SCENE_FAR_DISTANCE
        && ![...picked.values()].some(({vertex}) => vertex === last))
    {
        picked.set("far", {vertex: last, walls: 0});
    }
    return [...picked].map(([place, {vertex}]) => {
        const at = VoxelPathUtil.toWorld(vertex);
        const subject: ChatSceneSubject = {objectType: "Place", place, distance: getSpan(at, from),
            ...tellLevel(onFloor(vertex) ? 0 : Math.sign(at.y - from.y), at, from)};
        return {subject, objectId: "", at, moves: false};
    });
}

// Whether no way across the floor from a vertex steps up or down: a place on a floor, never on the stairs to it.
function isLevel(voxels: Voxel[], vertex: VoxelVertex, walker: VoxelWalker): boolean
{
    return !DIRECTIONS.some(([dc, dr]) => {
        for (let step = 1; step <= walker.climbLayers; ++step)
        {
            if ([vertex.layer - step, vertex.layer + step].some(layer => VoxelPathUtil.isStandable(voxels,
                {row: vertex.row + dr, col: vertex.col + dc, layer}, walker)))
            {
                return true;
            }
        }
        return false;
    });
}

// How many of the eight ways across the floor from a place are walled within reach: by a block, or the room's own edge,
// which is no wall over its roof.
function countWalls(voxels: Voxel[], place: Vec3): number
{
    const y = place.y + WALL_HEIGHT;
    return DIRECTIONS.filter(([dx, dz]) => {
        for (let out = VOXEL_CELL_SIZE; out <= CHAT_SCENE_WALL_REACH; out += VOXEL_CELL_SIZE)
        {
            const x = place.x + dx * out;
            const z = place.z + dz * out;
            if (x <= 0 || x >= MAX_ROOM_X || z <= 0 || z >= MAX_ROOM_Z)
                return y < MAX_ROOM_Y;
            if (VoxelQueryUtil.isPointInVoxelBlock(voxels, {x, y, z}))
                return true;
        }
        return false;
    }).length;
}

function getSpan(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

export default ChatSceneUtil;
