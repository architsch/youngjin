/** Single-player mode (see @docs/networking/single_player_mode.md). */
import { describe, it, expect, beforeEach, vi, Mock } from "vitest";

// Tutorial steps reach for the room and camera; stubbed so tests can place them freely.
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    // Voxel edits invalidate the light map (see LightBlockMap); a stub suffices.
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    return { default: { getCamera: () => camera, getScene: () => new THREE.Scene(),
        getLightBlockMap: () => lightBlockMap,
        setViewReferenceOffset: () => {}, setPointLightSurroundings: () => {},
        setRoomLightingPrefs: () => {} } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
    },
}));

vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getMyPlayer: vi.fn(), getObjectById: vi.fn() },
}));

// The mode's shared variables (the real manager clears them when the mode ends).
const { singlePlayerVariables } = vi.hoisted(() => ({
    singlePlayerVariables: {} as {[name: string]: any},
}));

vi.mock("../../../src/client/singlePlayer/singlePlayerManager", () => ({
    default: {
        getVariable: (name: string) => singlePlayerVariables[name],
        setVariable: (name: string, value: any) => { singlePlayerVariables[name] = value; },
    },
}));

import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomVolume from "../../../src/shared/room/types/roomVolume";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import VolumeObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import ObjectTagUtil from "../../../src/shared/object/util/objectTagUtil";
import SinglePlayerRoomUtil from "../../../src/shared/singlePlayer/util/singlePlayerRoomUtil";
import { createTestRoom } from "../helpers/roomContent";
import RoomGenerationUtil from "../../../src/shared/room/util/roomGenerationUtil";
import VoxelPathUtil from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../../src/shared/voxel/types/voxelQuadsRuntimeMemory";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import DoorObjectTypeConfig, { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import { DoorTypeEnumMap } from "../../../src/shared/object/types/doorType";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import Room from "../../../src/shared/room/types/room";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import BufferState from "../../../src/shared/networking/types/bufferState";
import SinglePlayerModeConfigMap from "../../../src/shared/singlePlayer/maps/singlePlayerModeConfigMap";
import SinglePlayerModeClientConfigMap from "../../../src/client/singlePlayer/maps/singlePlayerModeClientConfigMap";
import SinglePlayerAction from "../../../src/client/singlePlayer/types/singlePlayerAction";
import App from "../../../src/client/app";
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import FirstPersonCameraPose from "../../../src/client/object/components/helpers/player/firstPersonCameraPose";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { WALL_QUAD_DEPTH_BELOW_CAMERA }
    from "../../../src/client/singlePlayer/types/singlePlayerModeClientConfig/tutorialSinglePlayerModeClientConfig";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, HUB_ROOM_ID_KEYWORD, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, ROOM_EDITOR_SINGLE_PLAYER_MODE, SANDBOX_SINGLE_PLAYER_MODE, SINGLE_PLAYER_START_TAG, TUTORIAL_SINGLE_PLAYER_MODE, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/removeVoxelBlockSignal";
import MoveVoxelBlockSignal from "../../../src/shared/voxel/types/update/moveVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import RoomValidationUtil from "../../../src/shared/room/util/roomValidationUtil";

/** The tutorial room as its file holds it (see SinglePlayerModeConfig.roomPath). */
function loadTutorialRoom(): Room
{
    return createTestRoom(TUTORIAL_SINGLE_PLAYER_MODE, TUTORIAL_SINGLE_PLAYER_MODE, RoomTypeEnumMap.SinglePlayer);
}

/**
 * What the tutorial's steps act on in the room, found as they find it (see SinglePlayerRoomQueryUtil): the walls
 * that come down by their volumes' names, and where the player starts. `arrival` is the space they start in: how
 * far its floor runs along the row and the col of the voxel they stand on.
 */
function getTutorialLayout(room: Room): {start: {x: number, z: number}, arrival: {rowMin: number, rowMax: number,
    colMin: number, colMax: number}, wall1: RoomVolume, wall2: RoomVolume}
{
    const volume = (name: string) => VolumeObjectTypeConfig.util.getRoomVolume(
        VolumeObjectTypeConfig.util.findByName(room, name)!.transform);
    const start = SinglePlayerRoomUtil.getPlayerStartTransform(room).pos;
    const startRow = VoxelQueryUtil.getVoxelRowFromWorldZ(start.z);
    const startCol = VoxelQueryUtil.getVoxelColFromWorldX(start.x);
    const reach = (stepRow: number, stepCol: number) => {
        let n = 0;
        while (!VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels,
            startRow + (n + 1) * stepRow, startCol + (n + 1) * stepCol, COLLISION_LAYER_MIN))
        {
            ++n;
        }
        return n;
    };
    return {
        start: {x: start.x, z: start.z},
        arrival: {rowMin: startRow - reach(-1, 0), rowMax: startRow + reach(1, 0),
            colMin: startCol - reach(0, -1), colMax: startCol + reach(0, 1)},
        wall1: volume("wall1"),
        wall2: volume("wall2"),
    };
}

describe("single-player scenarios", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("joining a single-player room does not load a server-side room or register a participant", async () => {
        await runScenario({
            name: "join single-player room",
            rooms: [],
            users: [userAtCenter("tutorial", { singlePlayerMode: "tutorial" })],
            assertions: ({ harness, users }) => {
                // No server-side room is loaded for a single-player room — the client generates it.
                expect(harness.isRoomLoaded("tutorial")).toBe(false);
                // The user is not bound to any server-side room (the player object is client-side only).
                expect(ServerRoomManager.currentRoomIDByUserID[users[0].user.id]).toBeUndefined();
                // The socket context is flagged as single-player.
                expect(users[0].socketUserContext.isInSinglePlayerRoom).toBe(true);
            },
        });
    });

    it("lets an admin into the room editor, and nobody else", async () => {
        await runScenario({
            name: "entering the room editor",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub", { userType: UserTypeEnumMap.Admin }), userAtCenter("hub", { userType: UserTypeEnumMap.Member }),
                userAtCenter("hub")],
            assertions: async ({ harness, users }) => {
                const [admin, member, guest] = users;
                expect(SinglePlayerModeConfigMap[ROOM_EDITOR_SINGLE_PLAYER_MODE].adminOnly).toBe(true);

                // Whoever is refused stays in the room they asked from.
                for (const user of [member, guest])
                {
                    const result = await ServerRoomManager.changeUserRoom(user.socketUserContext,
                        ROOM_EDITOR_SINGLE_PLAYER_MODE, true, true, false);
                    expect(result.type).toBe("rejected");
                    expect(user.socketUserContext.isInSinglePlayerRoom).toBe(false);
                    expect(ServerRoomManager.currentRoomIDByUserID[user.user.id]).toBe("hub");
                }

                // The admin leaves the hub for a room the server keeps nothing of.
                const result = await ServerRoomManager.changeUserRoom(admin.socketUserContext,
                    ROOM_EDITOR_SINGLE_PLAYER_MODE, true, true, false);
                expect(result).toEqual({type: "success", newRoomID: ROOM_EDITOR_SINGLE_PLAYER_MODE});
                expect(admin.socketUserContext.isInSinglePlayerRoom).toBe(true);
                expect(ServerRoomManager.currentRoomIDByUserID[admin.user.id]).toBeUndefined();
                expect(harness.isRoomLoaded(ROOM_EDITOR_SINGLE_PLAYER_MODE)).toBe(false);
            },
        });
    });

    it("puts whoever is in the sandbox or the room editor above the room's rules, and nobody in the tutorial", () => {
        const roomOf = (mode: string) => createTestRoom(mode, mode, RoomTypeEnumMap.SinglePlayer);
        for (const userType of [UserTypeEnumMap.Admin, UserTypeEnumMap.Member, UserTypeEnumMap.Guest])
        {
            const user = new User("somebody", "Somebody", userType, "", "");
            expect(RoomValidationUtil.isRoomSuperuser(user, roomOf(SANDBOX_SINGLE_PLAYER_MODE))).toBe(true);
            expect(RoomValidationUtil.isRoomSuperuser(user, roomOf(ROOM_EDITOR_SINGLE_PLAYER_MODE))).toBe(true);
            expect(RoomValidationUtil.isRoomSuperuser(user, roomOf(TUTORIAL_SINGLE_PLAYER_MODE))).toBe(false);
        }
    });

    it("does not persist lastRoomID when joining a single-player room", async () => {
        await runScenario({
            name: "single-player room does not set lastRoomID",
            rooms: [],
            users: [userAtCenter("tutorial", { singlePlayerMode: "tutorial" })],
            assertions: ({ harness, users }) => {
                // lastRoomID stays empty (re-entry uses user.singlePlayerMode).
                expect(harness.getStoredLastRoomID(users[0].user.id) ?? "").toBe("");
            },
        });
    });

    it("rejects a single-player user's edit signals — there is no server-side room to mutate", async () => {
        await runScenario({
            name: "single-player edits never reach a server-side room",
            rooms: [],
            users: [userAtCenter("tutorial", { singlePlayerMode: "tutorial" })],
            assertions: ({ users }) => {
                const ctx = users[0].socketUserContext;
                const userID = users[0].user.id;
                // A real dividing-wall quad, so a misbehaving handler would have something to touch.
                const wall = getTutorialLayout(loadTutorialRoom()).wall1;
                const wallQuad = VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(
                    wall.rowMin, wall.colMin, COLLISION_LAYER_MIN);
                const transform = new ObjectTransform({ x: 1, y: 0, z: 1 }, { x: 0, y: 0, z: 1 },
                    {...UNIT_VEC3});

                // A single-player user is never bound to a server-side room, and none is loaded.
                expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBeUndefined();
                expect(ServerRoomManager.roomRuntimeMemories["tutorial"]).toBeUndefined();

                // Each room-mutating handler must bail at its no-room guard (without throwing).
                ServerObjectManager.onAddObjectSignalReceived(ctx, new AddObjectSignal("tutorial", "", "", 0, "intruder", transform));
                ServerObjectManager.onRemoveObjectSignalReceived(ctx, new RemoveObjectSignal("tutorial", "npc"));
                ServerObjectManager.onSetObjectTransformSignalReceived(ctx, new SetObjectTransformSignal("tutorial", "npc", transform, false));
                ServerObjectManager.onSetObjectMetadataSignalReceived(ctx, new SetObjectMetadataSignal("tutorial", "npc", ObjectMetadataKeyEnumMap.SentMessage, "tampered"));
                ServerVoxelManager.onAddVoxelBlockSignalReceived(ctx, new AddVoxelBlockSignal("tutorial", wallQuad, [0, 0, 0, 0, 0, 0]));
                ServerVoxelManager.onRemoveVoxelBlockSignalReceived(ctx, new RemoveVoxelBlockSignal("tutorial", wallQuad));
                ServerVoxelManager.onMoveVoxelBlockSignalReceived(ctx, new MoveVoxelBlockSignal("tutorial", wallQuad, 1, 0, 0));
                ServerVoxelManager.onSetVoxelQuadTextureSignalReceived(ctx, new SetVoxelQuadTextureSignal("tutorial", wallQuad, 7));

                // The user is still unbound, and no handler created a room.
                expect(ServerRoomManager.currentRoomIDByUserID[userID]).toBeUndefined();
                expect(ServerRoomManager.roomRuntimeMemories["tutorial"]).toBeUndefined();
            },
        });
    });
});

describe("single-player room wire format", () => {
    // Room.encode/decode omit single-player content (keyed on roomType) and reconstruct it empty.
    function roundTrip(mem: RoomRuntimeMemory): RoomRuntimeMemory {
        const bufferState = EncodingUtil.startEncoding();
        mem.encode(bufferState);
        const buffer = EncodingUtil.endEncoding(bufferState);
        return RoomRuntimeMemory.decode(new BufferState(new Uint8Array(buffer))) as RoomRuntimeMemory;
    }

    it("omits content for a single-player room and reconstructs it empty", () => {
        const spRoom = new Room("tutorial", "tutorial", RoomTypeEnumMap.SinglePlayer, "", "", "default", "", "",
            new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));
        const decoded = roundTrip(new RoomRuntimeMemory(spRoom, {})).room;

        expect(decoded.roomType).toBe(RoomTypeEnumMap.SinglePlayer);
        expect(decoded.roomName).toBe("tutorial"); // identity is preserved...
        expect(decoded.voxelGrid.voxels.length).toBe(0); // ...but content is omitted on the wire.
        expect(Object.keys(decoded.objectById).length).toBe(0);
    });
});

describe("the tutorial room's file", () => {
    // The room is made by hand and read from a file, so what the tutorial's steps act on has to be in it.
    it("holds the walls its steps take down, each under a volume of its name, and what the steps find by tag", () => {
        const room = loadTutorialRoom();
        const layout = getTutorialLayout(room);

        // Both walls stand initially (each is removed by a later step), over every voxel they cover.
        for (const volume of [layout.wall1, layout.wall2])
        {
            for (let row = volume.rowMin; row <= volume.rowMax; ++row)
            {
                for (let col = volume.colMin; col <= volume.colMax; ++col)
                {
                    const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, row, col);
                    expect(voxel).toBeDefined();
                    expect(VoxelQueryUtil.isVoxelBlockPresent(voxel!, COLLISION_LAYER_MIN)).toBe(true);
                }
            }
        }

        // The floor the player starts on (edit mode's fallback opening; see the tests below) is bare, so a block
        // built on it fits.
        const floorVoxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels,
            VoxelQueryUtil.getVoxelRowFromWorldZ(layout.start.z),
            VoxelQueryUtil.getVoxelColFromWorldX(layout.start.x));
        expect(floorVoxel).toBeDefined();
        expect(VoxelQueryUtil.isVoxelBlockPresent(floorVoxel!, COLLISION_LAYER_MIN)).toBe(false);

        // The two the tutorial finds by tag, and the mark the player starts under.
        expect(ObjectTagUtil.findObject(room, "npc")?.objectTypeIndex).toBe(ObjectTypeConfigMap.getIndexByType("Npc"));
        expect(ObjectTagUtil.findObject(room, "exit")?.objectTypeIndex).toBe(ObjectTypeConfigMap.getIndexByType("Door"));
        expect(ObjectTagUtil.findObject(room, SINGLE_PLAYER_START_TAG)).toBeDefined();
    });

    it("puts the player down on the floor under the object tagged as the start", () => {
        const room = loadTutorialRoom();
        const marker = ObjectTagUtil.findObject(room, SINGLE_PLAYER_START_TAG)!.transform.pos;
        const start = SinglePlayerRoomUtil.getPlayerStartTransform(room).pos;

        // Where the mark was put, which its stored position reads a little off; standing on the room's own
        // floor, well under it.
        expect(start).toEqual({x: 5.5, y: 0.5 * PLAYER_HEIGHT, z: 30.5});
        expect(start.x).toBeCloseTo(marker.x, 2);
        expect(start.z).toBeCloseTo(marker.z, 2);
        expect(marker.y).toBeGreaterThan(PLAYER_HEIGHT);
    });

    it("wires the tutorial's door to the hubs, as the room's own way in", () => {
        // The hubs keyword hands the player to the balancer (see DoorGameObject and RoomPickerUtil); naming
        // one hub could hit a full or deleted room, and naming nothing would lock the door.
        const door = ObjectTagUtil.findObject(loadTutorialRoom(), "exit")!;

        expect(DoorObjectTypeConfig.util.getDoorType(door)).toBe(DoorTypeEnumMap.DefaultEntrance);
        expect(DoorObjectTypeConfig.util.getDestinationRoomId(door)).toBe(HUB_ROOM_ID_KEYWORD);
        expect(DoorObjectTypeConfig.util.getDestinationDoorLabel(door)).toBe("");
    });
});

describe("a room with no object tagged as the start", () => {
    it("starts its player where its default entrance door puts whoever comes in by it", () => {
        const room = RoomGenerationUtil.generateRoom("Room", RoomTypeEnumMap.SinglePlayer);
        expect(SinglePlayerRoomUtil.getPlayerStartTransform(room))
            .toEqual(DoorEntranceUtil.getArrivalTransform(room, room.objectById[ENTRANCE_DOOR_OBJECT_ID]));
    });

    it("starts its player where they can stand, though it has no door either and blocks fill its middle", () => {
        const middleRow = NUM_VOXEL_ROWS / 2, middleCol = NUM_VOXEL_COLS / 2;
        const pillar = new RoomVolume(middleRow - 6, middleRow + 6, middleCol - 6, middleCol + 6,
            COLLISION_LAYER_MIN, COLLISION_LAYER_MAX);
        for (const filledZones of [[], [pillar]])
        {
            const room = RoomGenerationUtil.generateRoom("Room", RoomTypeEnumMap.SinglePlayer, "", "",
                {...RoomGenerationUtil.getDefaultParams(), filledZones});
            room.objectGroup = new ObjectGroup([]);
            const feet = VoxelPathUtil.feetOf(SinglePlayerRoomUtil.getPlayerStartTransform(room).pos);
            expect(VoxelPathUtil.isStandable(room.voxelGrid.voxels, VoxelPathUtil.toVertex(feet)!)).toBe(true);
        }
    });
});

describe("tutorial edit mode opening", () => {
    const config = SinglePlayerModeClientConfigMap[TUTORIAL_SINGLE_PLAYER_MODE];
    const room = loadTutorialRoom();
    const layout = getTutorialLayout(room);

    // The eye of a user standing on the floor.
    const EYE_Y = 0.5 * PLAYER_HEIGHT + FirstPersonCameraPose.restPosition.y;

    beforeEach(() => {
        (App.getCurrentRoom as Mock).mockReturnValue(room);
        (App.getVoxelQuads as Mock).mockReturnValue(room.voxelGrid.quadsMem.quads);
        for (const name of Object.keys(singlePlayerVariables))
            delete singlePlayerVariables[name];
    });

    /** Where edit mode opens for a user whose eye is at a point, looking level toward another. */
    function openingQuadIndex(eye: {x: number, z: number}, lookToward: {x: number, z: number}): number
    {
        const camera = GraphicsManager.getCamera();
        camera.position.set(eye.x, EYE_Y, eye.z);
        camera.lookAt(lookToward.x, EYE_Y, lookToward.z);

        const opening = config.loadSteps()["start_edit"].actionsOnStart
            .find(action => action.type === "edit_mode_opening_voxel_quad");
        expect(opening, "the start_edit step no longer picks what edit mode opens on").toBeDefined();
        return (opening as Extract<SinglePlayerAction, {type: "edit_mode_opening_voxel_quad"}>).quadIndex();
    }

    /** A face's voxel, layer and facing (e.g. "+z"). */
    function describeQuad(quadIndex: number): {row: number, col: number, collisionLayer: number, facing: string}
    {
        return {
            row: VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex),
            col: VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex),
            collisionLayer: VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex),
            facing: VoxelQueryUtil.getVoxelQuadOrientationFromQuadIndex(quadIndex) +
                VoxelQueryUtil.getVoxelQuadFacingAxisFromQuadIndex(quadIndex),
        };
    }

    /** The middle of the voxel a point lies in, from where a look along the grid runs down no voxel boundary. */
    function voxelMiddleAt(point: {x: number, z: number}): {x: number, z: number}
    {
        return {
            x: VoxelQueryUtil.getWorldXAtVoxelColCenter(VoxelQueryUtil.getVoxelColFromWorldX(point.x)),
            z: VoxelQueryUtil.getWorldZAtVoxelRowCenter(VoxelQueryUtil.getVoxelRowFromWorldZ(point.z)),
        };
    }

    it("opens on the drawn face of the wall straight ahead, a little below the eye", () => {
        // In the arrival room, looking down its length toward the wall at its far end.
        const eye = voxelMiddleAt({x: layout.start.x, z: layout.start.z - 3});
        const quadIndex = openingQuadIndex(eye, {x: eye.x, z: 0});
        const quad = describeQuad(quadIndex);

        // The wall's last voxel row before the room, in the col the eye looks along.
        expect({row: quad.row, col: quad.col, facing: quad.facing}).toEqual({
            row: layout.arrival.rowMin - 1,
            col: VoxelQueryUtil.getVoxelColFromWorldX(eye.x), facing: "+z"});
        expect(VoxelQueryUtil.isVoxelQuadVisible(room.voxelGrid.voxels, quadIndex), "the face is not drawn").toBe(true);

        // In the layer the opening looks for below the eye: its middle no more than half a layer off.
        const drop = EYE_Y - VoxelQueryUtil.getWorldYAtVoxelCollisionLayerCenter(quad.collisionLayer);
        expect(Math.abs(drop - WALL_QUAD_DEPTH_BELOW_CAMERA)).toBeLessThanOrEqual(0.5 * COLLISION_LAYER_HEIGHT);
    });
});

describe("tutorial step graph", () => {
    // Steps are addressed by name ("" ends the mode); a stale name would strand the tutorial.
    const config = SinglePlayerModeClientConfigMap[TUTORIAL_SINGLE_PLAYER_MODE];

    it("every transition targets an existing step or the terminal, and all steps are reachable from 'initial'", () => {
        const steps = config.loadSteps();

        // No rule may name a step that doesn't exist (anything but "" must be a defined key).
        for (const [name, step] of Object.entries(steps))
            for (const rule of step.transitionRules)
                if (rule.nextStep !== "")
                    expect(steps[rule.nextStep], `step "${name}" transitions to missing step "${rule.nextStep}"`).toBeDefined();

        // Walk the graph from "initial": every defined step must be reachable, so none is orphaned.
        const reachable = new Set<string>();
        const frontier = ["initial"];
        while (frontier.length > 0)
        {
            const name = frontier.pop()!;
            if (reachable.has(name))
                continue;
            reachable.add(name);
            for (const rule of steps[name].transitionRules)
                if (rule.nextStep !== "")
                    frontier.push(rule.nextStep);
        }
        expect(reachable).toEqual(new Set(Object.keys(steps)));
    });
});
