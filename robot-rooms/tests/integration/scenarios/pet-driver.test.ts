/**
 * Integration tests: the user's own pets as their browser plays them (see PetDriverUtil), told by the server of a talk
 * (see PetChatSignal): that someone spoke to one, to whom it turns, the server told at once how the user's pets are;
 * and what it answers them, which it says with the face the answer names. A pet someone else's browser plays is told
 * nothing here. That one brought back from the dead is taken up anew. And that it is told of what is done to the room's
 * blocks. The room, the players and what draws a pet are stood in for.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";

// The game objects this browser has, by object id, and what it sets of its own objects, which it then tells the server.
const me = vi.hoisted(() => ({userID: "me", playerObjectId: "my-player", roomID: "pet-room", room: undefined as unknown,
    gameObjects: {} as {[objectId: string]: object},
    told: [] as {objectId: string, key: number, value: string}[],
    injected: [] as {objectId: string, injection: number}[]}));
vi.mock("../../../src/client/app", () => ({default: {getUser: () => ({id: me.userID, userType: 0}),
    getCurrentRoom: () => me.room, getWatchedUserID: () => "",
    whenInRoom: async (roomID: string) => (me.room as {id: string} | undefined)?.id == roomID}}));
vi.mock("../../../src/client/object/clientObjectManager", () => ({default: {
    getMyPlayer: () => me.gameObjects[me.playerObjectId], getObjectById: (objectId: string) => me.gameObjects[objectId],
    setObjectTransform() {},
    setObjectMetadata: (objectId: string, key: number, value: string) => {
        me.told.push({objectId, key, value});
        return true;
    }}}));
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    return {default: {getCamera: () => camera, addObjectToScene() {}}};
});
vi.mock("../../../src/client/networking/client/socketsClient", () => ({default: {emitSetObjectPathSignal() {},
    emitSetObjectMetadataSignal() {},
    emitInjectPetSignal: ({objectId, injection}: {objectId: string, injection: number}) => {
        me.injected.push({objectId, injection});
    }}}));
vi.mock("../../../src/client/audio/audioManager", () => ({default: {}}));

import { PET_RECORDS_KEEP_NATURES } from "../helpers/petRecords";
import { seedRandom } from "../helpers/randomDraws";
import { createTestRoom } from "../helpers/roomContent";
import PetDriverUtil from "../../../src/client/object/util/petDriverUtil";
import { inventoryObservable, roomChangedObservable, updateObservable,
    voxelBlockEditObservable } from "../../../src/client/system/clientObservables";
import PetInjectUtil from "../../../src/client/ui/util/petInjectUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PetLineMap from "../../../src/shared/object/maps/petLineMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { FaceExpression, FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetChatSignal from "../../../src/shared/object/types/petChatSignal";
import { PetInjectionEnumMap } from "../../../src/shared/object/types/petInjection";
import PetShownState from "../../../src/shared/object/types/petShownState";
import MessageLinkUtil from "../../../src/shared/object/util/messageLinkUtil";
import PetBehaviorUtil, { PET_REACTION_MS } from "../../../src/shared/object/util/petBehaviorUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import PetIdentityUtil from "../../../src/shared/object/util/petIdentityUtil";
import PetInjectionUtil from "../../../src/shared/object/util/petInjectionUtil";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetRecordUtil, { PET_ID_LENGTH } from "../../../src/shared/object/util/petRecordUtil";
import PetShownStateUtil from "../../../src/shared/object/util/petShownStateUtil";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import Vec3 from "../../../src/shared/math/types/vec3";
import Room from "../../../src/shared/room/types/room";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const A = PetActionEnumMap;
const F = FaceExpressionEnumMap;
const ROOM_ID = me.roomID;
const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Pet");
// Someone else in the room, who speaks to the pets.
const SPEAKER = "a-speaker";
const FRAME_MS = 1000 / 60;
// As long as a pet takes at most to take in that it was spoken to, and a while more for its beats.
const TURN_SECONDS = Math.max(...PET_REACTION_MS) / 1000 + 2;
const ANSWER = "Hm.";

let room: Room;
// The user's pet and someone else's: others each time, since the driver keeps how each pet it played was, to take it up
// so in the next room.
let petId: string;
let othersPetId: string;
let petsMade = 0;

function standPlayer(objectId: string, userID: string, pos: Vec3): void
{
    const params = new AddObjectSignal(ROOM_ID, userID, userID, PLAYER_TYPE_INDEX, objectId,
        new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}));
    room.objectGroup.addObject(params);
    me.gameObjects[objectId] = {params, position: params.transform.pos, components: {}};
}

function standPet(objectId: string, ownerUserID: string, floor: Vec3): void
{
    const identity = PetIdentityUtil.encode({name: "Rex", fixedHealthLevel: 0, fixedEnergyLevel: 0, colorIndex: 0,
        traits: {dependence: 1, sociability: 1, aggressiveness: 1, bravery: 1, curiosity: 1, zodiac: 0}});
    const params = new AddObjectSignal(ROOM_ID, ownerUserID, ownerUserID, PET_TYPE_INDEX, objectId,
        new ObjectTransform(PetBodyUtil.getStandingPos(floor), PetBodyUtil.getDir(0), {...UNIT_VEC3}),
        {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(identity)});
    room.objectGroup.addObject(params);
    me.gameObjects[objectId] = {params, position: params.transform.pos, components: {}, isSpawned: () => true};
}

// Frames drawn for so long, each a sixtieth of a second after the last: until something has come about, which is to
// within that time, or else to the end of it.
function play(seconds: number, done?: () => boolean): void
{
    for (let elapsed = 0; !(done?.() ?? elapsed >= seconds); elapsed += FRAME_MS / 1000)
    {
        if (elapsed > seconds)
            throw new Error(`Still waiting after ${seconds} seconds`);
        vi.advanceTimersByTime(FRAME_MS);
        updateObservable.set(FRAME_MS / 1000);
    }
}

function playUntil(done: () => boolean, withinSeconds: number): void
{
    play(withinSeconds, done);
}

// What the room was last told of an object under a key, if anything.
function toldOf(objectId: string, key: number): string | undefined
{
    return me.told.filter(each => each.objectId == objectId && each.key == key).at(-1)?.value;
}

function shownOf(objectId: string): PetShownState | undefined
{
    const told = toldOf(objectId, ObjectMetadataKeyEnumMap.PetState);
    return (told == undefined) ? undefined : PetShownStateUtil.decode(told);
}

// How often the server has been told how the user's pets are.
function countReports(): number
{
    return me.told.filter(each => each.objectId == me.playerObjectId && each.key == ObjectMetadataKeyEnumMap.Pets
        && PetRecordUtil.isReport(each.value)).length;
}

// The server's word that the speaker spoke to a pet, and then of what it answers them.
async function speakTo(petObjectId: string): Promise<void>
{
    await PetDriverUtil.onPetChatSignalReceived(new PetChatSignal(ROOM_ID, petObjectId, SPEAKER, "", 0, false));
}

async function answerAs(petObjectId: string, face?: FaceExpression): Promise<void>
{
    await PetDriverUtil.onPetChatSignalReceived(new PetChatSignal(ROOM_ID, petObjectId, SPEAKER, ANSWER, 0, false,
        undefined, face));
}

// One clock for them all: the driver keeps times of its own from room to room, by a clock that never turns back.
beforeAll(() => {
    vi.useFakeTimers({toFake: ["performance"]});
});

afterAll(() => {
    vi.useRealTimers();
});

// This browser plays the user's pet from its next beat on; someone else's stands by it.
beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seedRandom(1);
    [petId, othersPetId] = [++petsMade, ++petsMade].map(made => `p${String(made).padStart(PET_ID_LENGTH - 1, "0")}`);
    room = createTestRoom(ROOM_ID, "", RoomTypeEnumMap.Hub);
    room.objectGroup = new ObjectGroup([]);
    me.room = room;
    me.told.length = 0;
    for (const objectId of Object.keys(me.gameObjects))
        delete me.gameObjects[objectId];
    PhysicsManager.load(new RoomRuntimeMemory(room, {}));
    standPlayer(me.playerObjectId, me.userID, {x: 6, y: 0.5 * PLAYER_HEIGHT, z: 26});
    standPlayer(SPEAKER, "someone-else", {x: 8, y: 0.5 * PLAYER_HEIGHT, z: 28});
    standPet(petId, me.userID, {x: 8, y: 0, z: 26});
    standPet(othersPetId, "someone-else", {x: 10, y: 0, z: 26});
    roomChangedObservable.set(new RoomRuntimeMemory(room, {}));
    playUntil(() => PetDriverUtil.plays(petId), 10);
});

afterEach(() => {
    // None is played once its room is gone.
    roomChangedObservable.set(new RoomRuntimeMemory(room, {}));
    PhysicsManager.unload(ROOM_ID);
    vi.restoreAllMocks();
});

describe("a pet the user's browser plays, told by the server of a talk", () => {
    it("turns to whoever spoke to it, the server told at once how the user's pets are", async () => {
        const reports = countReports();
        await speakTo(petId);
        expect(countReports()).toBe(reports + 1);
        expect(toldOf(me.playerObjectId, ObjectMetadataKeyEnumMap.Pets)).toContain(petId);
        playUntil(() => shownOf(petId)?.action == A.Chat, TURN_SECONDS);
        expect(shownOf(petId)?.targetId).toBe(SPEAKER);
    });

    it.each([
        ["the face its answer names", F.Winking, F.Winking],
        ["a face of no feeling where its answer names none", undefined, F.Neutral],
    ])("says what it answers them with %s", async (_, face, shown) => {
        await speakTo(petId);
        playUntil(() => shownOf(petId)?.action == A.Chat, TURN_SECONDS);
        await answerAs(petId, face);
        playUntil(() => toldOf(petId, ObjectMetadataKeyEnumMap.SentMessage) == ANSWER, TURN_SECONDS);
        expect(shownOf(petId)).toMatchObject({action: A.Chat, targetId: SPEAKER, expression: shown});
    });

    it("plays no pet of someone else's, whatever the server says of it, and takes none of that for a pet of its own",
        async () => {
        const reports = countReports();
        await speakTo(othersPetId);
        await answerAs(othersPetId);
        expect(countReports()).toBe(reports);
        // (As long as its own pet would take to turn to them and say it.)
        play(TURN_SECONDS);
        expect(PetDriverUtil.plays(othersPetId)).toBe(false);
        expect(me.told.filter(each => each.objectId == othersPetId)).toEqual([]);
        const ofOwn = (key: number): string[] => me.told.filter(each => each.objectId == petId && each.key == key)
            .map(each => each.value);
        expect(ofOwn(ObjectMetadataKeyEnumMap.PetState).map(state => PetShownStateUtil.decode(state).action))
            .not.toContain(A.Chat);
        expect(ofOwn(ObjectMetadataKeyEnumMap.SentMessage)).not.toContain(ANSWER);
    });
});

describe("a failing pet's plea", () => {
    it("has a button for the control it pictures, which gives the pet that, for whoever can pay", () => {
        const pet = room.objectById[othersPetId];
        pet.metadata[ObjectMetadataKeyEnumMap.PetState] = new EncodableByteString(PetShownStateUtil.encode(
            {...PetShownStateUtil.decode(""), rust: PetShownStateUtil.getRust(0), batteryLevel: 0}));
        const pleas = [{line: PetLineMap.getDyingLine(), injection: PetInjectionEnumMap.Wrench},
            {line: PetLineMap.getPowerlessLine(), injection: PetInjectionEnumMap.Battery}];
        me.injected.length = 0;
        for (const {line, injection} of pleas)
        {
            const press = (dollars: number) => {
                inventoryObservable.set({[InventoryItemTypeEnumMap.Dollar]: dollars});
                const pictured = MessageLinkUtil.parse(line.text).find(segment => segment.kind == "control")!;
                const button = PetInjectUtil.getPleaButtons(pet).find(button => button.control == pictured.control)!;
                play(1); // (So that it is no repeat of the press before.)
                button.onClick();
            };
            press(PetInjectionUtil.getPrice(injection) - 1);
            press(PetInjectionUtil.getPrice(injection));
        }
        expect(me.injected).toEqual(pleas.map(({injection}) => ({objectId: othersPetId, injection})));
    });
});

describe("a pet of the user's that the server found dead", () => {
    it.skipIf(!PET_RECORDS_KEEP_NATURES)("is as the user's record has it once it is back, not as it last was here", () => {
        PetDriverUtil.setNeeds({health: 0.25});
        play(1);
        room.objectGroup.removeObject(petId);
        play(1);

        const needs = {...PetNeedsUtil.getFresh(), health: 0.75};
        standPet(petId, me.userID, {x: 8, y: 0, z: 26});
        room.objectById[me.playerObjectId].metadata[ObjectMetadataKeyEnumMap.Pets] = new EncodableByteString(
            PetRecordUtil.encode([{petId, needs, identity: PetIdentityUtil.getObjectIdentity(room.objectById[petId])}]));
        playUntil(() => PetDriverUtil.plays(petId), 10);
        expect(PetDriverUtil.getNeeds(petId)!.health).toBeCloseTo(needs.health, 2);
    });
});

describe("a pet the user's browser plays, among what is done to the room's blocks", () => {
    it("is told of each block built, taken away or given another texture, and of whose doing it is", () => {
        const noticed = vi.spyOn(PetBehaviorUtil, "noticeEdit");
        const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(40, 12, "y", "+", 0);
        for (const kind of ["add", "remove", "retexture"] as const)
            voxelBlockEditObservable.set({kind, quadIndex, own: true});
        voxelBlockEditObservable.set({kind: "retexture", quadIndex, own: false});
        // (Nobody else is in edit mode, so whose doing the last is can't be told.)
        expect(noticed.mock.calls.map(([, , kind, , byUserID]) => [kind, byUserID])).toEqual([["blockAdded", me.userID],
            ["blockRemoved", me.userID], ["blockChanged", me.userID], ["blockChanged", ""]]);
    });
});
