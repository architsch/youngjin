/**
 * Integration tests: what is around a helper or a pet as someone speaks to it (ChatSceneUtil), found over rooms built
 * for each case: the things placed there, the homes rented at its kiosks, the doors, the pets, helpers and people in
 * it, within its reach and beyond it, and the places with nothing of their own to tell them by (a nook, a corner, an
 * open spot, another floor, the far end); what an answer about one of them has its speaker do; and the words a reply is
 * told it all in, with where it is and the way to the Main Hub (ChatSceneWordsUtil).
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import ChatSceneUtil, { CHAT_DOOR_TO_WEB_PAGE, CHAT_SCENE_CORNER_WALLS, CHAT_SCENE_FAR_DISTANCE,
    CHAT_SCENE_FLOOR_HEIGHT, CHAT_SCENE_HUNG_HEIGHT, CHAT_SCENE_MAX_DOORS, CHAT_SCENE_MAX_HOMES, CHAT_SCENE_MAX_MOVERS,
    CHAT_SCENE_MAX_MOVERS_ELSEWHERE, CHAT_SCENE_MAX_THINGS, CHAT_SCENE_MIN_PLACE_DISTANCE, CHAT_SCENE_NOOK_WALLS,
    CHAT_SCENE_WALL_REACH } from "../../../src/shared/object/util/chatSceneUtil";
import { HOME_SIGN_WORDS } from "../../../src/shared/object/util/homeUtil";
import ChatSceneWordsUtil, { CHAT_SCENE_FAR, CHAT_SCENE_NEARNESS, KEEPS_POST_NOTE, NEVER_THROUGH_DOOR,
    STAYS_IN_ROOM_NOTE, THROUGH_DOOR_WITH_OWNER } from "../../../src/server/agent/util/chatSceneWordsUtil";
import ChatAsker from "../../../src/server/agent/types/chatAsker";
import { CHAT_ROOM_KINDS, ChatRoomKind } from "../../../src/server/agent/types/chatRoomKind";
import ChatThingUtil, { HUE_COLORS, OWN_AUTHOR, PALE_SATURATION, PROPER_WORDS, SAYABLE_TEXT_MAX_LENGTH,
    UNSPOKEN_KEYWORDS, WHITE_SATURATION } from "../../../src/server/agent/util/chatThingUtil";
import HubRoomUtil from "../../../src/server/room/util/hubRoomUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { ROOM_MARK_WORDS } from "../../../src/shared/room/util/roomDescUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { CHAT_PLACE_KINDS, ChatPlaceKind } from "../../../src/shared/object/types/chatPlaceKind";
import ChatSceneEntry from "../../../src/shared/object/types/chatSceneEntry";
import ChatSceneSubject from "../../../src/shared/object/types/chatSceneSubject";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import { NpcPersonality } from "../../../src/shared/object/types/npcPersonality";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { CANVAS_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import LampObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/lampObjectTypeConfig";
import { PROP_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/propObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { PetAction, PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import PetBodyUtil, { PET_WALKER } from "../../../src/shared/object/util/petBodyUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import Vec3 from "../../../src/shared/math/types/vec3";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { COLLISION_LAYER_HEIGHT, HUB_ROOM_ID_KEYWORD, LIGHT_COLOR_PALETTE_NAME, MAX_NPC_DROP_LAYERS, MAX_ROOM_X,
    NUM_COLLISION_LAYERS, NUM_VOXEL_COLS, STOREY_FLOOR_COLLISION_LAYER, TUTORIAL_SINGLE_PLAYER_MODE,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelWalker from "../../../src/shared/voxel/types/voxelWalker";
import VoxelPathUtil, { PLAYER_WALKER } from "../../../src/shared/voxel/util/voxelPathUtil";
import { addHomeZone, makeKiosk } from "../helpers/home";

const M = ObjectMetadataKeyEnumMap;
const K = ChatTaskKindEnumMap;
const TOP_LAYER = NUM_COLLISION_LAYERS - 1;
// A painting of the picture map's manifest that has a name to be told by, if it has one now (which pictures are enabled
// is the author's call); where only a picture's being there matters, any path does.
const MANIFEST: {images: {path: string, author: string, title: string, keywords?: string,
    disabled?: boolean}[]} = JSON.parse(fs.readFileSync(path.resolve(__dirname,
    "../../../../public/app/assets/pictures/manifest.json"), "utf8"));
const NAMED_PAINTING = MANIFEST.images.map(image => image.path)
    .find(picture => ChatThingUtil.describe({objectType: "Canvas", picture})?.kind == "art");
const PAINTING = NAMED_PAINTING ?? "1/1";

// A room with nothing in it: every voxel open, the room's own floor under all of them.
function openGrid(): Voxel[]
{
    const voxels = VoxelGrid.createBaseGrid().voxels;
    for (const voxel of voxels)
        voxel.blockLayerMask = 0;
    return voxels;
}

function fill(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            for (let layer = layers[0]; layer <= layers[1]; ++layer)
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= 1 << layer;
}

function clear(voxels: Voxel[], rows: [number, number], cols: [number, number], layers: [number, number]): void
{
    for (let row = rows[0]; row <= rows[1]; ++row)
        for (let col = cols[0]; col <= cols[1]; ++col)
            for (let layer = layers[0]; layer <= layers[1]; ++layer)
                voxels[row * NUM_VOXEL_COLS + col].blockLayerMask &= ~(1 << layer);
}

// Where the one asked stands in most scenes, the middle of the room, and how far it may go (made up for them).
const FROM: Vec3 = {x: 16, y: 0, z: 16};
const RANGE = 12;

function east(distance: number, y: number = 0): Vec3
{
    return {x: FROM.x + distance, y, z: FROM.z};
}

// Put there by a user of its own, unless by the one given.
function object(objectType: string, objectId: string, pos: Vec3, metadata: {[key: number]: string} = {},
    userName: string = "Admin", userID: string = `user-of-${objectId}`): AddObjectSignal
{
    return new AddObjectSignal("room", userID, userName, ObjectTypeConfigMap.getIndexByType(objectType),
        objectId, new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}),
        Object.fromEntries(Object.entries(metadata).map(([key, str]) => [key, new EncodableByteString(str)])));
}

// A door with these words on its plate, leading to a room by its id (this one's own leads nowhere), or out of the game
// to a web page.
function door(objectId: string, pos: Vec3, plate: string, leadsTo: {roomID?: string, url?: string} = {}): AddObjectSignal
{
    return object("Door", objectId, pos, {[M.Label]: plate,
        ...(leadsTo.roomID != undefined ? {[M.DestinationRoomId]: leadsTo.roomID} : {}),
        ...(leadsTo.url != undefined ? {[M.DestinationUrl]: leadsTo.url} : {})});
}

function sign(objectId: string, pos: Vec3, text: string): AddObjectSignal
{
    return object("Label", objectId, pos, {[M.Label]: text});
}

// A kiosk that rents out the home of that name: to that user, if any (until some time, of which a scene tells nothing).
function kiosk(objectId: string, pos: Vec3, zoneName: string, renterUserName: string = ""): AddObjectSignal
{
    return makeKiosk("room", {zoneName, renterUserName, rentEndTime: (renterUserName.length > 0) ? 1 : 0}, {objectId, pos});
}

// A lamp of a color of the light palette, as bright and far-reaching as one just placed.
function lamp(objectId: string, pos: Vec3, colorIndex: number): AddObjectSignal
{
    const plain = object("Lamp", objectId, pos);
    const {util} = LampObjectTypeConfig;
    return object("Lamp", objectId, pos,
        {[M.LightProperties]: util.encodeLightProperties(colorIndex, util.getIntensity(plain), util.getRange(plain))});
}

function canvas(objectId: string, pos: Vec3, picture: string): AddObjectSignal
{
    return object("Canvas", objectId, pos, {[M.ImagePath]: picture});
}

// An NPC an admin stood there (its position is its feet's), played as that character.
function npc(objectId: string, feet: Vec3, name: string, personality: NpcPersonality = "guide"): AddObjectSignal
{
    return object("Npc", objectId, feet,
        {[M.BehaviorPrefs]: BehaviorPrefsUtil.encode({...BehaviorPrefsUtil.decode(""), personality}), [M.Label]: name});
}

// Someone's pet (a user of its own's, unless the owner is given), or one a room keeps.
function pet(objectId: string, feet: Vec3, name: string, action: PetAction = PetActionEnumMap.Idle,
    owner?: {id: string, name: string}, objectType: "Pet" | "ServerPet" = "Pet"): AddObjectSignal
{
    return object(objectType, objectId, PetBodyUtil.getStandingPos(feet), {
        [M.PetIdentity]: PetIdentityUtil.encode({...PetIdentityUtil.decode(""), name}),
        [M.PetState]: PetShownStateUtil.encode({...PetShownStateUtil.decode(""), action}),
    }, owner?.name, owner?.id);
}

// Someone's player (its position is its middle), a person's unless marked otherwise.
function player(objectId: string, feet: Vec3, name: string, metadata: {[key: number]: string} = {}): AddObjectSignal
{
    return object("Player", objectId, {x: feet.x, y: feet.y + 0.5 * PLAYER_HEIGHT, z: feet.z}, metadata, name);
}

// A room of those voxels and objects, with a restricted zone (over one block of it, off in a corner) for each home named.
function roomOf(voxels: Voxel[], objects: AddObjectSignal[], homes: string[] = []): Room
{
    const voxelGrid = VoxelGrid.createBaseGrid();
    voxelGrid.voxels = voxels;
    const room = new Room("room", "", RoomTypeEnumMap.Hub, "", "", "", "", "", voxelGrid, new ObjectGroup([...objects]));
    homes.forEach((name, i) => addHomeZone(room, name, {rowMin: 1, rowMax: 1, colMin: 1 + i, colMax: 1 + i}));
    return room;
}

// What is around one standing there, among these objects, in a room with these homes.
function observe(voxels: Voxel[], objects: AddObjectSignal[], from: Vec3 = FROM, {homes, ...options}: {
    selfObjectId?: string, speakerObjectId?: string, helperPlaces?: {[objectId: string]: Vec3}, range?: number,
    climbs?: boolean, walker?: VoxelWalker, stays?: boolean, homes?: string[]} = {}): ChatSceneEntry[]
{
    return ChatSceneUtil.observe(roomOf(voxels, objects, homes), from,
        {selfObjectId: "", speakerObjectId: "", helperPlaces: {}, range: RANGE, climbs: true, ...options});
}

function idsOf(entries: ChatSceneEntry[]): string[]
{
    return entries.map(entry => entry.objectId);
}

function thingsOf(entries: ChatSceneEntry[]): ChatSceneEntry[]
{
    return entries.filter(entry => !entry.moves && entry.subject.objectType != "Place");
}

function moversOf(entries: ChatSceneEntry[]): ChatSceneEntry[]
{
    return entries.filter(entry => entry.moves);
}

function placesOf(entries: ChatSceneEntry[]): ChatSceneEntry[]
{
    return entries.filter(entry => entry.subject.objectType == "Place");
}

function placeOf(entries: ChatSceneEntry[], kind: ChatPlaceKind): ChatSceneEntry | undefined
{
    return entries.find(entry => entry.subject.objectType == "Place" && entry.subject.place == kind);
}

function spanOf(a: Vec3, b: Vec3): number
{
    return Math.hypot(a.x - b.x, a.z - b.z);
}

describe("what a helper or a pet is told is around it", () => {
    // Hung this high over a floor, a thing is on that floor.
    const HUNG_AT = 0.5 * CHAT_SCENE_HUNG_HEIGHT;

    it("lists the things placed in the room, then whoever is in it, then places, each kind the nearest first", () => {
        const objects = [
            sign("sign", east(4), "Welcome"),
            player("bolt", east(7), "Bolt", {[M.AgentMark]: "1"}),
            object("Fan", "fan", east(5)),
            npc("mira", east(4.5), "Mira"),
            lamp("lamp", east(2), 0),
            player("sam", east(6), "Sam"),
            canvas("canvas", east(3, HUNG_AT), PAINTING),
            pet("husky", east(2.5), "Husky"),
        ];
        const entries = observe(openGrid(), objects);
        const listed = ["lamp", "canvas", "sign", "fan", "husky", "mira", "sam", "bolt"];
        expect(idsOf(entries).slice(0, listed.length)).toEqual(listed);
        expect(entries.slice(listed.length).every(entry => entry.subject.objectType == "Place" && entry.objectId == ""))
            .toBe(true);

        expect(entries.map(entry => entry.subject).slice(0, listed.length)).toEqual([
            {objectType: "Lamp", color: 0, distance: 2, floors: 0},
            {objectType: "Canvas", picture: PAINTING, distance: 3, floors: 0},
            {objectType: "Label", text: "Welcome", distance: 4, floors: 0},
            {objectType: "Fan", distance: 5, floors: 0},
            {objectType: "Pet", name: "Husky", tie: "othersPet", ownerName: "Admin", distance: 2.5, floors: 0},
            {objectType: "Npc", name: "Mira", distance: 4.5, floors: 0},
            {objectType: "Player", name: "Sam", distance: 6, floors: 0},
            {objectType: "Agent", name: "Bolt", distance: 7, floors: 0},
        ]);
        expect(entries.slice(0, listed.length).map(entry => entry.moves))
            .toEqual([false, false, false, false, true, true, true, true]);
        // A thing is where it was put, and a body where its feet are.
        expect(entries[1].at).toEqual(east(3, HUNG_AT));
        expect(entries[4].at).toEqual(east(2.5));
        expect(entries[5].at).toEqual(east(4.5));
        expect(entries[6].at).toEqual(east(6));
    });

    it("finds a helper where it stands now, not where its NPC was put", () => {
        const [mira] = observe(openGrid(), [npc("mira", east(RANGE + 2), "Mira")], FROM, {helperPlaces: {mira: east(3)}});
        expect(mira.objectId).toBe("mira");
        expect(mira.at).toEqual(east(3));
        expect(mira.subject.distance).toBe(3);
    });

    it("leaves out itself, whoever it answers, and what nobody could go to", () => {
        const objects = [
            npc("self", FROM, "Mira"),
            player("speaker", east(1), "Sam"),
            pet("dead", east(2), "Rusty", PetActionEnumMap.Dead),
            player("ghost", east(3), "Admin", {[M.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}),
            npc("unplayed", east(4), "Statue", "idle"),
            canvas("bare", east(5, HUNG_AT), ""),
            object("Prop", "empty", east(5.5)),
            object("DollarBill", "bill", east(6)),
            pet("alive", east(6.5), "Husky"),
            player("seen", east(7), "Bo"),
        ];
        const entries = observe(openGrid(), objects, FROM, {selfObjectId: "self", speakerObjectId: "speaker"});
        expect(idsOf(entries).filter(objectId => objectId.length > 0)).toEqual(["alive", "seen"]);
    });

    it("of those alike in every way but where they are, tells only the nearest", () => {
        const objects = [
            lamp("twin", east(5), 1), lamp("near", east(2), 1), lamp("other", east(6), 2),
            sign("farExit", east(7), "Exit"), sign("exit", east(3), "Exit"),
            pet("rex2", east(4), "Rex"), pet("rex", east(2.5), "Rex"), pet("max", east(8), "Max"),
        ];
        const entries = observe(openGrid(), objects);
        expect(idsOf(thingsOf(entries))).toEqual(["near", "exit", "other"]);
        expect(idsOf(moversOf(entries))).toEqual(["rex", "max"]);
    });

    it("tells no more things, doors or those who move within its reach than it has room for: the nearest; and of the "
        + "others who move, as many more as it has room for, out of its reach", () => {
        const signs = Array.from({length: Math.floor(CHAT_SCENE_MAX_THINGS) + 2},
            (_, i) => sign(`sign-${i}`, east(1 + 0.25 * i), `Sign ${i}`));
        const doors = Array.from({length: Math.floor(CHAT_SCENE_MAX_DOORS) + 2},
            (_, i) => door(`door-${i}`, east(1.05 + 0.25 * i), `Door ${i}`, {roomID: HUB_ROOM_ID_KEYWORD}));
        const people = Array.from({length: Math.floor(CHAT_SCENE_MAX_MOVERS) + 2},
            (_, i) => player(`player-${i}`, east(1.1 + 0.25 * i), `Person ${i}`));
        const entries = observe(openGrid(), [...signs, ...doors, ...people].reverse());
        expect(idsOf(thingsOf(entries).filter(entry => entry.subject.objectType != "Door")))
            .toEqual(signs.slice(0, CHAT_SCENE_MAX_THINGS).map(obj => obj.objectId));
        expect(idsOf(entries.filter(entry => entry.subject.objectType == "Door")))
            .toEqual(doors.slice(0, CHAT_SCENE_MAX_DOORS).map(obj => obj.objectId));
        const movers = moversOf(entries);
        expect(idsOf(movers.filter(entry => !entry.subject.outOfReach)))
            .toEqual(people.slice(0, CHAT_SCENE_MAX_MOVERS).map(obj => obj.objectId));
        expect(idsOf(movers.filter(entry => entry.subject.outOfReach))).toEqual(people
            .slice(CHAT_SCENE_MAX_MOVERS, CHAT_SCENE_MAX_MOVERS + CHAT_SCENE_MAX_MOVERS_ELSEWHERE).map(obj => obj.objectId));
    });

    it("tells no thing farther off than it may go, and whoever is, only as out of its reach", () => {
        const objects = [sign("within", east(RANGE - 1), "In"), sign("beyond", east(RANGE + 1), "Out"),
            player("close", east(RANGE - 2), "Sam"), player("far", east(RANGE + 2), "Bo")];
        const told = observe(openGrid(), objects).filter(entry => entry.objectId.length > 0);
        expect(idsOf(told)).toEqual(["within", "close", "far"]);
        expect(told.map(entry => entry.subject.outOfReach ?? false)).toEqual([false, false, true]);
    });

    it("tells each door with where it leads, those within its reach after the things and those beyond it last, marked "
        + "so", () => {
        const objects = [
            sign("sign", east(2), "Welcome"),
            door("toHubs", east(3), "Hubs", {roomID: HUB_ROOM_ID_KEYWORD}),
            door("toPage", east(4), "Site", {url: "https://thingspool.net/"}),
            door("nowhere", east(5), "Back", {roomID: "room"}),
            player("sam", east(6), "Sam"),
            door("toRoom", east(RANGE + 2), "Far", {roomID: "someRoomAAAAAAAAAAAA"}),
        ];
        const entries = observe(openGrid(), objects);
        expect(idsOf(entries).filter(objectId => objectId.length > 0))
            .toEqual(["sign", "toHubs", "toPage", "nowhere", "sam", "toRoom"]);
        expect(entries.at(-1)!.subject).toMatchObject({objectType: "Door", text: "Far",
            leadsTo: "someRoomAAAAAAAAAAAA", outOfReach: true});
        const leadsTo = Object.fromEntries(entries.filter(entry => entry.subject.objectType == "Door")
            .map(entry => [entry.objectId, entry.subject.leadsTo]));
        expect(leadsTo).toEqual({toHubs: HUB_ROOM_ID_KEYWORD, toPage: CHAT_DOOR_TO_WEB_PAGE, nowhere: "",
            toRoom: "someRoomAAAAAAAAAAAA"});
        expect(entries.filter(entry => entry.subject.outOfReach).map(entry => entry.objectId)).toEqual(["toRoom"]);
    });

    it("tells whose each pet is: the room's, theirs, its own human's, or someone else's by their name; and its own human "
        + "as such, with no name", () => {
        const objects = [
            player("sam", east(1), "Sam"),
            player("ann", east(2), "Ann"),
            pet("self", FROM, "Rex", PetActionEnumMap.Idle, {id: "user-of-ann", name: "Ann"}),
            pet("samsPet", east(3), "Husky", PetActionEnumMap.Idle, {id: "user-of-sam", name: "Sam"}),
            pet("annsPet", east(4), "Max", PetActionEnumMap.Idle, {id: "user-of-ann", name: "Ann"}),
            pet("bosPet", east(5), "Bolt", PetActionEnumMap.Idle, {id: "user-of-bo", name: "Bo"}),
            pet("roomsPet", east(6), "Dot", PetActionEnumMap.Idle, {id: "user-of-admin", name: "Admin"}, "ServerPet"),
        ];
        const entries = observe(openGrid(), objects, FROM, {selfObjectId: "self", speakerObjectId: "sam"});
        const subjectOf = (objectId: string) => entries.find(entry => entry.objectId == objectId)!.subject;
        expect(subjectOf("ann")).toMatchObject({objectType: "Player", name: "", tie: "yourHuman"});
        expect(subjectOf("samsPet")).toMatchObject({name: "Husky", tie: "theirPet"});
        expect(subjectOf("annsPet")).toMatchObject({name: "Max", tie: "yourHumansPet"});
        expect(subjectOf("bosPet")).toMatchObject({name: "Bolt", tie: "othersPet", ownerName: "Bo"});
        expect(subjectOf("roomsPet")).toMatchObject({name: "Dot", tie: "roomsPet"});
        for (const objectId of ["samsPet", "annsPet", "roomsPet"])
            expect(subjectOf(objectId).ownerName).toBeUndefined();
        // A helper has no human, nor does a pet answer for anyone else's.
        const toHelper = observe(openGrid(), [npc("mira", FROM, "Mira"), ...objects.slice(0, 2), ...objects.slice(3)],
            FROM, {selfObjectId: "mira", speakerObjectId: "sam"});
        expect(toHelper.find(entry => entry.objectId == "ann")!.subject).toMatchObject({name: "Ann"});
        expect(toHelper.find(entry => entry.objectId == "ann")!.subject.tie).toBeUndefined();
        expect(toHelper.find(entry => entry.objectId == "annsPet")!.subject).toMatchObject({tie: "othersPet",
            ownerName: "Ann"});
    });

    it("tells each home by the kiosk it is rented at, after the things and before the doors: one for rent, theirs, its "
        + "own human's, or someone else's by their name, those last; and none for a kiosk whose home the room lacks", () => {
        const objects = [
            player("sam", east(1), "Sam"),
            player("ann", east(1.5), "Ann"),
            pet("self", FROM, "Rex", PetActionEnumMap.Idle, {id: "user-of-ann", name: "Ann"}),
            door("exit", east(2), "Exit", {roomID: HUB_ROOM_ID_KEYWORD}),
            kiosk("unnamed", east(2.5, HUNG_AT), ""),
            kiosk("zoneless", east(2.75, HUNG_AT), "Home 9"),
            kiosk("bos", east(3, HUNG_AT), "Home 1", "Bo"),
            kiosk("forRent", east(4, HUNG_AT), "Home 2"),
            kiosk("sams", east(5, HUNG_AT), "Home 3", "Sam"),
            kiosk("anns", east(6, HUNG_AT), "Home 4", "Ann"),
            sign("sign", east(7), "Welcome"),
        ];
        const homes = ["Home 1", "Home 2", "Home 3", "Home 4"];
        const entries = observe(openGrid(), objects, FROM, {selfObjectId: "self", speakerObjectId: "sam", homes});
        expect(idsOf(entries).filter(objectId => objectId.length > 0))
            .toEqual(["sign", "forRent", "sams", "anns", "bos", "exit", "ann"]);
        const subjectOf = (among: ChatSceneEntry[], objectId: string) =>
            among.find(entry => entry.objectId == objectId)!.subject;
        expect(subjectOf(entries, "forRent")).toEqual({objectType: "ZoneRent", distance: 4, floors: 0});
        expect(subjectOf(entries, "sams")).toEqual({objectType: "ZoneRent", tie: "theirHome", distance: 5, floors: 0});
        expect(subjectOf(entries, "anns")).toEqual({objectType: "ZoneRent", tie: "yourHumansHome", distance: 6, floors: 0});
        expect(subjectOf(entries, "bos"))
            .toEqual({objectType: "ZoneRent", tie: "othersHome", ownerName: "Bo", distance: 3, floors: 0});
        expect(entries.find(entry => entry.objectId == "forRent")).toMatchObject({at: east(4, HUNG_AT), moves: false});

        // A helper has no human, and with nobody to answer, each rented home is someone else's.
        const toHelper = observe(openGrid(), objects.filter(obj => obj.objectId != "self"), FROM,
            {speakerObjectId: "sam", homes});
        expect(subjectOf(toHelper, "sams")).toMatchObject({tie: "theirHome"});
        expect(subjectOf(toHelper, "anns")).toMatchObject({tie: "othersHome", ownerName: "Ann"});
        const toNobody = observe(openGrid(), objects, FROM, {homes});
        expect(subjectOf(toNobody, "sams")).toMatchObject({tie: "othersHome", ownerName: "Sam"});
        expect(subjectOf(toNobody, "forRent").tie).toBeUndefined();
    });

    it("tells a home beyond its reach too, after all within it, marked so, which no answer may send it to", () => {
        const objects = [kiosk("near", east(3, HUNG_AT), "Home 1"), kiosk("far", east(RANGE + 2, HUNG_AT), "Home 2", "Bo"),
            player("sam", east(4), "Sam")];
        const entries = observe(openGrid(), objects, FROM, {homes: ["Home 1", "Home 2"]});
        expect(idsOf(entries).filter(objectId => objectId.length > 0)).toEqual(["near", "sam", "far"]);
        expect(entries.at(-1)!.subject).toMatchObject({objectType: "ZoneRent", tie: "othersHome", ownerName: "Bo",
            outOfReach: true});
        expect(entries.find(entry => entry.objectId == "near")!.subject.outOfReach).toBeUndefined();
        for (const kind of [K.Go, K.Lead, K.Join])
        {
            expect(ChatSceneUtil.toTask(kind, 1, "", entries)).toMatchObject({targetId: "near"});
            expect(ChatSceneUtil.toTask(kind, entries.length, "", entries)).toBeUndefined();
        }
    });

    it.skipIf(CHAT_SCENE_MAX_HOMES < 2)("tells no more homes than it has room for, the nearest, but one for rent "
        + "before any that someone else rents", () => {
        const count = Math.floor(CHAT_SCENE_MAX_HOMES) + 2;
        const names = Array.from({length: count + 1}, (_, i) => `Home ${i}`);
        const rented = Array.from({length: count},
            (_, i) => kiosk(`rented-${i}`, east(1 + 0.25 * i, HUNG_AT), names[i], `Renter ${i}`));
        const forRent = kiosk("forRent", east(1 + 0.25 * count, HUNG_AT), names[count]);
        const entries = observe(openGrid(), [...rented, forRent].reverse(), FROM, {homes: names});
        expect(idsOf(entries.filter(entry => entry.subject.objectType == "ZoneRent")))
            .toEqual(["forRent", ...rented.slice(0, CHAT_SCENE_MAX_HOMES - 1).map(obj => obj.objectId)]);
    });

    it("tells one that keeps to its post all that is in its room as out of its reach, and no place", () => {
        const objects = [sign("sign", east(2), "Welcome"), door("toHubs", east(3), "Hubs", {roomID: HUB_ROOM_ID_KEYWORD}),
            player("sam", east(4), "Sam")];
        const kept = observe(openGrid(), objects, FROM, {stays: true});
        expect(idsOf(kept)).toEqual(["sign", "toHubs", "sam"]);
        expect(kept.every(entry => entry.subject.outOfReach)).toBe(true);
        expect(placesOf(kept)).toEqual([]);
    });

    // A platform five units high in an open room (x from 20 to 30, z from 10 to 22), with stairs of one-block steps up to
    // its west side along z = 16, from x = 11.
    const STOREY_LAYERS = 10;
    const STOREY_Y = STOREY_LAYERS * COLLISION_LAYER_HEIGHT;
    const STOREY_RANGE = 20;
    const BELOW: Vec3 = {x: 8, y: 0, z: 16};
    const ABOVE: Vec3 = {x: 25, y: STOREY_Y, z: 16};
    function storeyGrid(): Voxel[]
    {
        const voxels = openGrid();
        fill(voxels, [20, 43], [40, 59], [0, STOREY_LAYERS - 1]);
        for (let step = 1; step < STOREY_LAYERS; ++step)
        {
            const westCol = 40 - 2 * (STOREY_LAYERS - step);
            fill(voxels, [30, 33], [westCol, westCol + 1], [0, step - 1]);
        }
        return voxels;
    }

    it.skipIf(STOREY_Y <= CHAT_SCENE_HUNG_HEIGHT)("tells which floor each is on; and to one that keeps to its own, no "
        + "thing on another, and whoever is there only as out of its reach", () => {
        const objects = [
            canvas("low", {x: 9, y: HUNG_AT, z: 16}, PAINTING),
            canvas("high", {x: 22, y: STOREY_Y + HUNG_AT, z: 16}, PAINTING),
            player("below", {x: 10, y: 0, z: 16}, "Sam"),
            player("above", {x: 24, y: STOREY_Y, z: 16}, "Bo"),
        ];
        const floorsOf = (entries: ChatSceneEntry[]) => Object.fromEntries(entries
            .filter(entry => entry.objectId.length > 0).map(entry => [entry.objectId, entry.subject.floors]));

        expect(floorsOf(observe(storeyGrid(), objects, BELOW, {range: STOREY_RANGE})))
            .toEqual({low: 0, high: 1, below: 0, above: 1});
        expect(floorsOf(observe(storeyGrid(), objects, ABOVE, {range: STOREY_RANGE})))
            .toEqual({low: -1, high: 0, below: -1, above: 0});
        const kept = observe(storeyGrid(), objects, BELOW, {range: STOREY_RANGE, climbs: false});
        expect(floorsOf(kept)).toEqual({low: 0, below: 0, above: 1});
        expect(kept.find(entry => entry.objectId == "above")!.subject.outOfReach).toBe(true);
    });

    describe("the places with nothing of their own", () => {
        // Near enough the middle of the room that no wall is within reach of anywhere it can walk to, nor the far end.
        const NEAR_RANGE = CHAT_SCENE_MIN_PLACE_DISTANCE + 2 * VOXEL_CELL_SIZE;
        const ONLY_OPEN_ABOUT = NEAR_RANGE < CHAT_SCENE_FAR_DISTANCE && NEAR_RANGE + CHAT_SCENE_WALL_REACH < FROM.x;

        it.skipIf(!ONLY_OPEN_ABOUT)("tells an open spot, the nearest that is a walk away", () => {
            const places = placesOf(observe(openGrid(), [], FROM, {range: NEAR_RANGE}));
            expect(places.map(place => place.subject.place)).toEqual(["open"]);
            const [open] = places;
            expect(open).toMatchObject({objectId: "", moves: false});
            expect(open.subject.floors).toBe(0);
            expect(open.subject.distance).toBeCloseTo(spanOf(open.at, FROM));
            expect(open.subject.distance).toBeGreaterThanOrEqual(CHAT_SCENE_MIN_PLACE_DISTANCE);
            expect(open.subject.distance).toBeLessThan(CHAT_SCENE_MIN_PLACE_DISTANCE + VOXEL_CELL_SIZE);
            expect(VoxelPathUtil.isStandable(openGrid(), VoxelPathUtil.toVertex(open.at)!)).toBe(true);
        });

        // Six units in from the room's north-west corner, free to walk far enough for a far end.
        const BY_CORNER: Vec3 = {x: 6, y: 0, z: 6};
        const WIDE_RANGE = 1.2 * CHAT_SCENE_FAR_DISTANCE + 1;
        // Of the eight ways, the two walls of a corner close five.
        const WALLS_IN_A_CORNER = 5;
        const IN_THE_CORNER: Vec3 = {x: VOXEL_CELL_SIZE, y: 0, z: VOXEL_CELL_SIZE};
        const CORNER_IS_TOLD = CHAT_SCENE_CORNER_WALLS <= WALLS_IN_A_CORNER && CHAT_SCENE_NOOK_WALLS > WALLS_IN_A_CORNER
            && CHAT_SCENE_WALL_REACH < BY_CORNER.x && CHAT_SCENE_WALL_REACH >= VOXEL_CELL_SIZE
            && spanOf(IN_THE_CORNER, BY_CORNER) >= CHAT_SCENE_MIN_PLACE_DISTANCE
            && spanOf(IN_THE_CORNER, BY_CORNER) <= WIDE_RANGE && BY_CORNER.x + WIDE_RANGE <= MAX_ROOM_X - VOXEL_CELL_SIZE;

        it.skipIf(!CORNER_IS_TOLD)("tells a corner between walls, an open spot and the far end of where it can walk", () => {
            const places = placesOf(observe(openGrid(), [], BY_CORNER, {range: WIDE_RANGE}));
            expect(places.map(place => place.subject.place).sort()).toEqual(["corner", "far", "open"]);
            for (const place of places)
            {
                expect(place.subject.distance).toBeCloseTo(spanOf(place.at, BY_CORNER));
                expect(place.subject.distance).toBeGreaterThanOrEqual(CHAT_SCENE_MIN_PLACE_DISTANCE);
                expect(place.subject.floors).toBe(0);
            }
            const corner = placeOf(places, "corner")!;
            expect(corner.at.x).toBeLessThanOrEqual(CHAT_SCENE_WALL_REACH);
            expect(corner.at.z).toBeLessThanOrEqual(CHAT_SCENE_WALL_REACH);
            const open = placeOf(places, "open")!;
            expect(open.at.x).toBeGreaterThan(CHAT_SCENE_WALL_REACH);
            expect(open.at.z).toBeGreaterThan(CHAT_SCENE_WALL_REACH);
            const far = placeOf(places, "far")!;
            expect(far.subject.distance).toBeGreaterThanOrEqual(CHAT_SCENE_FAR_DISTANCE);
            expect(far.subject.distance).toBeLessThanOrEqual(WIDE_RANGE);
        });

        // A chamber two units wide and six long (x from 10 to 16, z from 5 to 7), walled about to the ceiling, with a
        // doorway in its west wall, toward BY_CORNER. At its east end, the walls close seven of the eight ways.
        const CHAMBER = {west: 10, east: 16, north: 5, south: 7};
        const CHAMBER_END: Vec3 = {x: CHAMBER.east - VOXEL_CELL_SIZE, y: 0, z: 6};
        const WALLS_AT_CHAMBER_END = 7;
        const NOOK_IS_TOLD = CHAT_SCENE_NOOK_WALLS <= WALLS_AT_CHAMBER_END
            && CHAT_SCENE_WALL_REACH >= 0.5 * (CHAMBER.south - CHAMBER.north) + VOXEL_CELL_SIZE
            && spanOf(CHAMBER_END, BY_CORNER) >= CHAT_SCENE_MIN_PLACE_DISTANCE;
        function chamberGrid(): Voxel[]
        {
            const voxels = openGrid();
            fill(voxels, [8, 15], [18, 33], [0, TOP_LAYER]);
            clear(voxels, [10, 13], [20, 31], [0, TOP_LAYER]);
            clear(voxels, [11, 12], [18, 19], [0, TOP_LAYER]);
            return voxels;
        }

        it.skipIf(!NOOK_IS_TOLD)("tells a nook closed in by walls, and then no corner", () => {
            const places = placesOf(observe(chamberGrid(), [], BY_CORNER));
            expect(placeOf(places, "corner")).toBeUndefined();
            const nook = placeOf(places, "nook")!;
            expect(nook.at.x).toBeGreaterThan(CHAMBER.west);
            expect(nook.at.x).toBeLessThan(CHAMBER.east);
            expect(nook.at.z).toBeGreaterThan(CHAMBER.north);
            expect(nook.at.z).toBeLessThan(CHAMBER.south);
            expect(nook.subject.floors).toBe(0);
        });

        it.skipIf(STOREY_Y <= CHAT_SCENE_FLOOR_HEIGHT)("tells a level place on another floor, never one on the stairs "
            + "to it, to one that climbs", () => {
            const up = placeOf(observe(storeyGrid(), [], BELOW, {range: STOREY_RANGE}), "floor")!;
            expect(up.subject.floors).toBe(1);
            expect(up.at.y).toBe(STOREY_Y);

            const down = placeOf(observe(storeyGrid(), [], ABOVE, {range: STOREY_RANGE}), "floor")!;
            expect(down.subject.floors).toBe(-1);
            expect(down.at.y).toBe(0);

            const kept = observe(storeyGrid(), [], BELOW, {range: STOREY_RANGE, climbs: false});
            expect(placeOf(kept, "floor")).toBeUndefined();
            expect(placesOf(kept).every(place => place.subject.floors == 0)).toBe(true);
        });

        // On a platform too small to have a place of its own on it, with a sheer drop all round it.
        it.skipIf(CHAT_SCENE_MIN_PLACE_DISTANCE <= 2 || CHAT_SCENE_MIN_PLACE_DISTANCE + VOXEL_CELL_SIZE > RANGE
            || MAX_NPC_DROP_LAYERS + 1 + PLAYER_WALKER.bodyLayers > NUM_COLLISION_LAYERS)(
            "tells no place it could get to only over an edge higher than an NPC goes down", () => {
            for (const [layers, goesDown] of [[MAX_NPC_DROP_LAYERS, true], [MAX_NPC_DROP_LAYERS + 1, false]] as const)
            {
                const voxels = openGrid();
                fill(voxels, [30, 33], [30, 33], [0, layers - 1]);
                const places = placesOf(observe(voxels, [], {...FROM, y: layers * COLLISION_LAYER_HEIGHT}));
                expect(places.length > 0, `${layers} layers`).toBe(goesDown);
            }
        });

        // A pen of one standing place in the middle of the room, walled to the ceiling but for a gap in its east wall as
        // high as a pet.
        const PEN_FROM: Vec3 = {x: 16.5, y: 0, z: 16.5};
        const PEN_EAST = 18;
        function penGrid(): Voxel[]
        {
            const voxels = openGrid();
            fill(voxels, [30, 35], [30, 35], [0, TOP_LAYER]);
            clear(voxels, [32, 33], [32, 33], [0, TOP_LAYER]);
            clear(voxels, [32, 33], [34, 35], [0, PET_WALKER.bodyLayers - 1]);
            return voxels;
        }

        it("tells no place to one that can walk nowhere", () => {
            expect(observe(penGrid(), [], PEN_FROM)).toEqual([]);
        });

        // An open spot east of the pen: out of reach of its wall and of the room's, and within the walk allowed.
        const OPEN_BEYOND_PEN = PEN_EAST + 2 * CHAT_SCENE_WALL_REACH < MAX_ROOM_X && Math.max(
            PEN_EAST - PEN_FROM.x + CHAT_SCENE_WALL_REACH, CHAT_SCENE_MIN_PLACE_DISTANCE + VOXEL_CELL_SIZE) <= RANGE;

        it.skipIf(PET_WALKER.bodyLayers >= PLAYER_WALKER.bodyLayers || !OPEN_BEYOND_PEN)(
            "tells a pet the places a pet can walk to", () => {
            const open = placeOf(observe(penGrid(), [], PEN_FROM, {walker: PET_WALKER}), "open")!;
            expect(spanOf(open.at, PEN_FROM)).toBeGreaterThan(PEN_EAST - PEN_FROM.x);
            expect(VoxelPathUtil.isStandable(penGrid(), VoxelPathUtil.toVertex(open.at)!, PET_WALKER)).toBe(true);
        });
    });
});

describe("which of the room's two floors someone stands on", () => {
    it("is the second from the top of the slab between them up, and the first on every step below that", () => {
        const slabTop = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;
        const isOnSecondFloorAt = (y: number) => ChatSceneUtil.isOnSecondFloor({...FROM, y});
        for (const y of [0, slabTop - COLLISION_LAYER_HEIGHT])
            expect(isOnSecondFloorAt(y)).toBe(false);
        for (const y of [slabTop, slabTop + COLLISION_LAYER_HEIGHT])
            expect(isOnSecondFloorAt(y)).toBe(true);
    });
});

describe("what an answer about something around it has its speaker do", () => {
    const THING: ChatSceneEntry = {subject: {objectType: "Fan", distance: 2, floors: 0}, objectId: "fan",
        at: {x: 18, y: 0, z: 16}, moves: false};
    const MOVER: ChatSceneEntry = {subject: {objectType: "Pet", name: "Husky", distance: 3, floors: 0}, objectId: "husky",
        at: {x: 19, y: 0, z: 16}, moves: true};
    const PLACE: ChatSceneEntry = {subject: {objectType: "Place", place: "open", distance: 4, floors: 0}, objectId: "",
        at: {x: 20, y: 0, z: 16}, moves: false};
    const SCENE = [THING, MOVER, PLACE];

    it("goes to what stays put, and joins whoever may move, whichever of the two the answer said", () => {
        for (const kind of [K.Go, K.Join])
        {
            expect(ChatSceneUtil.toTask(kind, 1, "Nice fan!", SCENE))
                .toEqual({kind: K.Go, targetId: "fan", at: THING.at, remark: "Nice fan!"});
            expect(ChatSceneUtil.toTask(kind, 2, "Hi!", SCENE))
                .toEqual({kind: K.Join, targetId: "husky", at: MOVER.at, remark: "Hi!"});
            expect(ChatSceneUtil.toTask(kind, 3, "", SCENE)).toEqual({kind: K.Go, targetId: "", at: PLACE.at, remark: ""});
        }
    });

    it("leads to a thing by its object, and to someone by where they stand now", () => {
        expect(ChatSceneUtil.toTask(K.Lead, 1, "Here!", SCENE))
            .toEqual({kind: K.Lead, targetId: "fan", at: THING.at, remark: "Here!"});
        expect(ChatSceneUtil.toTask(K.Lead, 2, "", SCENE)).toEqual({kind: K.Lead, targetId: "", at: MOVER.at, remark: ""});
        expect(ChatSceneUtil.toTask(K.Lead, 3, "", SCENE)).toEqual({kind: K.Lead, targetId: "", at: PLACE.at, remark: ""});
    });

    it("is given a place of its own, not the scene's", () => {
        const task = ChatSceneUtil.toTask(K.Go, 1, "", SCENE)!;
        expect(task.at).not.toBe(THING.at);
    });

    it("takes up nothing about what the scene has no such number for, nor about what is out of its reach", () => {
        for (const kind of [K.Go, K.Lead, K.Join])
            for (const index of [undefined, 0, -1, 1.5, SCENE.length + 1])
                expect(ChatSceneUtil.toTask(kind, index, "Hm.", SCENE)).toBeUndefined();
        const toldOnly = SCENE.map(entry => ({...entry, subject: {...entry.subject, outOfReach: true}}));
        for (const kind of [K.Go, K.Lead, K.Join])
            for (let index = 1; index <= toldOnly.length; ++index)
                expect(ChatSceneUtil.toTask(kind, index, "Hm.", toldOnly)).toBeUndefined();
    });

    it("needs nothing around it to follow, keep away, hop, run about or stop", () => {
        for (const kind of [K.Follow, K.Avoid, K.Hop, K.RunAbout, K.Stop])
        {
            for (const index of [undefined, 1])
            {
                expect(ChatSceneUtil.toTask(kind, index, "Off I go!", (index == undefined) ? [] : SCENE))
                    .toEqual({kind, targetId: "", at: undefined, remark: "Off I go!"});
            }
        }
    });
});

// Hubs an admin has described, the last of them with nothing, known as the server knows them once it has started, for
// as long as a test runs.
const MAIN_HUB_ID = "mainHubAAAAAAAAAAAAA";
const GUEST_HUB_ID = "guestHubAAAAAAAAAAAA";
const APARTMENT_HUB_ID = "apartmentHubAAAAAAAA";
const MAZE_HUB_ID = "mazeHubAAAAAAAAAAAAA";
const OTHER_HUB_ID = "otherHubAAAAAAAAAAAA";
const PLAYERS_ROOM_ID = "someRoomAAAAAAAAAAAA";
const MAZE_DESC = "A maze with a prize at its end";
const HUB_DESCS = {[MAIN_HUB_ID]: ROOM_MARK_WORDS.mainHub, [GUEST_HUB_ID]: ROOM_MARK_WORDS.guestRoom,
    [APARTMENT_HUB_ID]: ROOM_MARK_WORDS.apartmentRoom, [MAZE_HUB_ID]: MAZE_DESC, [OTHER_HUB_ID]: ""};
function withHubs(run: () => void): void
{
    for (const [hubID, roomDesc] of Object.entries(HUB_DESCS))
        HubRoomUtil.describeHub(hubID, roomDesc);
    try
    {
        run();
    }
    finally
    {
        for (const hubID of Object.keys(HUB_DESCS))
            delete HubRoomUtil.roomDescByHubRoomID[hubID];
    }
}

describe("the words a reply is told where it is and what is around it in", () => {
    function subject(told: Partial<ChatSceneSubject> & {objectType: string}): ChatSceneSubject
    {
        return {distance: 0, floors: 0, ...told};
    }

    // Whoever asks, unless a test says otherwise: a member who rents no home.
    const MEMBER: ChatAsker = {isGuest: false, homeRoomID: ""};

    // All a reply is told of the moment, in a room a player made unless another kind is given, by one that may leave it
    // (a user's pet, answering its human) unless it is said to stay, or to go with someone else.
    function tell(around: ChatSceneSubject[], options: {room?: ChatRoomKind, roomDesc?: string, onSecondFloor?: boolean,
        keepsPost?: boolean, staysInRoom?: boolean, goesWithAnother?: boolean, asker?: Partial<ChatAsker>,
        remembered?: string, doing?: ChatTaskKind, forThem?: boolean} = {}): string
    {
        return ChatSceneWordsUtil.compose(options.remembered ?? "", {room: options.room ?? "players",
            roomDesc: options.roomDesc ?? "", onSecondFloor: options.onSecondFloor ?? false, around,
            keepsPost: options.keepsPost ?? false, staysInRoom: options.staysInRoom ?? false,
            goesWithAnother: options.goesWithAnother ?? false, asker: {...MEMBER, ...options.asker}}, options.doing,
            options.forThem ?? false);
    }

    // The lines of a text that name something by number.
    function numberedLines(text: string): string[]
    {
        return text.split("\n").filter(line => /^\d+\. /.test(line));
    }

    function lineOf(told: Partial<ChatSceneSubject> & {objectType: string}): string
    {
        return numberedLines(tell([subject(told)]))[0];
    }

    // What it is told it is doing: the last part of the text.
    function doingOf(kind: ChatTaskKind | undefined, forThem: boolean): string
    {
        return tell([], {doing: kind, forThem}).split("\n\n").pop()!;
    }

    // The words for how far off something is.
    const wordsAt = (distance: number) => CHAT_SCENE_NEARNESS.find(({within}) => distance <= within)?.words
        ?? CHAT_SCENE_FAR;

    it("gives what is remembered first, then where it is, then what is around it, then what it is doing", () => {
        const parts = tell([subject({objectType: "Fan"})], {remembered: "They like tea.", doing: K.Hop, forThem: true})
            .split("\n\n");
        expect(parts).toHaveLength(4);
        expect(parts[0]).toBe("They like tea.");
        expect(parts[1]).toContain(ChatSceneWordsUtil.describeRoom("players"));
        expect(numberedLines(parts[1])).toEqual([]);
        expect(numberedLines(parts[2])).toHaveLength(1);
        expect(parts[3]).toBe(doingOf(K.Hop, true));

        const unremembered = tell([subject({objectType: "Fan"})], {doing: K.Hop, forThem: true});
        expect(unremembered).toBe(parts.slice(1).join("\n\n"));
    });

    it("numbers what is around it from 1, in the order given", () => {
        const around = [subject({objectType: "Fan"}), subject({objectType: "Pet", name: "Husky"}),
            subject({objectType: "Place", place: "open"}), subject({objectType: "Lamp", color: 0})];
        const lines = numberedLines(tell(around));
        expect(lines.map(line => line.slice(0, line.indexOf(".")))).toEqual(["1", "2", "3", "4"]);
        expect(lines[0]).toContain(ChatThingUtil.describe(around[0])!.name);
        expect(lines[1]).toContain("Husky");
        expect(lines[3]).toContain(ChatThingUtil.describe(around[3])!.name);
    });

    it.skipIf(NAMED_PAINTING == undefined)("names a painting by the name it is told by", () => {
        const painting = ChatThingUtil.describe({objectType: "Canvas", picture: PAINTING})!;
        expect(lineOf({objectType: "Canvas", picture: PAINTING})).toContain(painting.name);
    });

    it("names a thing by the name it is told by, and one that has none by what it is", () => {
        expect(lineOf({objectType: "Label", text: "Welcome"}))
            .toContain(ChatThingUtil.describe({objectType: "Label", text: "Welcome"})!.name);

        const unknown = "1/no-such-picture";
        expect(ChatThingUtil.describe({objectType: "Canvas", picture: unknown})).toBeUndefined();
        for (const objectType of ["Canvas", "Prop"])
        {
            const line = lineOf({objectType, picture: unknown});
            expect(line).toMatch(/^1\. \S/);
            expect(line).not.toContain(unknown);
            expect(line).not.toContain("undefined");
        }
        expect(lineOf({objectType: "Canvas", picture: unknown})).not.toBe(lineOf({objectType: "Prop", picture: unknown}));
    });

    it("names whoever may move by name and by what they are", () => {
        const kinds = ["Pet", "Npc", "Player", "Agent"];
        const named = kinds.map(objectType => lineOf({objectType, name: "Robin"}));
        expect(named.every(line => line.includes("Robin"))).toBe(true);
        expect(new Set(named).size).toBe(kinds.length);

        const nameless = kinds.map(objectType => lineOf({objectType, name: ""}));
        expect(new Set(nameless).size).toBe(kinds.length);
        for (const line of nameless)
            expect(line).toMatch(/^1\. \p{L}/u);
    });

    it("tells each kind of place apart", () => {
        const lines = CHAT_PLACE_KINDS.map(place => lineOf({objectType: "Place", place, floors: (place == "floor") ? 1 : 0}));
        expect(new Set(lines).size).toBe(CHAT_PLACE_KINDS.length);
    });

    it("says how far off each is, by the nearest band of nearness it is within", () => {
        const bounds = CHAT_SCENE_NEARNESS.map(({within}) => within);
        for (const distance of [0, ...bounds, ...bounds.map(within => 0.5 * within)])
            expect(lineOf({objectType: "Fan", distance}).endsWith(`: ${wordsAt(distance)}`)).toBe(true);
        expect(lineOf({objectType: "Fan", distance: Math.max(...bounds) + 1}).endsWith(`: ${CHAT_SCENE_FAR}`)).toBe(true);
        expect(lineOf({objectType: "Fan", distance: 0}).endsWith(`: ${CHAT_SCENE_NEARNESS[0].words}`)).toBe(true);
    });

    it("says which floor each is on that is not on its own", () => {
        const count = (text: string, word: string) => text.split(word).length - 1;
        const level = lineOf({objectType: "Fan", floors: 0});
        expect(count(level, "above") + count(level, "below")).toBe(0);
        expect(count(lineOf({objectType: "Fan", floors: 1}), "above")).toBe(1);
        expect(count(lineOf({objectType: "Fan", floors: -1}), "below")).toBe(1);
        // Another floor is told as the one above or below, once.
        expect(count(lineOf({objectType: "Place", place: "floor", floors: 1}), "above")).toBe(1);
        expect(count(lineOf({objectType: "Place", place: "floor", floors: -1}), "below")).toBe(1);
    });

    it("says so where nothing around it could be named, and tells one that keeps to its post that instead", () => {
        const nothing = tell([]).split("\n\n");
        expect(nothing).toHaveLength(3);
        expect(numberedLines(nothing[1])).toEqual([]);

        const atPost = tell([], {keepsPost: true}).split("\n\n");
        expect(atPost).toEqual([nothing[0], KEEPS_POST_NOTE, nothing[2]]);
        expect(nothing[1]).not.toBe(KEEPS_POST_NOTE);
    });

    it("numbers only what is within its reach, and tells the rest after it with no number; and to one that keeps to its "
        + "post, all of it so", () => {
        const around = [subject({objectType: "Fan"}), subject({objectType: "Pet", name: "Rex"}),
            subject({objectType: "Door", text: "Exit", outOfReach: true}),
            subject({objectType: "Player", name: "Bo", outOfReach: true})];
        const told = tell(around).split("\n\n")[1];
        expect(numberedLines(told).map(line => line.slice(0, line.indexOf(".")))).toEqual(["1", "2"]);
        const unnumbered = told.split("\n").filter(line => line.startsWith("- "));
        expect(unnumbered).toHaveLength(2);
        expect(unnumbered[0]).toContain("Exit");
        expect(unnumbered[1]).toContain("Bo");

        const kept = tell(around, {keepsPost: true}).split("\n\n")[1];
        expect(kept.startsWith(KEEPS_POST_NOTE)).toBe(true);
        expect(numberedLines(kept)).toEqual([]);
        expect(kept.split("\n").filter(line => line.startsWith("- "))).toHaveLength(around.length);
    });

    it("tells whose each pet is, someone else's by their name, and its own owner as such", () => {
        const ties = (["roomsPet", "theirPet", "yourHumansPet"] as const)
            .map(tie => lineOf({objectType: "Pet", name: "Rex", tie}));
        const others = lineOf({objectType: "Pet", name: "Rex", tie: "othersPet", ownerName: "Bo"});
        const untied = lineOf({objectType: "Pet", name: "Rex"});
        expect(new Set([...ties, others, untied]).size).toBe(ties.length + 2);
        expect(others).toContain("Bo");
        const owner = lineOf({objectType: "Player", name: "", tie: "yourHuman"});
        expect(owner).toContain("your owner");
        expect(owner).not.toBe(lineOf({objectType: "Player", name: ""}));
    });

    it("tells whose each home is, someone else's by their name, and one nobody rents as for rent", () => {
        const forRent = lineOf({objectType: "ZoneRent"});
        const ties = (["theirHome", "yourHumansHome"] as const).map(tie => lineOf({objectType: "ZoneRent", tie}));
        const others = lineOf({objectType: "ZoneRent", tie: "othersHome", ownerName: "Bo"});
        expect(new Set([forRent, ...ties, others]).size).toBe(ties.length + 2);
        expect(forRent).toContain("for rent");
        expect(others).toContain("Bo");
        for (const line of [forRent, ...ties, others])
        {
            expect(line).toContain("home");
            expect(line).not.toContain("{owner}");
        }
    });

    it("says where each door leads: to a hub, what its description marks it as, and what else it says", () => withHubs(() => {
        for (const room of CHAT_ROOM_KINDS)
        {
            const leadingTo = (leadsTo: string) =>
                numberedLines(tell([subject({objectType: "Door", text: "Go", leadsTo})], {room}))[0];
            const lines = [leadingTo(CHAT_DOOR_TO_WEB_PAGE), leadingTo(""), leadingTo(HUB_ROOM_ID_KEYWORD),
                leadingTo(MAIN_HUB_ID), leadingTo(GUEST_HUB_ID), leadingTo(APARTMENT_HUB_ID), leadingTo(MAZE_HUB_ID),
                leadingTo(OTHER_HUB_ID), leadingTo(TUTORIAL_SINGLE_PLAYER_MODE), leadingTo(PLAYERS_ROOM_ID)];
            expect(new Set(lines).size).toBe(lines.length);
            expect(leadingTo(MAIN_HUB_ID)).toContain("to the Main Hub");
            expect(leadingTo(MAZE_HUB_ID)).toContain(MAZE_DESC);
            // From any room, the Main Hub too: a hub is a guest room or an apartment room only where an admin says so.
            expect(lines.filter(line => line.includes("guest room"))).toEqual([leadingTo(GUEST_HUB_ID)]);
            expect(lines.filter(line => line.includes("apartment room"))).toEqual([leadingTo(APARTMENT_HUB_ID)]);
        }
    }));

    it("marks each door around that leads somewhere, just after where it leads, as one it never goes through to one that "
        + "never leaves its room, and as one it goes through only with its owner to a user's pet that someone else asks, "
        + "and tells that pet nothing else otherwise", () => withHubs(() => {
        const leadsTos = [MAIN_HUB_ID, GUEST_HUB_ID, PLAYERS_ROOM_ID, TUTORIAL_SINGLE_PLAYER_MODE, HUB_ROOM_ID_KEYWORD,
            CHAT_DOOR_TO_WEB_PAGE, ""];
        const doorNames = leadsTos.map((_, i) => `Exit ${i + 1}`);
        const around = [...leadsTos.map((leadsTo, i) => subject({objectType: "Door", text: doorNames[i], leadsTo})),
            subject({objectType: "Player", name: "Bob"}), subject({objectType: "Pet", name: "Rex"})];
        const leadingSomewhere = doorNames.filter((_, i) => leadsTos[i].length > 0).map(name => `'${name}' door`);
        // What is around it, after where it is.
        const aroundTold = (options: Parameters<typeof tell>[1]) => tell(around, options).split("\n\n")[1].split("\n");
        for (const room of CHAT_ROOM_KINDS)
        {
            for (const keepsPost of [false, true])
            {
                const plain = aroundTold({room, keepsPost});
                expect(tell(around, {room, keepsPost, goesWithAnother: true}).split("\n\n")[0])
                    .toBe(tell(around, {room, keepsPost}).split("\n\n")[0]);
                for (const [options, mark] of [[{staysInRoom: true}, NEVER_THROUGH_DOOR],
                    [{goesWithAnother: true}, THROUGH_DOOR_WITH_OWNER]] as const)
                {
                    const marked = aroundTold({room, keepsPost, ...options});
                    expect(marked.length).toBe(plain.length);
                    for (const [i, line] of plain.entries())
                    {
                        if (!leadingSomewhere.some(door => line.includes(door)))
                        {
                            expect(marked[i]).toBe(line);
                            continue;
                        }
                        const at = marked[i].lastIndexOf(`, ${mark}: `);
                        expect(at).toBeGreaterThan(0);
                        expect(marked[i].slice(0, at) + marked[i].slice(at + `, ${mark}`.length)).toBe(line);
                    }
                }
            }
        }
    }));

    describe("where it is", () => {
        const WHERE_TO_BUILD = "- Asked where they can build, or whether they can build here:";
        const OWN_HOME = "- Asked how to have a room, a house or a home of their own:";
        const WAY_HOME = "- Asked where their home is, or to take them home:";
        const WAY_TO_MAIN_HUB = "- Asked where the Main Hub is:";
        type Options = Parameters<typeof tell>[1];
        const lineAfter = (text: string, heading: string) => text.split("\n").find(line => line.startsWith(heading))
            ?.slice(heading.length).trim() ?? "";
        const buildingPlace = (room: ChatRoomKind, options: Options = {}, around: ChatSceneSubject[] = []) =>
            lineAfter(tell(around, {room, ...options}), WHERE_TO_BUILD);
        const ownHome = (room: ChatRoomKind, options: Options = {}, around: ChatSceneSubject[] = []) =>
            lineAfter(tell(around, {room, ...options}), OWN_HOME);
        const wayHome = (around: ChatSceneSubject[], options: Options = {}) => lineAfter(tell(around, options), WAY_HOME);
        const wayToMainHub = (around: ChatSceneSubject[], options: Options = {}) =>
            lineAfter(tell(around, options), WAY_TO_MAIN_HUB);
        const mainHubDoor = (told: Partial<ChatSceneSubject> = {}) =>
            subject({objectType: "Door", text: "Main Hub", ...told});
        const HOME_FOR_RENT = subject({objectType: "ZoneRent", distance: 4});
        const SOMEONES_HOME = subject({objectType: "ZoneRent", tie: "othersHome", ownerName: "Bo", distance: 3});
        const RENTER = {asker: {homeRoomID: APARTMENT_HUB_ID}};
        const GUEST = {asker: {isGuest: true}};

        it("tells the kind of room it is in", () => {
            for (const room of CHAT_ROOM_KINDS)
                expect(tell([], {room}).split("\n\n")[0]).toContain(ChatSceneWordsUtil.describeRoom(room));
            expect(new Set(CHAT_ROOM_KINDS.map(ChatSceneWordsUtil.describeRoom)).size).toBe(CHAT_ROOM_KINDS.length);
        });

        it("tells what an admin says of the room, but for a description that only marks it as its kind", () => {
            const whereTold = (room: ChatRoomKind, roomDesc: string) => tell([], {room, roomDesc}).split("\n\n")[0];
            for (const room of CHAT_ROOM_KINDS)
            {
                expect(whereTold(room, MAZE_DESC)).toContain(`"${MAZE_DESC}"`);
                for (const words of Object.values(ROOM_MARK_WORDS))
                    expect(whereTold(room, ` ${words.toUpperCase()} `)).toBe(whereTold(room, ""));
            }
            const described = `A ${ROOM_MARK_WORDS.guestRoom} by the sea`;
            expect(whereTold("guestRoom", described)).toContain(`"${described}"`);
        });

        it("has someone who asks where to build do so in an empty area of a guest room: of this one in a guest room "
            + "alone, else by way of the Main Hub's second floor", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                expect(buildingPlace(room)).toContain("empty area");
                expect(buildingPlace(room)).not.toMatch(/reserv|zone/i);
            }
            expect(buildingPlace("guestRoom")).toContain("area of this guest room");
            expect(buildingPlace("guestRoom")).not.toMatch(/never/i);

            for (const room of CHAT_ROOM_KINDS.filter(room => room != "guestRoom"))
            {
                expect(buildingPlace(room)).toContain("visit a guest room");
                expect(buildingPlace(room)).toContain("Never in an empty area of this room, which is no guest room");
            }
            for (const room of CHAT_ROOM_KINDS.filter(room => room != "mainHub" && room != "guestRoom"))
                expect(buildingPlace(room)).toContain("go to the Main Hub's second floor");
        });

        it("has someone who wants a room, a house or a home of their own rent a home in an apartment room, at the sign "
            + "and the button a kiosk shows, and never build in a guest room", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                const told = ownHome(room);
                expect(told).toMatch(/^rent a home in an(other)? apartment room/);
                expect(told).toContain(`a door that says "Apartment"`);
                expect(told).toContain(`a sign that says "${HOME_SIGN_WORDS.forRent}"`);
                expect(told).toContain(`walk over to it, and press the ${HOME_SIGN_WORDS.rentButton} button`);
                expect(told).not.toMatch(/guest room|empty area/);
                // Never as "they", which a reply would repeat as it is.
                expect(told).not.toMatch(/\bthey\b|\btheir\b/i);
            }
            for (const room of CHAT_ROOM_KINDS.filter(room => room != "mainHub"))
                expect(ownHome(room)).toContain("on the Main Hub's second floor");
        });

        it("in the Main Hub, says the floor the guest and apartment rooms' doors are on, by the one it is on itself, and "
            + "never that they are up", () => {
            for (const told of [buildingPlace, ownHome])
            {
                expect(told("mainHub")).toContain("on the second floor");
                expect(told("mainHub")).not.toContain("Main Hub");
                expect(told("mainHub", {onSecondFloor: true})).toContain("on this floor");
                expect(told("mainHub", {onSecondFloor: true})).not.toContain("second floor");
                for (const onSecondFloor of [false, true])
                    expect(told("mainHub", {onSecondFloor})).not.toMatch(/\bup(stairs)?\b/i);
                // The other rooms have second floors too, with no such doors on them.
                for (const room of CHAT_ROOM_KINDS.filter(room => room != "mainHub"))
                    expect(told(room, {onSecondFloor: true})).toBe(told(room));
            }
        });

        it("where the room has a home for rent, has them rent that one, and build in it or in a guest room; one that "
            + "someone rents is none, and an apartment room with none left sends them to another", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                for (const forRent of [HOME_FOR_RENT, {...HOME_FOR_RENT, outOfReach: true}])
                {
                    const here = ownHome(room, {}, [SOMEONES_HOME, forRent]);
                    expect(here).toMatch(/^rent a home right here, in this room/);
                    expect(here).toContain(`walk over to it, and press the ${HOME_SIGN_WORDS.rentButton} button`);
                    expect(here).not.toMatch(/door|floor|guest room/);
                    const building = buildingPlace(room, {}, [SOMEONES_HOME, forRent]);
                    expect(building).toMatch(/^rent a home in this room and build inside it, or /);
                    expect(building.endsWith(buildingPlace(room))).toBe(true);
                }
                expect(ownHome(room, {}, [SOMEONES_HOME])).toBe(ownHome(room));
                expect(buildingPlace(room, {}, [SOMEONES_HOME])).toBe(buildingPlace(room));
                expect(ownHome(room).includes("another apartment room")).toBe(room == "apartmentRoom");
                expect(ownHome(room).includes("none left for rent")).toBe(room == "apartmentRoom");
            }
        });

        it("tells a guest to sign in before all of that, and never to build in a home for rent", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                for (const around of [[], [HOME_FOR_RENT]])
                {
                    const asMember = ownHome(room, {}, around);
                    const asGuest = ownHome(room, GUEST, around);
                    expect(asGuest.endsWith(asMember)).toBe(true);
                    expect(asGuest.slice(0, -asMember.length)).toMatch(/^first sign in\b.* Then $/);
                    expect(asMember).not.toMatch(/sign in/i);
                    expect(buildingPlace(room, GUEST, around)).toBe(buildingPlace(room));
                }
            }
        });

        it("tells one who rents a home no way to rent one, but to build in theirs or in a guest room, and where theirs "
            + "is; and anyone else nothing of a home of theirs", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                for (const around of [[], [HOME_FOR_RENT]])
                {
                    const told = tell(around, {room, ...RENTER});
                    expect(told).not.toContain(OWN_HOME);
                    expect(told).not.toContain(HOME_SIGN_WORDS.forRent);
                    expect(wayHome(around, {room, ...RENTER})).not.toBe("");
                    const building = buildingPlace(room, RENTER, around);
                    expect(building).toMatch(/^build in the home you rent, or /);
                    expect(building.endsWith(buildingPlace(room))).toBe(true);
                    for (const options of [{}, GUEST])
                        expect(tell(around, {room, ...options})).not.toContain(WAY_HOME);
                }
            }
        });

        it("leads one who rents a home in this room to it by its number, and tells where it is, with no number, where "
            + "it is out of its reach or it keeps to its post", () => {
            const theirs = subject({objectType: "ZoneRent", tie: "theirHome", distance: 5});
            const around = [subject({objectType: "Fan"}), SOMEONES_HOME, theirs, mainHubDoor()];
            for (const room of CHAT_ROOM_KINDS)
            {
                const near = wayHome(around, {room, ...RENTER});
                expect(near).toContain("in this room");
                expect(near).toContain("DO LEAD 3");
            }
            const far = wayHome([SOMEONES_HOME, {...theirs, distance: 20, outOfReach: true}], RENTER);
            const atPost = wayHome(around, {keepsPost: true, ...RENTER});
            expect(far).toContain(wordsAt(20));
            expect(atPost).toContain(wordsAt(5));
            for (const way of [far, atPost])
            {
                expect(way).toContain("in this room");
                expect(way).not.toMatch(/DO LEAD|number/);
                expect(way).toContain("can't lead them there");
            }
        });

        it("sends one whose home is in another room through the door that leads there, as to the Main Hub; and with no "
            + "such door, tells no more than the kind of room it is in", () => withHubs(() => {
            const door = subject({objectType: "Door", text: "Apartment 1", leadsTo: APARTMENT_HUB_ID, distance: 4});
            // A home here that is someone else's, or the human's of the pet that answers, is not the one asked for.
            const around = [subject({objectType: "Door", text: "Guests", leadsTo: GUEST_HUB_ID}), SOMEONES_HOME,
                subject({objectType: "ZoneRent", tie: "yourHumansHome"}), door,
                {...door, distance: 2, outOfReach: true}];
            const plate = ChatThingUtil.describe(door)!.name;
            for (const room of CHAT_ROOM_KINDS)
            {
                const near = wayHome(around, {room, ...RENTER});
                expect(near).toContain(plate);
                expect(near).toContain(wordsAt(4));
                expect(near).toMatch(/\(DO LEAD 4\), for them to go through\.$/);
                expect(wayHome(around, {room, staysInRoom: true, ...RENTER}))
                    .toMatch(/\(DO LEAD 4\), for them to go through without you\.$/);
                // As the Main Hub's door is told.
                const toMainHub = [subject({objectType: "Door", text: "Out", leadsTo: MAIN_HUB_ID, distance: 4})];
                const toHome = [{...toMainHub[0], leadsTo: APARTMENT_HUB_ID}];
                if (room != "mainHub")
                    expect(wayHome(toHome, {room, ...RENTER})).toBe(wayToMainHub(toMainHub, {room}));
            }
            const far = wayHome([{...door, distance: 20, outOfReach: true}], RENTER);
            const atPost = wayHome([door], {keepsPost: true, ...RENTER});
            for (const way of [far, atPost])
            {
                expect(way).toContain(plate);
                expect(way).not.toMatch(/DO LEAD|number/);
                expect(way).toContain("can't lead them there");
            }

            const doorless = [APARTMENT_HUB_ID, MAZE_HUB_ID, PLAYERS_ROOM_ID]
                .map(homeRoomID => wayHome([mainHubDoor()], {asker: {homeRoomID}}));
            expect(new Set(doorless).size).toBe(doorless.length);
            expect(doorless[0]).toContain("an apartment room");
            expect(doorless[0]).toContain("the Main Hub's second floor");
            for (const way of doorless)
                expect(way).not.toMatch(/DO LEAD|number|this room/);
        }));

        it("names where it is in a few words, the same for every room of a kind, and of the Main Hub the floor too", () => {
            const nameWhere = (room: ChatRoomKind, onSecondFloor: boolean) =>
                ChatSceneWordsUtil.nameWhere({room, roomDesc: MAZE_DESC, onSecondFloor, around: [], keepsPost: false,
                    staysInRoom: false, goesWithAnother: false, asker: MEMBER});
            expect(new Set(CHAT_ROOM_KINDS.map(room => nameWhere(room, false))).size).toBe(CHAT_ROOM_KINDS.length);
            for (const room of CHAT_ROOM_KINDS)
            {
                expect(nameWhere(room, false)).not.toContain(MAZE_DESC);
                expect(nameWhere(room, true) == nameWhere(room, false)).toBe(room != "mainHub");
            }
        });

        it("tells someone in the Main Hub who asks for it that they are in it, whatever doors it has", () => {
            const inIt = wayToMainHub([], {room: "mainHub"});
            expect(inIt).toContain("in it already");
            expect(wayToMainHub([mainHubDoor()], {room: "mainHub"})).toBe(inIt);
        });

        it("leads them by its number to the nearest door within its reach whose plate says Main Hub, in any case and "
            + "across lines", () => {
            const around = [subject({objectType: "Fan"}),
                mainHubDoor({text: ROOM_MARK_WORDS.mainHub.toUpperCase(), distance: 6}),
                mainHubDoor({text: `Back to the\n${ROOM_MARK_WORDS.mainHub.split(" ").join("\n")}`, distance: 2}),
                mainHubDoor({distance: 1, outOfReach: true})];
            expect(wayToMainHub(around)).toContain("DO LEAD 3");
            for (const room of CHAT_ROOM_KINDS.filter(room => room != "mainHub"))
                expect(wayToMainHub(around, {room})).toContain("DO LEAD 3");
        });

        it("tells where its door is, and no number, where it is out of its reach or it keeps to its post", () => {
            const far = wayToMainHub([mainHubDoor({distance: 20, outOfReach: true})]);
            expect(far).not.toMatch(/DO LEAD|number/);
            expect(far).toContain(wordsAt(20));
            const atPost = wayToMainHub([mainHubDoor({distance: 2})], {keepsPost: true});
            expect(atPost).not.toMatch(/DO LEAD|number/);
            expect(atPost).toContain(wordsAt(2));
            for (const way of [far, atPost])
                expect(way).toContain("can't lead them there");
        });

        it("tells one that never leaves its room that it goes through no door, in every kind of room, and to take "
            + "someone bound for another room as far as the door, or, keeping to its post, to say where it is; and one that "
            + "goes along with its human nothing of the kind", () => {
            const whereTold = (options: {room: ChatRoomKind, keepsPost: boolean, staysInRoom?: boolean}) =>
                tell([], options).split("\n\n")[0];
            const STAYS = `- ${STAYS_IN_ROOM_NOTE}`;
            for (const room of CHAT_ROOM_KINDS)
            {
                for (const keepsPost of [false, true])
                {
                    const going = whereTold({room, keepsPost});
                    const staying = whereTold({room, keepsPost, staysInRoom: true});
                    expect(going).not.toContain(STAYS_IN_ROOM_NOTE);
                    expect(staying.split("\n").filter(line => !line.startsWith(STAYS)).join("\n")).toBe(going);
                    const toTheDoor = lineAfter(staying, STAYS);
                    expect(toTheDoor).toMatch(/, and they go on without you\.$/);
                    expect(toTheDoor.includes("as far as the door")).toBe(!keepsPost);
                    expect(toTheDoor.includes("where the door")).toBe(keepsPost);
                }
            }
        });

        it("has one that never leaves its room lead someone to the Main Hub's door for them to go through without it, "
            + "and tell where a door out of its reach is as any other does", () => {
            const near = [mainHubDoor({distance: 2})];
            const far = [mainHubDoor({distance: 20, outOfReach: true})];
            for (const room of CHAT_ROOM_KINDS.filter(room => room != "mainHub"))
            {
                expect(wayToMainHub(near, {room, staysInRoom: true}))
                    .toMatch(/\(DO LEAD 1\), for them to go through without you\.$/);
                expect(wayToMainHub(near, {room})).toMatch(/\(DO LEAD 1\), for them to go through\.$/);
                expect(wayToMainHub(far, {room, staysInRoom: true})).toBe(wayToMainHub(far, {room}));
                expect(wayToMainHub(near, {room, keepsPost: true, staysInRoom: true}))
                    .toBe(wayToMainHub(near, {room, keepsPost: true}));
            }
        });

        it("tells them to find the door that says Main Hub where it knows of none", () => {
            for (const around of [[], [subject({objectType: "Door", text: "Exit", leadsTo: HUB_ROOM_ID_KEYWORD})]])
                expect(wayToMainHub(around)).toContain(`Find the door that says "Main Hub"`);
        });

        it("finds the door to the Main Hub by where it leads, where no plate says so", () => withHubs(() => {
            const around = [subject({objectType: "Door", text: "Lobby", leadsTo: GUEST_HUB_ID}),
                subject({objectType: "Door", text: "Out", leadsTo: MAIN_HUB_ID, distance: 4})];
            expect(wayToMainHub(around)).toContain("DO LEAD 2");
        }));

        it("knows the Main Hub, a guest room and an apartment room by the room's description, whatever the room, and any "
            + "other by its type", () => {
            const kindOf = (roomType: number, roomDesc: string, objects: AddObjectSignal[] = []) =>
                ChatSceneWordsUtil.getRoomKind({id: OTHER_HUB_ID, roomType, roomDesc,
                    objectById: Object.fromEntries(objects.map(obj => [obj.objectId, obj]))} as unknown as Room);
            for (const roomType of [RoomTypeEnumMap.Hub, RoomTypeEnumMap.Regular])
            {
                expect(kindOf(roomType, `The ${ROOM_MARK_WORDS.mainHub}`)).toBe("mainHub");
                expect(kindOf(roomType, `A ${ROOM_MARK_WORDS.guestRoom} by the sea`)).toBe("guestRoom");
                expect(kindOf(roomType, `An ${ROOM_MARK_WORDS.apartmentRoom} with a view`)).toBe("apartmentRoom");
            }
            for (const roomDesc of ["", MAZE_DESC])
            {
                // A door to the Main Hub makes no guest room of it.
                expect(kindOf(RoomTypeEnumMap.Hub, roomDesc, [door("back", FROM, "Main Hub", {roomID: MAIN_HUB_ID})]))
                    .toBe("hub");
                expect(kindOf(RoomTypeEnumMap.Regular, roomDesc)).toBe("players");
            }
            expect(kindOf(RoomTypeEnumMap.SinglePlayer, ROOM_MARK_WORDS.guestRoom)).toBe("singlePlayer");
            expect(ChatSceneWordsUtil.getRoomKind(undefined)).toBe("players");
        });
    });

    it("says what an answer of its own has it doing, and for whom where it is about them", () => {
        const kinds = [K.Go, K.Lead, K.Join, K.Follow, K.Avoid, K.Hop, K.RunAbout];
        const idle = doingOf(undefined, false);
        expect(doingOf(K.Stop, true)).toBe(idle);
        expect(new Set([idle, ...kinds.map(kind => doingOf(kind, true))]).size).toBe(kinds.length + 1);
        for (const text of kinds.flatMap(kind => [doingOf(kind, true), doingOf(kind, false)]))
        {
            expect(text).not.toContain("{who}");
            expect(text).toContain("DO STOP");
        }
        expect(idle).not.toContain("DO STOP");

        for (const kind of [K.Lead, K.Follow, K.Avoid])
            expect(doingOf(kind, true)).not.toBe(doingOf(kind, false));
        for (const kind of [K.Go, K.Join, K.Hop, K.RunAbout])
            expect(doingOf(kind, true)).toBe(doingOf(kind, false));
    });
});

describe("the name a thing placed in a room is told by", () => {
    const nameOf = (objectType: string, text?: string) => ChatThingUtil.describe({objectType, text})?.name;
    const keywordsOf = (picture: {keywords?: string}) => (picture.keywords ?? "").split(",").map(keyword => keyword.trim());
    // The pictures of one kind of thing that may be named: those enabled, which is the author's call, but for what is
    // never spoken of.
    const namedIn = (subfolder: string) => MANIFEST.images.filter(picture => !picture.disabled
        && picture.path.startsWith(`${subfolder}/`)
        && !keywordsOf(picture).some(keyword => UNSPOKEN_KEYWORDS.includes(keyword)));

    it("names a painting by its title and its painter, and a photo of the maker's own by its title", () => {
        for (const {path: picture, title, author} of namedIn(CANVAS_IMAGE_SUBFOLDER))
        {
            expect(ChatThingUtil.describe({objectType: "Canvas", picture}), picture).toEqual((author == OWN_AUTHOR)
                ? {kind: "photo", name: `the photo '${title}'`} : {kind: "art", name: `'${title}' by ${author}`});
        }
    });

    it("names an everyday object by its picture's title as said in the middle of a sentence: in lower case, but for "
        + "names and words written in capitals, and without the half of the thing that it shows", () => {
        for (const {path: picture, title} of namedIn(PROP_IMAGE_SUBFOLDER))
        {
            const thing = ChatThingUtil.describe({objectType: "Prop", picture})!;
            expect(thing.kind, title).toBe("object");
            const said = `the ${title.replace(/[A-Za-z][A-Za-z']*/g, word =>
                (PROPER_WORDS.includes(word) || /[A-Z]/.test(word.slice(1))) ? word : word.toLowerCase())}`;
            if (/\bhalf$/i.test(title))
            {
                expect(said.slice(0, thing.name.length), title).toBe(thing.name);
                expect(said.slice(thing.name.length), title).toMatch(/^,? \w+ half$/);
            }
            else
                expect(thing.name, title).toBe(said);
        }
    });

    it("names a lamp by its light's color: white when hardly colored, else by its hue round the color wheel, pale "
        + "when only a little colored", () => {
        for (let color = 0; color < ColorUtil.getPaletteSize(LIGHT_COLOR_PALETTE_NAME); ++color)
        {
            const {x: r, y: g, z: b} = ColorUtil.paletteIndexToRGB(LIGHT_COLOR_PALETTE_NAME, color);
            const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
            const saturation = (most == 0) ? 0 : (most - least) / most;
            // Degrees round the wheel from red, through green a third of the way and blue two thirds.
            const sixth = (most == least) ? 0 : (most == r) ? (g - b) / (most - least)
                : (most == g) ? 2 + (b - r) / (most - least) : 4 + (r - g) / (most - least);
            const hue = (60 * sixth + 360) % 360;
            const hueName = (HUE_COLORS.find(({upTo}) => hue < upTo) ?? HUE_COLORS[0]).name;
            const said = (saturation < WHITE_SATURATION) ? "white"
                : (saturation < PALE_SATURATION) ? `pale ${hueName}` : hueName;
            expect(ChatThingUtil.describe({objectType: "Lamp", color}), `color ${color}`)
                .toEqual({kind: "lamp", name: `the ${said} lamp`});
        }
        // One told of with no color is of the palette's first.
        expect(ChatThingUtil.describe({objectType: "Lamp"})).toEqual(ChatThingUtil.describe({objectType: "Lamp", color: 0}));
    });

    // (Each of the plain and the fancy texts below is three characters long.)
    it.skipIf(SAYABLE_TEXT_MAX_LENGTH < 3)("names a sign and a door by the words on them, read as one line, where those "
        + "are short and plain, and a home's sign as a home's", () => {
        const fits = "x".repeat(SAYABLE_TEXT_MAX_LENGTH);
        for (const [objectType, what] of [["Label", "sign"], ["Door", "door"], ["ZoneRent", "sign"]])
        {
            const bare = (objectType == "ZoneRent") ? "the home sign" : `the ${what}`;
            expect(nameOf(objectType, fits)).toBe(`the '${fits}' ${what}`);
            expect(nameOf(objectType, `${fits}x`)).toBe(bare);
            expect(nameOf(objectType, "")).toBe(bare);
            expect(nameOf(objectType)).toBe(bare);
            expect(nameOf(objectType, " a \n b ")).toBe(`the 'a b' ${what}`);
            for (const plain of ["a,b", "a.b", "a!?", "a&b", "a-b", "\u00e9 2"])
                expect(nameOf(objectType, plain)).toBe(`the '${plain}' ${what}`);
            for (const fancy of ["<b>", "a/b", "50%", "$30", "a:b", "a'b", "\ud83e\udd8a\ud83e\udd8a"])
                expect(nameOf(objectType, fancy), fancy).toBe(bare);
        }
        expect(ChatThingUtil.describe({objectType: "Label"})?.kind).toBe("sign");
        expect(ChatThingUtil.describe({objectType: "ZoneRent"})?.kind).toBe("sign");
        expect(ChatThingUtil.describe({objectType: "Door"})?.kind).toBe("door");
    });

    it("names a fan, a cannon and a mirror as what they are, and has no name for anything else, nor for a picture the "
        + "picture map doesn't have, or has but not enabled", () => {
        expect(ChatThingUtil.describe({objectType: "Fan"})).toEqual({kind: "fan", name: "the fan"});
        expect(ChatThingUtil.describe({objectType: "Cannon"})).toEqual({kind: "cannon", name: "the cannon"});
        expect(ChatThingUtil.describe({objectType: "Mirror"})).toEqual({kind: "mirror", name: "the mirror"});
        for (const objectType of ["Npc", "Pet", "Player", "Place", "Canvas", "Prop"])
            expect(nameOf(objectType, "Sam"), objectType).toBeUndefined();
        const kinds: [string, string][] = [["Canvas", CANVAS_IMAGE_SUBFOLDER], ["Prop", PROP_IMAGE_SUBFOLDER]];
        for (const [objectType, subfolder] of kinds)
        {
            expect(ChatThingUtil.describe({objectType, picture: `${subfolder}/no-such-picture`})).toBeUndefined();
            for (const {path: picture} of MANIFEST.images.filter(image => image.disabled
                && image.path.startsWith(`${subfolder}/`)))
            {
                expect(ChatThingUtil.describe({objectType, picture}), picture).toBeUndefined();
            }
        }
    });
});
