/** What is around a helper or a pet as someone speaks to it (ChatSceneUtil), found over rooms built for each case. */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import ChatSceneUtil, { CHAT_SCENE_FLOOR_HEIGHT,
    CHAT_SCENE_HUNG_HEIGHT } from "../../../src/shared/object/util/chatSceneUtil";
import { HOME_SIGN_WORDS } from "../../../src/shared/object/util/homeUtil";
import ChatReplyUtil from "../../../src/server/agent/util/chatReplyUtil";
import ChatSceneWordsUtil from "../../../src/server/agent/util/chatSceneWordsUtil";
import ChatAsker from "../../../src/server/agent/types/chatAsker";
import { CHAT_ROOM_KINDS, ChatRoomKind } from "../../../src/server/agent/types/chatRoomKind";
import ChatThingUtil, { OWN_AUTHOR, SAYABLE_TEXT_MAX_LENGTH,
    UNSPOKEN_KEYWORDS } from "../../../src/server/agent/util/chatThingUtil";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectCategoryEnumMap } from "../../../src/shared/object/types/objectCategory";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ChatSceneEntry from "../../../src/shared/object/types/chatSceneEntry";
import ChatSceneSubject from "../../../src/shared/object/types/chatSceneSubject";
import { ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import { NpcPersonality } from "../../../src/shared/object/types/npcPersonality";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { CANVAS_IMAGE_SUBFOLDER } from "../../../src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
import LampObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/lampObjectTypeConfig";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { PetAction, PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import BehaviorPrefsUtil from "../../../src/shared/object/util/behaviorPrefsUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import Vec3 from "../../../src/shared/math/types/vec3";
import { COLLISION_LAYER_HEIGHT, HUB_ROOM_ID_KEYWORD,
    STOREY_FLOOR_COLLISION_LAYER } from "../../../src/shared/system/sharedConstants";
import Voxel from "../../../src/shared/voxel/types/voxel";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelWalker from "../../../src/shared/voxel/types/voxelWalker";
import { addHomeZone, makeKiosk } from "../helpers/home";

const M = ObjectMetadataKeyEnumMap;
const K = ChatTaskKindEnumMap;
const MAX_DOORS = ObjectCategoryConfigMap.getMaxCountPerRoom(ObjectCategoryEnumMap.Door);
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

describe("what a helper or a pet is told is around it", () => {
    // Hung this high over a floor, a thing is on that floor.
    const HUNG_AT = 0.5 * CHAT_SCENE_HUNG_HEIGHT;
    // Feet a layer higher than is level with it, as on stairs, and feet on the slab of the floor above: the scene needs
    // the first to be under that slab still.
    const RAISED = CHAT_SCENE_FLOOR_HEIGHT + COLLISION_LAYER_HEIGHT;
    const UPSTAIRS = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;

    it.skipIf(ChatSceneUtil.isOnSecondFloor(east(0, RAISED)))("lists the things placed in the room, then whoever is in "
        + "it, then places, each kind the nearest first", () => {
        const objects = [
            sign("sign", east(4), "Welcome"),
            player("bolt", east(7, UPSTAIRS), "Bolt", {[M.AgentMark]: "1"}),
            object("Fan", "fan", east(5)),
            npc("mira", east(4.5), "Mira"),
            lamp("lamp", east(2), 0),
            player("sam", east(6, RAISED), "Sam"),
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
            // (Higher up on its own floor, which is no floor above: only Bolt is on that.)
            {objectType: "Player", name: "Sam", distance: 6, floors: 0, rise: 1},
            {objectType: "Agent", name: "Bolt", distance: 7, floors: 1},
        ]);
    });

    it("tells of whoever it answers first, with no name, and leaves out itself and what nobody could go to", () => {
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
        expect(idsOf(entries).filter(objectId => objectId.length > 0)).toEqual(["speaker", "alive", "seen"]);
        expect(entries[0].subject).toEqual({objectType: "Player", name: "", tie: "speaker", distance: 1, floors: 0});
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
        + "own human's, or someone else's by their name", () => {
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
            .toEqual(["sam", "sign", "forRent", "sams", "anns", "bos", "exit", "ann"]);
        const subjectOf = (among: ChatSceneEntry[], objectId: string) =>
            among.find(entry => entry.objectId == objectId)!.subject;
        expect(subjectOf(entries, "forRent")).toEqual({objectType: "ZoneRent", distance: 4, floors: 0});
        expect(subjectOf(entries, "sams")).toEqual({objectType: "ZoneRent", tie: "theirHome", distance: 5, floors: 0});
        expect(subjectOf(entries, "anns")).toEqual({objectType: "ZoneRent", tie: "yourHumansHome", distance: 6, floors: 0});
        expect(subjectOf(entries, "bos"))
            .toEqual({objectType: "ZoneRent", tie: "othersHome", ownerName: "Bo", distance: 3, floors: 0});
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

    it("is sent to tell whoever it names, by number or by name, though nobody by that name is around it", () => {
        const told = {name: "", answer: "Woof!"};
        expect(ChatSceneUtil.toTask(K.Tell, 2, "Sam says hi!", SCENE, told)).toEqual({kind: K.Tell, targetId: "husky",
            at: MOVER.at, remark: "Sam says hi!", told: {name: "Husky", answer: "Woof!"}});
        expect(ChatSceneUtil.toTask(K.Tell, undefined, "Sam says hi!", SCENE, {...told, name: "the pet husky"}))
            .toMatchObject({kind: K.Tell, targetId: "husky", told: {name: "Husky"}});
        expect(ChatSceneUtil.toTask(K.Tell, undefined, "Sam says hi!", SCENE, {...told, name: "Rex"})).toEqual({
            kind: K.Tell, targetId: "", at: undefined, remark: "Sam says hi!", told: {name: "Rex", answer: "Woof!"}});
        // With no words for them, it only goes up to them.
        expect(ChatSceneUtil.toTask(K.Tell, 2, "", SCENE, told)).toMatchObject({kind: K.Join, targetId: "husky"});
    });

    it("comes along with whoever it answers, and hugs the one it names", () => {
        const speaker: ChatSceneEntry = {subject: {objectType: "Player", name: "", tie: "speaker", distance: 1, floors: 0},
            objectId: "sam", at: {x: 17, y: 0, z: 16}, moves: true};
        const scene = [speaker, MOVER, THING];
        for (const kind of [K.Go, K.Lead, K.Join])
            expect(ChatSceneUtil.toTask(kind, 1, "Here I am!", scene)).toMatchObject({kind: K.Follow});
        // By no number, by theirs, or by a thing's, which is a wrong one.
        for (const index of [undefined, 1, 3])
            expect(ChatSceneUtil.toTask(K.Hug, index, "", scene)).toMatchObject({kind: K.Hug});
        expect(ChatSceneUtil.toTask(K.Hug, 2, "", scene)).toMatchObject({kind: K.Hug, targetId: "husky"});
    });

    it("attacks a pet only where it was found to, whatever the answer said", () => {
        const sceneWith = (wouldAttack?: boolean) => [THING, {...MOVER, subject: {...MOVER.subject, wouldAttack}}, PLACE];
        expect(ChatSceneUtil.toTask(K.Attack, 2, "", sceneWith(true)))
            .toEqual({kind: K.Attack, targetId: "husky", at: MOVER.at, remark: ""});
        for (const [index, scene] of [[2, sceneWith(false)], [2, sceneWith()], [1, sceneWith(true)],
            [undefined, sceneWith(true)]] as const)
        {
            expect(ChatSceneUtil.toTask(K.Attack, index, "", scene)).toBeUndefined();
        }
    });
});

describe("the words a reply is told where it is and what is around it in", () => {
    function subject(told: Partial<ChatSceneSubject> & {objectType: string}): ChatSceneSubject
    {
        return {distance: 0, floors: 0, ...told};
    }

    // Whoever asks, unless a test says otherwise: a member who rents no home.
    const MEMBER: ChatAsker = {isGuest: false, isAgent: false, numHomes: 0, otherHomeRoomIDs: []};

    // All a reply is told of the moment, in a room a player made unless another kind is given, by one that may leave it
    // (a user's pet, answering its human) unless it is said to stay, or to go with someone else.
    function tell(around: ChatSceneSubject[], options: {room?: ChatRoomKind, roomDesc?: string, onSecondFloor?: boolean,
        keepsPost?: boolean, staysInRoom?: boolean, goesWithAnother?: boolean, asker?: Partial<ChatAsker>,
        remembered?: string} = {}): string
    {
        return ChatSceneWordsUtil.compose(options.remembered ?? "", "", {room: options.room ?? "players",
            roomDesc: options.roomDesc ?? "", onSecondFloor: options.onSecondFloor ?? false, around,
            keepsPost: options.keepsPost ?? false, climbs: true, staysInRoom: options.staysInRoom ?? false,
            goesWithAnother: options.goesWithAnother ?? false, asker: {...MEMBER, ...options.asker}}, undefined);
    }

    it("tells a pet of the line that has it attack another pet only while it would, as that line is read", () => {
        const around = (wouldAttack?: boolean) => [subject({objectType: "Player", name: "", tie: "speaker"}),
            subject({objectType: "Pet", name: "Husky", tie: "roomsPet", wouldAttack})];
        const line = /DO [A-Z]+ \d+/.exec(ChatSceneWordsUtil.describeBiddenAttack(around(true)))?.[0] ?? "";
        expect(ChatReplyUtil.parse(line, true).action).toEqual({kind: K.Attack, index: 2, remark: ""});
        for (const told of [around(false), around()])
            expect(ChatSceneWordsUtil.describeBiddenAttack(told)).not.toMatch(/DO [A-Z]/);
    });

    it("never calls the room a line was said in another one", () => {
        for (const room of CHAT_ROOM_KINDS)
        {
            expect(ChatSceneWordsUtil.nameWhere({room, roomDesc: "", onSecondFloor: false, around: [], keepsPost: false,
                climbs: true, staysInRoom: true, goesWithAnother: false, asker: MEMBER})).not.toMatch(/\banother\b/i);
        }
    });

    it.skipIf(MAX_DOORS < 2)("tells every door a room can have by its plate, which says what an undescribed room is", () => {
        const plates = ["Bob's Apartment: 1", "Guest Room 202", ...Array.from({length: MAX_DOORS}, (_, i) => `Room ${i}`)]
            .slice(0, MAX_DOORS);
        const doors = plates.map((plate, i) => door(`door-${i}`, east(i / MAX_DOORS), plate, {roomID: `room-${i}`}));
        const told = tell(observe(openGrid(), doors).map(entry => entry.subject));
        for (const plate of plates)
            expect(told).toContain(`the '${plate}' door, to `);
        expect(told).toContain(`the '${plates[0]}' door, to an apartment room`);
        expect(told).toContain(`the '${plates[1]}' door, to a guest room`);
    });

    describe("where it is", () => {
        const WHERE_TO_BUILD = "- Asked where they can build, or whether they can build here:";
        const OWN_HOME = "- Asked how to have a room, a house or a home of their own:";
        type Options = Parameters<typeof tell>[1];
        const lineAfter = (text: string, heading: string) => text.split("\n").find(line => line.startsWith(heading))
            ?.slice(heading.length).trim() ?? "";
        const buildingPlace = (room: ChatRoomKind, options: Options = {}, around: ChatSceneSubject[] = []) =>
            lineAfter(tell(around, {room, ...options}), WHERE_TO_BUILD);
        const ownHome = (room: ChatRoomKind, options: Options = {}, around: ChatSceneSubject[] = []) =>
            lineAfter(tell(around, {room, ...options}), OWN_HOME);
        const HOME_FOR_RENT = subject({objectType: "ZoneRent", distance: 4});
        const GUEST = {asker: {isGuest: true}};
        const AGENT = {asker: {isAgent: true}};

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

        it("never sends an AI agent to rent a home, only to where it may build", () => {
            for (const room of CHAT_ROOM_KINDS)
            {
                const told = tell([HOME_FOR_RENT], {room, ...AGENT});
                const answer = lineAfter(told, "- Asked whether they can rent a home, or how to have");
                expect(answer).toMatch(/you can't rent a home/);
                expect(answer.endsWith(buildingPlace(room))).toBe(true);
                expect(told).not.toContain(HOME_SIGN_WORDS.rentButton + " button");
                expect(buildingPlace(room, AGENT, [HOME_FOR_RENT])).toBe(buildingPlace(room));
            }
        });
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

    // (Each of the plain and the fancy texts below is three characters long.)
    it.skipIf(SAYABLE_TEXT_MAX_LENGTH < 3)("names a sign by the words on it, read as one line, where those are short and "
        + "plain, and a home's sign as a home's", () => {
        const fits = "x".repeat(SAYABLE_TEXT_MAX_LENGTH);
        for (const [objectType, what] of [["Label", "sign"], ["ZoneRent", "sign"]])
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
});
