/** What a browser does with what the server says of the room it is in (see ClientObjectManager). */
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
        getFrameTime: vi.fn(),
    },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: { emitSetObjectTransformSignal: vi.fn() } }));

import * as THREE from "three";
import App from "../../../src/client/app";
import ClientInventoryManager from "../../../src/client/inventory/clientInventoryManager";
import LoginRewardUtil, { SHOW_DELAY_MS as REWARD_SHOW_DELAY_MS } from "../../../src/client/inventory/util/loginRewardUtil";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import PlayerGameObject from "../../../src/client/object/types/gameObject/playerGameObject";
import { dollarsInFlightObservable, loginRewardStageObservable, inventoryObservable, numOpenPopupsObservable, objectEditObservable,
    roomChangedObservable, screenCoachMarksObservable } from "../../../src/client/system/clientObservables";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import LoginRewardSignal from "../../../src/shared/inventory/types/loginRewardSignal";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { LOGIN_REWARD_DOLLARS, NUM_VOXEL_COLS, STOREY_FLOOR_COLLISION_LAYER } from "../../../src/shared/system/sharedConstants";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import InstancedMeshComposer from "../../../src/client/object/components/instancedMeshComposer";
import InstancedMeshGraphics from "../../../src/client/object/components/instancedMeshGraphics";
import PeriodicTransformEmitter from "../../../src/client/object/components/periodicTransformEmitter";
import PeriodicTransformReceiver from "../../../src/client/object/components/periodicTransformReceiver";
import PlayerController from "../../../src/client/object/components/playerController";
import ObjectPoseUtil from "../../../src/client/object/util/objectPoseUtil";
import SpawnHotspotUtil from "../../../src/server/room/util/spawnHotspotUtil";
import DoorObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import "../../../src/shared/graphics/mesh/composition/instancedMeshCompositionBuilderMapDependencies";
import { PLAYER_HEAD_MAX_TILT }
    from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import { ObjectMetadata } from "../../../src/shared/object/types/objectMetadata";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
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

describe("an object that goes while it is still spawning, in a browser", () => {
    it("keeps none of the instances it is drawn with", async () => {
        // The first of its kind on the page, whose meshes are still loading.
        let loaded = () => {};
        const loading = new Promise<void>(resolve => { loaded = resolve; });
        vi.spyOn(InstancedMeshGraphics, "loadInstancedMesh").mockReturnValue(loading);
        const rented: number[] = [];
        const returned: number[] = [];
        const graphics = InstancedMeshGraphics.prototype;
        vi.spyOn(graphics, "rentInstanceFromPool").mockImplementation(() => rented.push(rented.length) - 1);
        vi.spyOn(graphics, "returnInstanceToPool").mockImplementation((_meshId, instanceId) => { returned.push(instanceId); });
        vi.spyOn(graphics, "updateInstanceTransform").mockImplementation(() => {});

        const doings = ["removed", "left-behind"].map(objectId => ClientObjectManager.onAddObjectSignalReceived(
            new AddObjectSignal(ROOM_ID, user.id, user.userName, ObjectTypeConfigMap.getIndexByType("Mirror"), objectId,
                transformTo(HOME), {})));
        await new Promise(resolve => setImmediate(resolve));
        expect(Object.keys(room.objectById)).toEqual(expect.arrayContaining(["removed", "left-behind"]));
        doings.push(ClientObjectManager.onRemoveObjectSignalReceived(new RemoveObjectSignal(ROOM_ID, "removed")));
        await new Promise(resolve => setImmediate(resolve));
        doings.push(ClientObjectManager.unload());
        loaded();
        await Promise.all(doings);

        expect(Object.keys(room.objectById)).not.toEqual(expect.arrayContaining(["left-behind"]));
        expect(returned.sort()).toEqual(rented);
    });
});

describe("someone reloading their page, in a browser", () => {
    it("is found by their new player, though the old one goes only once it has come in", async () => {
        const [last, next] = ["last", "next"].map(objectId => ({
            params: new AddObjectSignal(ROOM_ID, "visitor", "Visitor", ObjectTypeConfigMap.getIndexByType("Player"),
                objectId, transformTo(HOME), {}),
            components: {}, onSpawn: async () => {}, onDespawn: async () => {},
        }) as unknown as GameObject);
        await ClientObjectManager.addObject(last, false);
        await ClientObjectManager.addObject(next, false);
        await ClientObjectManager.removeObject("last", false);
        expect(ClientObjectManager.getPlayerOfUser("visitor")).toBe(next);

        await ClientObjectManager.removeObject("next", false);
        expect(ClientObjectManager.getPlayerOfUser("visitor")).toBeUndefined();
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
});

describe("how far down a player looks", () => {
    it("is told with the way they face, and tilts their head alone in another's browser", () => {
        const PITCH = -0.5 * PLAYER_HEAD_MAX_TILT;
        const BEHIND = new THREE.Vector3(-0.6, 0, 0.8);
        const typeIndex = ObjectTypeConfigMap.getIndexByType("Player");
        const params = new AddObjectSignal(ROOM_ID, "visitor", "Visitor", typeIndex, "their-player",
            new ObjectTransform({...HOME}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}), {});

        // As their own browser tells it, and as it comes over the wire.
        new PeriodicTransformEmitter({params, config: ObjectTypeConfigMap.getConfigByIndex(typeIndex), isMine: () => true,
            position: new THREE.Vector3(HOME.x, HOME.y, HOME.z), direction: BEHIND,
            getGazePitch: () => PITCH} as unknown as GameObject, {}).syncNow();
        const bytes = new Uint8Array(64);
        vi.mocked(SocketsClient.emitSetObjectTransformSignal).mock.lastCall![0].transform.encode(new BufferState(bytes, 0));
        const told = ObjectTransform.decode(new BufferState(bytes, 0)) as ObjectTransform;

        const player = new PlayerGameObject(params);
        const composer = player.components.instancedMeshComposer as InstancedMeshComposer;
        composer.onSetMetadata(ObjectMetadataKeyEnumMap.InstancedMeshComposition, "");
        const parts = composer.getParts();
        const rest = parts.map(({offset}) => ({...offset}));
        const receiver = player.components.periodicTransformReceiver as PeriodicTransformReceiver;
        receiver.setObjectTransform(told);
        (App.getFrameTime as Mock).mockReturnValue(Infinity);
        receiver.update(0);

        // The body is upright, turned as told, and nothing of its lower half has moved.
        expect(player.direction.distanceTo(BEHIND)).toBeLessThan(0.001);
        expect(parts.filter((_, i) => rest[i].y < 0).map(({offset}) => offset)).toEqual(rest.filter(({y}) => y < 0));
        // The top of the head leans forward, which is -z in the body's own frame.
        const top = rest.reduce((highest, {y}, i) => (y > rest[highest].y) ? i : highest, 0);
        expect(parts[top].offset.z).toBeLessThan(rest[top].z);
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

        // A move that physics makes, as a player's, may be the last they make for a while.
        const move = new SetObjectTransformSignal(ROOM_ID, NPC_ID, transformTo(AWAY), false);

        const received = [facing(ROOM_ID, 90), facing(ROOM_ID, 180), facing(ROOM_ID, 270), facing("another-room", 45),
            ClientObjectManager.onSetObjectTransformSignalReceived(move)];
        await new Promise(resolve => setImmediate(resolve));
        expect(room.objectById[NPC_ID].metadata[ObjectMetadataKeyEnumMap.Facing]).toBeUndefined();
        expect(bodyAt).toEqual([]);

        loaded();
        await Promise.all(received);
        expect(room.objectById[NPC_ID].metadata[ObjectMetadataKeyEnumMap.Facing].str).toBe("270");
        expect(bodyAt).toEqual([AWAY]);
    });
});

describe("what coming back, or a new guest's first multiplayer room, has earned, in a browser", () => {
    const DOLLAR = InventoryItemTypeEnumMap.Dollar;
    const rewardText = (dollars: number) => `Welcome back!\nHere's your $${dollars}\ndaily reward.`;
    const MARK = {targetElementId: "dollarCounter", reward: true, text: rewardText(LOGIN_REWARD_DOLLARS)};
    let hidden: boolean;
    let stages: string[];

    const receive = () => LoginRewardUtil.onLoginRewardSignalReceived(new LoginRewardSignal(LOGIN_REWARD_DOLLARS, false));
    const marks = () => screenCoachMarksObservable.peek();

    beforeEach(() => {
        vi.useFakeTimers();
        hidden = false;
        stages = [];
        vi.stubGlobal("document", {
            get hidden() { return hidden; },
            addEventListener: (_type: string, listener: () => void) => { },
            removeEventListener: () => { },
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

    it("waits for whatever popup is over the count to close", () => {
        numOpenPopupsObservable.set(1);
        receive();
        vi.advanceTimersByTime(60_000);
        expect(marks()).toEqual([]);

        numOpenPopupsObservable.set(0);
        vi.advanceTimersByTime(REWARD_SHOW_DELAY_MS);
        expect(marks()).toEqual([MARK]);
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
    let removals: {object: AddObjectSignal, throughDoor?: boolean}[];
    let numPlayers = 0;

    beforeEach(() => {
        // The real lookup, which finds whoever has been added.
        vi.mocked(ClientObjectManager.getObjectById).mockRestore();
        drawnAt = [];
        bodyDrawn = true;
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
        const bubble = {onDespawn: async () => { }, setHidden: () => {}};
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
});
