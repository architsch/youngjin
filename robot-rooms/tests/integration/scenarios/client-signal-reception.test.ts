/**
 * Integration tests: what a browser does with what the server says of the room it is in (see ClientObjectManager): a
 * helper's moves, which are only shown, carry its body and collider and leave the room's copy of it at home, as a room
 * file saves it, while the browser's guess at which helper will answer goes by where they took it; someone else's change
 * to an object's settings told of as theirs, and none of what a helper shows of what it is doing, nor of what the server
 * says of a cannon as it plays it, but for its turning to scrap; what is said of a
 * room while it is still loading reaches it once it has loaded, in the order said; a dollar bill collected, which flies
 * straight to the count on its collector's screen and into its collector's body on everyone else's; what coming back,
 * or a new guest's first multiplayer room, has earned, shown once it can be seen; and someone leaving through a door,
 * whose body walks into it.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    return { default: { getScene: () => scene, addObjectToScene: () => {}, getCamera: () => camera } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getUser: vi.fn(),
        whenInRoom: vi.fn(),
        getWatchedUserID: vi.fn(() => ""),
    },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: {} }));

import * as THREE from "three";
import fc from "fast-check";
import App from "../../../src/client/app";
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import MeshFactory from "../../../src/client/graphics/factories/meshFactory";
import TextureFactory from "../../../src/client/graphics/factories/textureFactory";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import LoginRewardUtil, { COACH_MARK_DURATION_MS as REWARD_MARK_DURATION_MS,
    SHOW_DELAY_MS as REWARD_SHOW_DELAY_MS } from "../../../src/client/inventory/util/loginRewardUtil";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import InstancedMeshGraphics from "../../../src/client/object/components/instancedMeshGraphics";
import DollarBillGameObject, { ABSORB_SECONDS, COUNT_CORNER,
    COUNT_FLIGHT_SECONDS } from "../../../src/client/object/types/gameObject/dollarBillGameObject";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import NpcGameObject from "../../../src/client/object/types/gameObject/npcGameObject";
import PlayerGameObject from "../../../src/client/object/types/gameObject/playerGameObject";
import HelperThinkingUtil from "../../../src/client/object/util/helperThinkingUtil";
import { dollarsInFlightObservable, inventoryGainObservable, loginRewardStageObservable, objectCollectedObservable,
    inventoryObservable, objectEditObservable, objectPlacedObservable, objectSelectionObservable, roomChangedObservable,
    screenCoachMarksObservable, viewDegreesObservable } from "../../../src/client/system/clientObservables";
import type ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import { endClientProcess, tryStartClientProcess } from "../../../src/client/system/types/clientProcess";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import InventorySignal from "../../../src/shared/inventory/types/inventorySignal";
import LoginRewardSignal from "../../../src/shared/inventory/types/loginRewardSignal";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { LOGIN_REWARD_DOLLARS, NUM_VOXEL_COLS, STOREY_FLOOR_COLLISION_LAYER,
    WELCOME_REWARD_DOLLARS } from "../../../src/shared/system/sharedConstants";
import PlayerController from "../../../src/client/object/components/playerController";
import ObjectPoseUtil from "../../../src/client/object/util/objectPoseUtil";
import SpawnHotspotUtil from "../../../src/server/room/util/spawnHotspotUtil";
import { FTUEElementCodeEnumMap } from "../../../src/shared/user/types/ftueElementCode";
import DollarBillObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/dollarBillObjectTypeConfig";
import DoorObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import ObjectPathUtil from "../../../src/shared/object/util/objectPathUtil";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import { ObjectMetadata } from "../../../src/shared/object/types/objectMetadata";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectCollectedSignal from "../../../src/shared/object/types/objectCollectedSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import { FACED_PLAYER_DISTANCE } from "../../../src/shared/object/util/facedPlayerUtil";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import PetBodyUtil from "../../../src/shared/object/util/petBodyUtil";
import { PET_HEARING_DISTANCE } from "../../../src/shared/object/util/petListenerUtil";
import PhysicsObjectUtil from "../../../src/shared/physics/util/physicsObjectUtil";
import Room from "../../../src/shared/room/types/room";
import RoomFile from "../../../src/shared/room/types/roomFile";
import Vec3 from "../../../src/shared/math/types/vec3";
import { createEditingUser } from "../helpers/mockUser";
import { createRoom } from "../helpers/selectionHarness";

const ROOM_ID = "a-hub";
const NPC_ID = "a-helper";
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
const UP: Vec3 = {x: 0, y: 1, z: 0};
const HOME: Vec3 = {x: 10, y: 0, z: 10};
const AWAY: Vec3 = {x: 13, y: 0, z: 14};

const user = createEditingUser();
let room: Room;
// Where the helper's body has been put, in turn.
let bodyAt: Vec3[];

function transformTo(pos: Vec3): ObjectTransform
{
    return new ObjectTransform({...pos}, {...UP}, {x: 1, y: 1, z: 1});
}

// Whether the helper's collider is near a floor point, as whatever looks for what is near asks (see
// PlayerProximityDetectionUpdater).
function colliderIsNear(point: Vec3): boolean
{
    return PhysicsObjectUtil.getObjectsIn2DDist(ROOM_ID, point.x, point.z, 0.5)[NPC_ID] != undefined;
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    room = createRoom(ROOM_ID);
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getUser as Mock).mockReturnValue(user);
    (App.whenInRoom as Mock).mockImplementation(async (roomID: string) => App.getCurrentRoom()?.id == roomID);

    // A helper, as the room keeps it, and the body its game object draws.
    expect(ObjectUpdateUtil.addObject(user, room, new AddObjectSignal(ROOM_ID, user.id, user.userName, NPC_TYPE_INDEX,
        NPC_ID, transformTo(HOME), {}), false)).toBe(true);
    bodyAt = [];
    const body = {
        params: room.objectById[NPC_ID],
        components: {},
        setObjectTransform: (pos: Vec3) => { bodyAt.push({...pos}); },
        onSetMetadata: () => {},
    } as unknown as GameObject;
    vi.spyOn(ClientObjectManager, "getObjectById").mockImplementation(
        (objectId: string) => (objectId == NPC_ID) ? body : undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("an object added just as the room was sent", () => {
    it("is taken once, the room having held it already", async () => {
        const add = vi.spyOn(ClientObjectManager, "addObject");
        await ClientObjectManager.onAddObjectSignalReceived(new AddObjectSignal(ROOM_ID, user.id, user.userName,
            NPC_TYPE_INDEX, NPC_ID, transformTo(HOME), {}));
        expect(add).not.toHaveBeenCalled();
    });
});

describe("a helper's moves in a browser", () => {
    it("carry its body and collider when only shown, and leave the room's copy of it at home, as a room file saves it",
        async () => {
        await ClientObjectManager.onSetObjectTransformSignalReceived(
            new SetObjectTransformSignal(ROOM_ID, NPC_ID, transformTo(AWAY), true, true));
        expect(bodyAt).toEqual([AWAY]);
        expect(colliderIsNear(AWAY)).toBe(true);
        expect(colliderIsNear(HOME)).toBe(false);
        expect(room.objectById[NPC_ID].transform.pos).toEqual(HOME);
        expect(RoomFile.fromRoom(room).objectGroup.objectById[NPC_ID].transform.pos).toEqual(HOME);

        // An admin's move of it, which the room keeps, moves its home.
        await ClientObjectManager.onSetObjectTransformSignalReceived(
            new SetObjectTransformSignal(ROOM_ID, NPC_ID, transformTo(AWAY), true));
        expect(room.objectById[NPC_ID].transform.pos).toEqual(AWAY);
    });

    it("tell of an admin's move of it as someone else's placement, and of none of its own steps", async () => {
        const placed: [string, boolean][] = [];
        objectPlacedObservable.addListener("test", ({object, own}) => { placed.push([object.objectId, own]); });
        await ClientObjectManager.onSetObjectTransformSignalReceived(
            new SetObjectTransformSignal(ROOM_ID, NPC_ID, transformTo(AWAY), true, true));
        expect(placed).toEqual([]);
        await ClientObjectManager.onSetObjectTransformSignalReceived(
            new SetObjectTransformSignal(ROOM_ID, NPC_ID, transformTo(AWAY), true));
        expect(placed).toEqual([[NPC_ID, false]]);

        // Nor is a player moved outside physics, which is none of the room's own.
        expect(ObjectUpdateUtil.addObject(user, room, new AddObjectSignal(ROOM_ID, user.id, user.userName,
            ObjectTypeConfigMap.getIndexByType("Player"), "a-player", transformTo(HOME), {}), false)).toBe(true);
        await ClientObjectManager.onSetObjectTransformSignalReceived(
            new SetObjectTransformSignal(ROOM_ID, "a-player", transformTo(AWAY), true));
        expect(placed).toEqual([[NPC_ID, false]]);
        objectPlacedObservable.removeListener("test");
    });

    it("leave it where the browser guesses who will answer a line from, as the server picks them: the helper the user "
        + "faces, unless another player is in front of it or it is out of the view of their window, and a pet in front of "
        + "either as well", () => {
        // The user stands facing north, one helper at home ahead of them but shown off to their right, the other the
        // other way round.
        const me = {x: 10, y: 0, z: 20};
        const ahead = {x: 10, y: 0, z: 15};
        const right = {x: 16, y: 0, z: 20};
        const thinking: string[] = [];
        const bodies: {[objectId: string]: GameObject} = {};
        for (const [objectId, home, shownAt] of [["ahead-at-home", ahead, right], ["right-at-home", right, ahead]] as
            [string, Vec3, Vec3][])
        {
            expect(ObjectUpdateUtil.addObject(user, room, new AddObjectSignal(ROOM_ID, user.id, user.userName,
                NPC_TYPE_INDEX, objectId, transformTo(home), {}), false)).toBe(true);
            bodies[objectId] = Object.assign(Object.create(NpcGameObject.prototype), {
                params: room.objectById[objectId],
                obj: {position: {...shownAt}},
                components: {speechBubble: {expectThinking: () => thinking.push(objectId)}},
            });
        }
        vi.spyOn(ClientObjectManager, "getObjectById").mockImplementation((objectId: string) => bodies[objectId]);
        // A player's transform points behind it (see PlayerController).
        let turnedLeft = 0;
        vi.spyOn(ClientObjectManager, "getMyPlayer").mockReturnValue({
            params: new AddObjectSignal(ROOM_ID, user.id, user.userName, ObjectTypeConfigMap.getIndexByType("Player"),
                "me", transformTo(me), {}),
            position: new THREE.Vector3(me.x, me.y + 0.5 * PLAYER_HEIGHT, me.z),
            get direction() {
                return new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(turnedLeft));
            },
        } as unknown as GameObject);

        HelperThinkingUtil.expectAnswerTo("hello?");
        expect(thinking).toEqual(["right-at-home"]);

        // Turned so far to the left, away from both.
        const toldView = viewDegreesObservable.peek();
        turnedLeft = 40;
        for (const [view, thinks] of [[turnedLeft - 2, false], [turnedLeft + 2, true]] as [number, boolean][])
        {
            thinking.length = 0;
            viewDegreesObservable.set(view);
            HelperThinkingUtil.expectAnswerTo("hello?");
            expect(thinking, `${view}`).toEqual(thinks ? ["right-at-home"] : []);
        }
        viewDegreesObservable.set(toldView);
        turnedLeft = 0;
        thinking.length = 0;

        const standing = (z: number) => new ObjectTransform({x: me.x, y: 0.5 * PLAYER_HEIGHT, z}, {x: 0, y: 0, z: 1},
            {x: 1, y: 1, z: 1});
        for (const [objectId, z] of [["me", me.z], ["someone", me.z - 0.5 * FACED_PLAYER_DISTANCE]] as [string, number][])
        {
            room.objectById[objectId] = new AddObjectSignal(ROOM_ID, objectId, objectId,
                ObjectTypeConfigMap.getIndexByType("Player"), objectId, standing(z), {});
        }
        HelperThinkingUtil.expectAnswerTo("hello?");
        expect(thinking).toEqual([]);

        // A pet right in front of them, with the other player there and without.
        const petFeet = {x: me.x, y: 0, z: me.z - 0.5 * Math.min(PET_HEARING_DISTANCE, FACED_PLAYER_DISTANCE)};
        room.objectById["a-pet"] = new AddObjectSignal(ROOM_ID, "an-owner", "An Owner",
            ObjectTypeConfigMap.getIndexByType("Pet"), "a-pet", new ObjectTransform(PetBodyUtil.getStandingPos(petFeet),
                PetBodyUtil.getDir(0), {x: 1, y: 1, z: 1}), {});
        bodies["a-pet"] = {params: room.objectById["a-pet"], components: {speechBubble: {
            expectThinking: () => thinking.push("a-pet")}}} as unknown as GameObject;
        HelperThinkingUtil.expectAnswerTo("hello?");
        expect(thinking).toEqual(["a-pet"]);
        delete room.objectById["someone"];
        thinking.length = 0;
        HelperThinkingUtil.expectAnswerTo("hello?");
        expect(thinking).toEqual(["a-pet", "right-at-home"]);
    });
});

describe("a helper's name in a browser", () => {
    it("is its name alone, with no mark of an AI: what is printed on its body says so", () => {
        const npc = Object.assign(Object.create(NpcGameObject.prototype), {params: new AddObjectSignal(ROOM_ID, user.id,
            user.userName, NPC_TYPE_INDEX, "named", transformTo(HOME),
            {[ObjectMetadataKeyEnumMap.Label]: new EncodableByteString("Mira")})}) as NpcGameObject;
        expect(npc.getSpeakerName()).toBe("Mira");
    });
});

describe("someone else's change to an object, in a browser", () => {
    it("is told of as theirs, and none of what a helper shows of what it is doing is", async () => {
        const changed: [string, string, boolean][] = [];
        objectEditObservable.addListener("test", ({kind, object, own}) => { changed.push([kind, object.objectId, own]); });
        for (const [key, value] of [[ObjectMetadataKeyEnumMap.Facing, NpcFacingUtil.encode(90)],
            [ObjectMetadataKeyEnumMap.SentMessage, "Hello!"],
            [ObjectMetadataKeyEnumMap.Activity, SpeakerActivityEnumMap.Typing]] as [number, string][])
        {
            await ClientObjectManager.onSetObjectMetadataSignalReceived(new SetObjectMetadataSignal(ROOM_ID, NPC_ID, key,
                value));
        }
        expect(changed).toEqual([]);
        await ClientObjectManager.onSetObjectMetadataSignalReceived(new SetObjectMetadataSignal(ROOM_ID, NPC_ID,
            ObjectMetadataKeyEnumMap.Tags, "guide"));
        expect(changed).toEqual([["change", NPC_ID, false]]);
        objectEditObservable.removeListener("test");
    });

    it("is none of what the server says of a cannon as it plays it, but its turning to scrap is one, which whoever " +
        "has it selected hears of too, as of a switch thrown", async () => {
        const CANNON_ID = "a-cannon";
        const STATE_KEY = ObjectMetadataKeyEnumMap.CannonState;
        expect(ObjectUpdateUtil.addObject(user, room, new AddObjectSignal(ROOM_ID, user.id, user.userName,
            ObjectTypeConfigMap.getIndexByType("Cannon"), CANNON_ID, transformTo({x: 20.5, y: 0, z: 20.5}), {}), false))
            .toBe(true);
        const cannon = {params: room.objectById[CANNON_ID], components: {}, setObjectTransform: () => {},
            onSetMetadata: () => {}} as unknown as GameObject;
        vi.mocked(ClientObjectManager.getObjectById).mockImplementation(
            (objectId: string) => (objectId == CANNON_ID) ? cannon : undefined);
        // Selected, with what hears of a selection stood in for.
        vi.spyOn(objectSelectionObservable, "peek").mockReturnValue({gameObject: cannon} as unknown as ObjectSelection);
        const announced = vi.spyOn(objectSelectionObservable, "notify").mockImplementation(() => {});
        const changed: [string, string, boolean][] = [];
        objectEditObservable.addListener("test", ({kind, object, own}) => { changed.push([kind, object.objectId, own]); });
        const told = (value: string) => ClientObjectManager.onSetObjectMetadataSignalReceived(
            new SetObjectMetadataSignal(ROOM_ID, CANNON_ID, STATE_KEY, value));
        const state = CannonStateUtil.decode("");

        await told(CannonStateUtil.encode({...state, phase: CannonPhaseEnumMap.Aiming, aim: {yaw: 1, pitch: 0.2}}));
        await told(CannonStateUtil.encode({...state, phase: CannonPhaseEnumMap.Waiting, ballsLeft: 0}));
        expect(changed).toEqual([]);
        expect(announced).not.toHaveBeenCalled();

        await told(CannonStateUtil.encodeSwitch(false));
        expect(changed).toEqual([["change", CANNON_ID, false]]);
        expect(announced).toHaveBeenCalledTimes(1);

        await told(CannonStateUtil.encode({...state, phase: CannonPhaseEnumMap.Scrap, ballsLeft: 0}));
        expect(CannonStateUtil.isScrap(room.objectById[CANNON_ID])).toBe(true);
        expect(changed).toEqual([["change", CANNON_ID, false], ["change", CANNON_ID, false]]);
        expect(announced).toHaveBeenCalledTimes(2);
        objectEditObservable.removeListener("test");
    });
});

describe("what is said of a room in a browser", () => {
    it("reaches the room once it has loaded, in the order said, and nothing said of another room reaches it",
        async () => {
        let loaded = () => {};
        const loading = new Promise<void>(resolve => { loaded = resolve; });
        (App.whenInRoom as Mock).mockImplementation(
            (roomID: string) => loading.then(() => App.getCurrentRoom()?.id == roomID));
        const facing = (roomID: string, degrees: number) => ClientObjectManager.onSetObjectMetadataSignalReceived(
            new SetObjectMetadataSignal(roomID, NPC_ID, ObjectMetadataKeyEnumMap.Facing, NpcFacingUtil.encode(degrees)));

        const received = [facing(ROOM_ID, 90), facing(ROOM_ID, 180), facing(ROOM_ID, 270), facing("another-room", 45)];
        await new Promise(resolve => setImmediate(resolve));
        expect(room.objectById[NPC_ID].metadata[ObjectMetadataKeyEnumMap.Facing]).toBeUndefined();

        loaded();
        await Promise.all(received);
        expect(room.objectById[NPC_ID].metadata[ObjectMetadataKeyEnumMap.Facing].str).toBe("270");
    });
});

describe("a dollar bill collected, in a browser", () => {
    const BILL_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(DollarBillObjectTypeConfig.objectType);
    const DOLLAR = InventoryItemTypeEnumMap.Dollar;
    const SOMEONE_ELSE = "someone-else";
    const FRAME = 1 / 60;
    const ABSORB_FRAMES = Math.round(ABSORB_SECONDS / FRAME);
    const EYES: Vec3 = {x: 10, y: 2, z: 20};
    // Where the bill makes for, the page in a test having no count on it.
    const COUNT = COUNT_CORNER;
    const QUAD_CORNERS = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]];

    const camera = GraphicsManager.getCamera() as THREE.PerspectiveCamera;
    // What the bill draws itself with: each instance it holds, by mesh, and the matrix it last wrote of it.
    let drawn: Map<string, THREE.Matrix4>;
    let nextInstanceId: number;
    let plusShownFor: AddObjectSignal[];
    let gains: string[];
    let somebody: GameObject;

    beforeEach(() => {
        drawn = new Map();
        nextInstanceId = 0;
        plusShownFor = [];
        gains = [];
        somebody = {obj: new THREE.Object3D()} as unknown as GameObject;
        vi.stubGlobal("document", {getElementById: () => null});
        vi.spyOn(ClientObjectManager, "getPlayerOfUser").mockReturnValue(somebody);
        vi.spyOn(InstancedMeshGraphics, "loadInstancedMesh").mockResolvedValue(undefined as never);
        vi.spyOn(TextureFactory, "loadStaticImageTexture").mockResolvedValue(new THREE.Texture());
        vi.spyOn(MeshFactory, "stopRaycasting").mockImplementation(() => {});
        vi.spyOn(InstancedMeshGraphics.prototype, "updateInstanceTextureRect").mockImplementation(() => {});
        vi.spyOn(InstancedMeshGraphics.prototype, "rentInstanceFromPool").mockImplementation((meshId: string) => {
            drawn.set(`${meshId}#${nextInstanceId}`, new THREE.Matrix4());
            return nextInstanceId++;
        });
        vi.spyOn(InstancedMeshGraphics.prototype, "returnInstanceToPool").mockImplementation(
            (meshId: string, instanceId: number) => { drawn.delete(`${meshId}#${instanceId}`); });
        vi.spyOn(InstancedMeshGraphics.prototype, "updateInstanceMatrix").mockImplementation(
            (meshId: string, instanceId: number, matrix: THREE.Matrix4) => { drawn.set(`${meshId}#${instanceId}`, matrix.clone()); });

        camera.position.set(EYES.x, EYES.y, EYES.z);
        camera.lookAt(EYES.x, EYES.y, 0);
        camera.updateWorldMatrix(true, false);
        objectCollectedObservable.addListener("test", object => { plusShownFor.push(object); });
        inventoryGainObservable.addListener("test", item => { gains.push(item); });
    });

    afterEach(() => {
        DollarBillGameObject.landFlying();
        objectCollectedObservable.removeListener("test");
        inventoryGainObservable.removeListener("test");
        inventoryObservable.set({});
        dollarsInFlightObservable.set(0);
        vi.unstubAllGlobals();
    });

    async function spawnBill(objectId: string, pos: Vec3): Promise<DollarBillGameObject>
    {
        const bill = new DollarBillGameObject(new AddObjectSignal(ROOM_ID, "", "", BILL_TYPE_INDEX, objectId,
            transformTo(pos), {}));
        await bill.onSpawn();
        // Until it has unfolded and settled.
        bill.update(0.5);
        bill.update(0.5);
        return bill;
    }

    async function collect(bill: DollarBillGameObject, collectorUserID: string): Promise<void>
    {
        vi.spyOn(ClientObjectManager, "getObjectById").mockReturnValue(bill);
        await ClientObjectManager.onObjectCollectedSignalReceived(new ObjectCollectedSignal(ROOM_ID, bill.params.objectId,
            collectorUserID));
        await bill.onDespawn();
    }

    function runFrames(numFrames: number): void
    {
        for (let i = 0; i < numFrames; ++i)
            DollarBillGameObject.updateFlying(FRAME);
    }

    function meshesDrawnOn(): Set<string>
    {
        return new Set([...drawn.keys()].map(key => key.split("#")[0]));
    }

    function cornersOnScreen(): THREE.Vector3[]
    {
        return [...drawn.values()].flatMap(matrix => QUAD_CORNERS.map(([x, y]) =>
            new THREE.Vector3(x, y, 0).applyMatrix4(matrix).project(camera)));
    }

    function middleOnScreen(): {x: number, y: number}
    {
        const corners = cornersOnScreen();
        return {x: corners.reduce((sum, {x}) => sum + x, 0) / corners.length,
            y: corners.reduce((sum, {y}) => sum + y, 0) / corners.length};
    }

    it("sets off to the count of whoever collected it looking just as it did where it lay, however it lay", async () => {
        await fc.assert(fc.asyncProperty(fc.integer({min: 34, max: 50}), fc.integer({min: -30, max: 30}), fc.integer({min: 0, max: 1000}),
            async (ahead, aside, id) => {
            const bill = await spawnBill(`bill-${id}`, {x: EYES.x + aside / 10, y: 0.2, z: EYES.z - ahead / 10});
            const lying = cornersOnScreen();
            const roomMesh = meshesDrawnOn();

            await collect(bill, user.id);
            DollarBillGameObject.updateFlying(0);

            const flying = cornersOnScreen();
            expect(flying).toHaveLength(lying.length);
            flying.forEach((corner, i) => {
                expect(corner.x).toBeCloseTo(lying[i].x, 5);
                expect(corner.y).toBeCloseTo(lying[i].y, 5);
            });
            expect([...meshesDrawnOn()].some(mesh => roomMesh.has(mesh))).toBe(false);
            DollarBillGameObject.landFlying();
        }), {numRuns: 40});
    });

    it("sets off the same in the middle of a gust", async () => {
        const bill = await spawnBill("a-bill", {x: 10, y: 0.2, z: 16});
        bill.followPath([{pos: {x: 10, y: 0.2, z: 16}, speed: 2}, {pos: {x: 12, y: 1, z: 16}, speed: 2}]);
        for (let i = 0; i < 10; ++i)
            bill.update(FRAME);
        const inTheAir = cornersOnScreen();

        await collect(bill, user.id);
        DollarBillGameObject.updateFlying(0);

        cornersOnScreen().forEach((corner, i) => {
            expect(corner.x).toBeCloseTo(inTheAir[i].x, 5);
            expect(corner.y).toBeCloseTo(inTheAir[i].y, 5);
        });
    });

    it("flies straight to the count, nearer every frame and past no body, and counts only as it arrives", async () => {
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: 3}));
        const bill = await spawnBill("a-bill", {x: 11, y: 0.2, z: 16});

        await collect(bill, user.id);
        expect(ClientInventoryManager.getDollarsShown()).toBe(2);

        let farthest = Number.POSITIVE_INFINITY, frames = 0;
        for (; drawn.size > 0 && frames < 200; ++frames)
        {
            runFrames(1);
            if (drawn.size == 0)
                break;
            const {x, y} = middleOnScreen();
            const away = Math.hypot(x - COUNT.x, y - COUNT.y);
            expect(away).toBeLessThan(farthest);
            farthest = away;
            expect(gains).toEqual([]);
        }
        expect(farthest).toBeLessThan(0.1);
        // No longer than the flight takes, give or take a frame.
        expect(frames * FRAME).toBeLessThan(COUNT_FLIGHT_SECONDS + FRAME);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);
        expect(gains).toEqual([DOLLAR]);
        expect(plusShownFor).toEqual([]);
    });

    it("comes in over the edge of the screen from under the view, one at the user's feet not being in it", async () => {
        const bill = await spawnBill("a-bill", {x: EYES.x, y: 0.2, z: EYES.z - 1});
        await collect(bill, user.id);
        runFrames(1);
        const {x, y} = middleOnScreen();
        expect(y).toBeLessThan(-1);
        expect(Math.abs(x)).toBeLessThan(0.1);
    });

    it("is drawn into the body of anyone else who collects it, wherever they have gone, and says what it was worth there", async () => {
        somebody.obj.position.set(13, 1.25, 16);
        const bill = await spawnBill("a-bill", {x: 10, y: 0.2, z: 12});
        const roomMesh = meshesDrawnOn();

        await collect(bill, SOMEONE_ELSE);
        expect(dollarsInFlightObservable.peek()).toBe(0);
        // Two thirds of the way in, and then twice that long.
        const partway = Math.floor(2 * ABSORB_FRAMES / 3);
        for (let i = 0; i < partway; ++i)
        {
            somebody.obj.position.x -= 0.05;
            runFrames(1);
        }
        expect(meshesDrawnOn()).toEqual(roomMesh);
        expect(plusShownFor).toEqual([]);

        runFrames(partway);
        expect(plusShownFor).toHaveLength(1);
        expect(plusShownFor[0].transform.pos).toEqual({x: somebody.obj.position.x, y: somebody.obj.position.y, z: somebody.obj.position.z});
        expect(drawn.size).toBe(0);
        expect(gains).toEqual([]);
        expect(dollarsInFlightObservable.peek()).toBe(0);
    });

    it("shrinks away where it was if nobody knows who took it", async () => {
        vi.spyOn(ClientObjectManager, "getPlayerOfUser").mockReturnValue(undefined);
        const bill = await spawnBill("a-bill", {x: 10, y: 0.2, z: 12});
        await collect(bill, SOMEONE_ELSE);
        runFrames(Math.ceil(4 * ABSORB_FRAMES / 3));
        expect(plusShownFor).toHaveLength(1);
        expect(plusShownFor[0].transform.pos).toMatchObject({x: 10, z: 12});
        expect(drawn.size).toBe(0);
    });

    it("arrives at once as the room is left, while one on its way to someone else just goes", async () => {
        ClientInventoryManager.onInventorySignalReceived(new InventorySignal({[DOLLAR]: 1}));
        await collect(await spawnBill("mine", {x: 11, y: 0.2, z: 16}), user.id);
        await collect(await spawnBill("theirs", {x: 12, y: 0.2, z: 16}), SOMEONE_ELSE);
        expect(drawn.size).toBe(4);

        DollarBillGameObject.landFlying();
        expect(drawn.size).toBe(0);
        expect(gains).toEqual([DOLLAR]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(1);
        expect(plusShownFor).toEqual([]);
    });

    it("goes as soon as it is removed, if it was only destroyed", async () => {
        const bill = await spawnBill("a-bill", {x: 10, y: 0.2, z: 12});
        await bill.onDespawn();
        expect(drawn.size).toBe(0);
        runFrames(5);
        expect(plusShownFor).toEqual([]);
        expect(gains).toEqual([]);
    });
});

describe("what coming back, or a new guest's first multiplayer room, has earned, in a browser", () => {
    const DOLLAR = InventoryItemTypeEnumMap.Dollar;
    const rewardText = (dollars: number) => `Welcome back!\nHere's your $${dollars}\ndaily reward.`;
    const WELCOME_TEXT = `Here's your $${WELCOME_REWARD_DOLLARS}\nwelcome reward.`;
    const MARK = {targetElementId: "dollarCounter", reward: true, text: rewardText(LOGIN_REWARD_DOLLARS)};
    const FEATURE_MARK = {ftueElementCode: FTUEElementCodeEnumMap.EnterEditMode, targetElementId: "gameModeToggleSwitch", text: "Try Editing"};
    let hidden: boolean;
    let onVisibilityChange: (() => void) | undefined;
    let stages: string[];

    const receive = () => LoginRewardUtil.onLoginRewardSignalReceived(new LoginRewardSignal(LOGIN_REWARD_DOLLARS, false));
    const receiveWelcome = () =>
        LoginRewardUtil.onLoginRewardSignalReceived(new LoginRewardSignal(WELCOME_REWARD_DOLLARS, true));
    const marks = () => screenCoachMarksObservable.peek();

    beforeEach(() => {
        vi.useFakeTimers();
        hidden = false;
        onVisibilityChange = undefined;
        stages = [];
        vi.stubGlobal("document", {
            get hidden() { return hidden; },
            addEventListener: (_type: string, listener: () => void) => { onVisibilityChange = listener; },
            removeEventListener: () => { onVisibilityChange = undefined; },
        });
        inventoryObservable.set({[DOLLAR]: 3 + LOGIN_REWARD_DOLLARS});
        loginRewardStageObservable.addListener("test", stage => { stages.push(stage); });
    });

    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
        vi.unstubAllGlobals();
        loginRewardStageObservable.removeListener("test");
        inventoryObservable.set({});
        dollarsInFlightObservable.set(0);
        screenCoachMarksObservable.set([]);
    });

    it("shows the count rising under a green mark a moment after it is told, and bouncing with it", () => {
        receive();
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);

        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS - 1);
        expect(marks()).toEqual([]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);
        expect(stages).toEqual(["waiting"]);

        vi.advanceTimersByTime(1);
        expect(marks()).toEqual([MARK]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3 + LOGIN_REWARD_DOLLARS);
        expect(stages).toEqual(["waiting", "shown"]);
    });

    it(`takes the mark away after ${REWARD_MARK_DURATION_MS / 1000} seconds, leaving any other`, () => {
        screenCoachMarksObservable.set([FEATURE_MARK]);
        receive();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS + REWARD_MARK_DURATION_MS - 1);
        expect(marks()).toEqual([FEATURE_MARK, MARK]);
        expect(stages[stages.length - 1]).toBe("shown");
        vi.advanceTimersByTime(1);
        expect(marks()).toEqual([FEATURE_MARK]);
        expect(stages[stages.length - 1]).toBe("none");
    });

    it("leaves the mark alone as a feature's mark goes, being no feature's", () => {
        receive();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        screenCoachMarksObservable.change(coachMarks => coachMarks.filter(mark => mark.ftueElementCode != FEATURE_MARK.ftueElementCode));
        expect(marks()).toEqual([MARK]);
    });

    it("waits for a multiplayer room, there being no count on a single-player room's screen, however long that takes", () => {
        (App.getCurrentRoom as Mock).mockReturnValue({...room, roomType: RoomTypeEnumMap.SinglePlayer});
        receive();
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);

        (App.getCurrentRoom as Mock).mockReturnValue(room);
        roomChangedObservable.set({room} as any);
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks()).toEqual([MARK]);
    });

    it("waits out the loading screen, which would hide it", () => {
        tryStartClientProcess("roomChange", 1, 0);
        receive();
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        endClientProcess("roomChange");
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks()).toEqual([MARK]);
    });

    it("waits for a hidden page to be looked at", () => {
        hidden = true;
        receive();
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        hidden = false;
        onVisibilityChange!();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks()).toEqual([MARK]);
        expect(onVisibilityChange).toBeUndefined();
    });

    it("shows two told while it waits as one, without listening twice", () => {
        inventoryObservable.set({[DOLLAR]: 3 + 2 * LOGIN_REWARD_DOLLARS});
        hidden = true;
        receive();
        receive();
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);

        hidden = false;
        onVisibilityChange!();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(stages.filter(stage => stage == "shown")).toHaveLength(1);
        expect(marks().map(mark => mark.text)).toEqual([rewardText(2 * LOGIN_REWARD_DOLLARS)]);
    });

    it("can be told again after being shown", () => {
        receive();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS + REWARD_MARK_DURATION_MS);
        inventoryObservable.set({[DOLLAR]: 3 + 2 * LOGIN_REWARD_DOLLARS});
        receive();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(stages.filter(stage => stage == "shown")).toHaveLength(2);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3 + 2 * LOGIN_REWARD_DOLLARS);
    });

    it("calls a new guest's welcome a welcome, as it shows it the same way", () => {
        inventoryObservable.set({[DOLLAR]: WELCOME_REWARD_DOLLARS});
        receiveWelcome();
        expect(ClientInventoryManager.getDollarsShown()).toBe(0);
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks()).toEqual([{targetElementId: "dollarCounter", reward: true, text: WELCOME_TEXT}]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(WELCOME_REWARD_DOLLARS);
        vi.advanceTimersByTime(REWARD_MARK_DURATION_MS);
        expect(marks()).toEqual([]);
        expect(stages).toEqual(["waiting", "shown", "none"]);
    });

    it("tells of a welcome and a day's reward told while it waits in one mark, the count rising by both", () => {
        inventoryObservable.set({[DOLLAR]: 3 + LOGIN_REWARD_DOLLARS + WELCOME_REWARD_DOLLARS});
        hidden = true;
        receive();
        receiveWelcome();
        expect(ClientInventoryManager.getDollarsShown()).toBe(3);

        hidden = false;
        onVisibilityChange!();
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks().map(mark => mark.text)).toEqual(
            [`Here's your $${WELCOME_REWARD_DOLLARS}\nwelcome reward\nand $${LOGIN_REWARD_DOLLARS} daily reward.`]);
        expect(ClientInventoryManager.getDollarsShown()).toBe(3 + LOGIN_REWARD_DOLLARS + WELCOME_REWARD_DOLLARS);
    });
});

describe("where the user's own player arrives, in a browser", () => {
    const DOOR_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Door");

    // The user's player put down where the server puts an arrival in the room, and its controller as it sets out:
    // whether it walks the player out of a doorway, and which way.
    function arrive(): {walks: boolean, way: {x: number, z: number}}
    {
        const {pos, dir} = SpawnHotspotUtil.pickSpawnTransform(room, "");
        const obj = new THREE.Object3D();
        ObjectPoseUtil.pose(obj, false, pos, dir);
        obj.updateMatrixWorld(true);
        const controller = Object.assign(Object.create(PlayerController.prototype), {gameObject: {position: obj.position, obj},
            spawnPos: {x: 0, z: 0}, enteringDir: {x: 0, z: 0}});
        controller.beginEntering();
        return {walks: !controller.fullyEntered, way: {...controller.enteringDir}};
    }

    it("walks a player put down behind the door out into the room, the way the door faces", () => {
        const door = Object.values(room.objectById).find(obj => obj.objectTypeIndex == DOOR_TYPE_INDEX)!;
        const {walks, way} = arrive();
        expect(walks).toBe(true);
        expect(way.x).toBeCloseTo(door.transform.dir.x, 6);
        expect(way.z).toBeCloseTo(door.transform.dir.z, 6);
    });

    it("walks nowhere a player put down past blocks filling the doorway, nor one in a room with no door", () => {
        // The storey in front of the door, filled four rows deep and well to either side of it.
        for (let row = 58; row <= 61; ++row)
        {
            for (let col = 28; col <= 38; ++col)
            {
                for (let layer = 0; layer < STOREY_FLOOR_COLLISION_LAYER; ++layer)
                    room.voxelGrid.voxels[row * NUM_VOXEL_COLS + col].blockLayerMask |= 1 << layer;
            }
        }
        expect(arrive().walks).toBe(false);

        for (const obj of Object.values(room.objectById))
        {
            if (obj.objectTypeIndex == DOOR_TYPE_INDEX)
                room.objectGroup.removeObject(obj.objectId);
        }
        expect(arrive().walks).toBe(false);
    });
});

describe("someone leaving through a door, in a browser", () => {
    const PLAYER_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Player");
    const DOOR_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Door");
    const SOMEONE = "someone-else";
    const FRAME = 1 / 60;

    // Their body each time it is drawn, where it is and which way it looks, and whether it is drawn still; whether their
    // bubble is.
    let drawnAt: {pos: Vec3, facing: Vec3}[];
    let bodyDrawn: boolean;
    let bubbleShown: boolean;
    let removals: {object: AddObjectSignal, throughDoor?: boolean}[];
    let numPlayers = 0;

    beforeEach(() => {
        // The real lookup, which finds whoever has been added.
        vi.mocked(ClientObjectManager.getObjectById).mockRestore();
        drawnAt = [];
        bodyDrawn = true;
        bubbleShown = true;
        removals = [];
        objectEditObservable.addListener("test", ({kind, object, throughDoor}) => {
            if (kind == "remove")
                removals.push({object, throughDoor});
        });
    });

    afterEach(() => {
        PlayerGameObject.endWalkingIn();
        objectEditObservable.removeListener("test");
        (App.getWatchedUserID as Mock).mockReturnValue("");
    });

    function getDoor(): AddObjectSignal
    {
        return Object.values(room.objectById).find(obj => obj.objectTypeIndex == DOOR_TYPE_INDEX)!;
    }

    // Where the middle of a body is that stands `ahead` in front of the door's face and `aside` along it.
    function inFrontOf(ahead: number, aside: number): Vec3
    {
        const door = getDoor();
        const {pos, dir} = door.transform;
        return {x: pos.x + dir.x * ahead - dir.z * aside, y: DoorObjectTypeConfig.util.getFloorY(door) + 0.5 * PLAYER_HEIGHT,
            z: pos.z + dir.z * ahead + dir.x * aside};
    }

    // Someone else's player there, facing the door, with its body and bubble reduced to how they are drawn.
    async function someoneAt(pos: Vec3, metadata: ObjectMetadata = {}): Promise<PlayerGameObject>
    {
        const {dir} = getDoor().transform;
        const params = new AddObjectSignal(ROOM_ID, SOMEONE, "Someone", PLAYER_TYPE_INDEX, `player-${++numPlayers}`,
            new ObjectTransform({...pos}, {...dir}, {x: 1, y: 1, z: 1}), metadata);
        const player = Object.assign(Object.create(PlayerGameObject.prototype), {params, obj: new THREE.Object3D(),
            visualObj: new THREE.Object3D(), config: ObjectTypeConfigMap.getConfigByIndex(PLAYER_TYPE_INDEX),
            ghostMode: AdminPrefsUtil.getObjectPrefs(params).ghostMode, tooCloseToCamera: false}) as PlayerGameObject;
        const composer = {
            update: () => {
                const facing = player.obj.getWorldDirection(new THREE.Vector3()).negate();
                drawnAt.push({pos: {...player.obj.position}, facing: {x: facing.x, y: facing.y, z: facing.z}});
            },
            onDespawn: async () => { bodyDrawn = false; },
            setHidden: () => {},
            setHiddenFromCamera: () => {},
        };
        const bubble = {onDespawn: async () => { bubbleShown = false; }, setHidden: () => {}};
        Object.assign(player, {components: {instancedMeshComposer: composer, speechBubble: bubble},
            instancedMeshComposer: composer, speechBubble: bubble});
        ObjectPoseUtil.pose(player.obj, false, pos, dir);
        expect(await ClientObjectManager.addObject(player, false)).toBe(true);
        return player;
    }

    async function leave(player: PlayerGameObject, exitDoorId: string): Promise<void>
    {
        await ClientObjectManager.onRemoveObjectSignalReceived(new RemoveObjectSignal(ROOM_ID, player.params.objectId,
            exitDoorId));
    }

    // How far a point is off the walk into the door from where the body set out.
    function offWalk(pos: Vec3, walk: Vec3[]): number
    {
        let nearest = Infinity;
        for (let i = 1; i < walk.length; ++i)
        {
            const from = new THREE.Vector3(walk[i - 1].x, walk[i - 1].y, walk[i - 1].z);
            const to = new THREE.Vector3(walk[i].x, walk[i].y, walk[i].z);
            nearest = Math.min(nearest, new THREE.Line3(from, to)
                .closestPointToPoint(new THREE.Vector3(pos.x, pos.y, pos.z), true, new THREE.Vector3())
                .distanceTo(new THREE.Vector3(pos.x, pos.y, pos.z)));
        }
        return nearest;
    }

    it("walks their body into the door, facing the way it goes, and takes it away once behind it, the rest of them " +
        "going at once", async () => {
        const door = getDoor();
        const from = inFrontOf(2.5, 1);
        const player = await someoneAt(from);
        const objectId = player.params.objectId;

        await leave(player, door.objectId);

        expect(room.objectById[objectId]).toBeUndefined();
        expect(PhysicsManager.hasObject(ROOM_ID, objectId)).toBe(false);
        expect(ClientObjectManager.getObjectById(objectId)).toBeUndefined();
        expect(bubbleShown).toBe(false);
        expect(bodyDrawn).toBe(true);
        expect(removals).toEqual([{object: player.params, throughDoor: true}]);

        const walk = DoorEntranceUtil.getWalkIn(door, from);
        let frames = 0;
        for (; bodyDrawn && frames < 600; ++frames)
            PlayerGameObject.updateWalkingIn(FRAME);

        // As long as the walk takes, give or take a frame, and on it all the way.
        const seconds = ObjectPathUtil.getSeconds(walk, from);
        expect(frames * FRAME).toBeGreaterThanOrEqual(seconds - 1e-9);
        expect(frames * FRAME).toBeLessThan(seconds + FRAME);
        const path = [from, ...walk.map(({pos}) => pos)];
        for (const {pos} of drawnAt)
            expect(offWalk(pos, path), JSON.stringify(pos)).toBeLessThan(1e-6);

        // Along the first stretch once turned, and into the door at the last.
        const firstWay = new THREE.Vector3(path[1].x - from.x, 0, path[1].z - from.z).normalize();
        const halfway = drawnAt[Math.floor(0.5 * Math.hypot(path[1].x - from.x, path[1].z - from.z) / (walk[0].speed * FRAME))];
        expect(firstWay.dot(new THREE.Vector3(halfway.facing.x, 0, halfway.facing.z))).toBeGreaterThan(0.9999);
        const {facing} = drawnAt[drawnAt.length - 1];
        expect(facing.x).toBeCloseTo(-door.transform.dir.x, 4);
        expect(facing.z).toBeCloseTo(-door.transform.dir.z, 4);
    });

    it("takes away at once, body and all, someone who goes any other way, a ghost, and the one whose eyes the camera is " +
        "at", async () => {
        const door = getDoor();
        const ghostly = {[ObjectMetadataKeyEnumMap.AdminPrefs]: new EncodableByteString(AdminPrefsUtil.encode({ghostMode: true}))};
        const leavings: [PlayerGameObject, string][] = [
            [await someoneAt(inFrontOf(1, 0)), ""],
            [await someoneAt(inFrontOf(1, 0)), "no-such-door"],
            [await someoneAt(inFrontOf(1, 0), ghostly), door.objectId],
        ];
        for (const [player, exitDoorId] of leavings)
        {
            await leave(player, exitDoorId);
            expect(bodyDrawn, exitDoorId).toBe(false);
            bodyDrawn = true;
        }
        (App.getWatchedUserID as Mock).mockReturnValue(SOMEONE);
        await leave(await someoneAt(inFrontOf(1, 0)), door.objectId);
        expect(bodyDrawn).toBe(false);

        expect(removals.map(({throughDoor}) => throughDoor)).toEqual([false, false, false, false]);
        PlayerGameObject.updateWalkingIn(FRAME);
        expect(drawnAt).toEqual([]);
    });

    it("takes away at once a body still walking in as the room is left", async () => {
        const door = getDoor();
        await leave(await someoneAt(inFrontOf(2, 0)), door.objectId);
        PlayerGameObject.updateWalkingIn(FRAME);
        expect(bodyDrawn).toBe(true);

        PlayerGameObject.endWalkingIn();
        expect(bodyDrawn).toBe(false);
        const numDrawn = drawnAt.length;
        PlayerGameObject.updateWalkingIn(FRAME);
        expect(drawnAt).toHaveLength(numDrawn);
    });
});
