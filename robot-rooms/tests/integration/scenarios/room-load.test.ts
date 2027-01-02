/**
 * A room's load in the browser (see @docs/graphics/materials_and_shaders.md). What draws (it needs a GPU) is stubbed,
 * and images come when a test says so.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const stage = vi.hoisted(() => ({
    // What was done, in order.
    events: [] as string[],
    // What a frame of the running loop does.
    frame: undefined as ((time: number) => void) | undefined,
    compile: async (): Promise<void> => {},
}));

vi.mock("../../../src/client/graphics/graphicsManager", () => ({
    default: {
        initialize() { stage.events.push("graphics"); },
        startLoop(frame: (time: number) => void) { stage.events.push("loop starts"); stage.frame = frame; },
        stopLoop() { stage.events.push("loop stops"); stage.frame = undefined; },
        update() { stage.events.push("frame"); },
        precompileSceneShaders() { stage.events.push("compiling"); return stage.compile(); },
        getLightBlockMap: () => ({ resetForRoom() {}, requestRecomputation() { stage.events.push("lights worked out"); } }),
        getGameRenderer: () => ({ initTexture() { stage.events.push("texture pack uploaded"); } }),
    },
}));

vi.mock("../../../src/client/graphics/particle/particleSystem", () => ({
    default: { load: async () => { stage.events.push("particles"); }, unload() {}, update() {} },
}));

vi.mock("../../../src/client/audio/audioManager", () => ({
    default: { load() { stage.events.push("sounds"); }, unload() {}, update() {} },
}));

vi.mock("../../../src/client/object/util/petLineLoadUtil", () => ({
    default: { load: async () => { stage.events.push("pets' lines"); } },
}));

vi.mock("../../../src/client/object/types/gameObject/dollarBillGameObject", () => ({
    default: { preload: async () => {}, updateFlying() {}, landFlying() {} },
}));

vi.mock("../../../src/client/graphics/util/textureUtil", () => ({ default: { precompile() {} } }));

vi.mock("../../../src/client/graphics/light/util/roomLightingUtil", () => ({
    default: { applyRoomLighting() {}, applyIncoming: () => true },
}));

vi.mock("../../../src/client/singlePlayer/singlePlayerManager", () => ({
    default: { update() {}, finishSinglePlayerMode() {} },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: { disconnect() {} } }));

// Modules the app imports for what they set up on their own.
vi.mock("../../../src/client/graphics/types/gizmo/colliderDebugGizmo", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/objectAttachmentEditGizmos", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/volumeEditGizmos", () => ({}));
vi.mock("../../../src/client/voxel/util/restrictedZoneOutlineUtil", () => ({ default: {}, RESTRICTED_ZONE_OUTLINE_COLOR: "" }));
vi.mock("../../../src/client/graphics/particle/util/particleTriggerUtil", () => ({}));
vi.mock("../../../src/client/audio/util/audioTriggerUtil", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/genericWorldSpaceGizmos", () => ({
    preloadGenericWorldSpaceGizmos: async () => {},
}));

import * as THREE from "three";
import App from "../../../src/client/app";
import TextureFactory from "../../../src/client/graphics/factories/textureFactory";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import ObjectFactory from "../../../src/client/object/factories/objectFactory";
import InstancedMeshGraphics from "../../../src/client/object/components/instancedMeshGraphics";
import LabelText from "../../../src/client/object/components/labelText";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ClientObjectUtil from "../../../src/client/object/util/clientObjectUtil";
import { endClientProcess, ongoingClientProcessExists,
    tryStartClientProcess } from "../../../src/client/system/types/clientProcess";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import Room from "../../../src/shared/room/types/room";
import RoomChangedSignal from "../../../src/shared/room/types/roomChangedSignal";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { DEFAULT_TEXTURE_PACK_PATH, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { createTestRoom } from "../helpers/roomContent";

const ME = new User("me", "Me", UserTypeEnumMap.Guest, "", "");
const OTHER_PACK = "garden";

function setEnv(watchedUserID: string = ""): void
{
    App.setEnv({mode: "dev", serverType: "Live", userString: ME.toString(), socket_server_url: "http://socket.test",
        rest_api_server_url: "http://api.test", static_server_url: "http://static.test", assets_url: "http://assets.test",
        gitCommit: "a-build", targetRoomID: "", cameraToken: "", watchedUserID, loginCount: 0, sign_in_providers: []});
}

// The images asked for, which come, or fail to, as a test says.
let images: {path: string, come: () => void, fail: () => void}[];

function imageOf(packPath: string): {come: () => void, fail: () => void}
{
    const asked = images.filter(image => image.path.includes(`/${packPath}`));
    expect(asked, `the image of ${packPath}`).not.toEqual([]);
    return asked[asked.length - 1];
}

function letImagesCome(): void
{
    for (const image of images)
        image.come();
}

async function settle(): Promise<void>
{
    for (let i = 0; i < 5; ++i)
        await new Promise(resolve => setImmediate(resolve));
}

function player(userID: string, x: number, z: number): AddObjectSignal
{
    return thing("Player", `player-${userID}`, x, z, userID);
}

function thing(objectType: string, objectId: string, x: number, z: number, ownerID: string = "someone"): AddObjectSignal
{
    return new AddObjectSignal("", ownerID, ownerID, ObjectTypeConfigMap.getIndexByType(objectType), objectId,
        new ObjectTransform({x, y: 1, z}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}));
}

function makeRoom(id: string, texturePackPath: string, objects: AddObjectSignal[] = []): Room
{
    const room = createTestRoom(id, id, RoomTypeEnumMap.Hub);
    room.texturePackPath = texturePackPath;
    for (const obj of objects)
    {
        obj.roomID = id;
        room.objectById[obj.objectId] = obj;
    }
    return room;
}

/** Has the server send the room, as one the user asked for; the promise is the app's own. */
function arrive(room: Room): Promise<void>
{
    tryStartClientProcess("roomChange", 1, 0);
    return App.onRoomChangedSignalReceived(new RoomChangedSignal(new RoomRuntimeMemory(room, {})));
}

const isLoading = () => ongoingClientProcessExists("roomChange");
const spawned = () => stage.events.filter(event => event.startsWith("spawns "));

beforeEach(() => {
    stage.events = [];
    stage.compile = async () => {};
    images = [];
    vi.stubGlobal("window", {location: {href: ""}, history: {replaceState() {}}});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(THREE.ImageLoader.prototype, "loadAsync").mockImplementation((path: string) =>
        new Promise((resolve, reject) => images.push({path, come: () => resolve({} as HTMLImageElement),
            fail: () => reject(new Error("no such image"))})));
    vi.spyOn(InstancedMeshGraphics, "loadInstancedMesh").mockResolvedValue(undefined);
    vi.spyOn(InstancedMeshGraphics, "swapTexturePackTexture").mockResolvedValue(undefined);
    vi.spyOn(LabelText, "preload").mockResolvedValue(undefined);
    vi.spyOn(ClientObjectUtil, "spawnVoxelsFromGrid").mockResolvedValue(undefined);
    vi.spyOn(ObjectFactory, "createServerSideObject").mockImplementation(params => ({params, components: {},
        onSpawn: async () => { stage.events.push(`spawns ${params.objectId}`); }, onDespawn: async () => {},
        update: GameObject.prototype.update} as unknown as GameObject));
    setEnv();
});

afterEach(async () => {
    // Nothing is left waiting for an image, nor is one kept for the next test.
    letImagesCome();
    await settle();
    TextureFactory.unloadAll();
    while (isLoading())
        endClientProcess("roomChange");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("a room on its way onto the screen", () => {
    it("spawns what is in it while its texture pack is still on its way, and is shown once that has come and its shaders have compiled",
        async () => {
        let compiled = () => {};
        stage.compile = () => new Promise(resolve => { compiled = resolve; });
        const arriving = arrive(makeRoom("first", OTHER_PACK, [player(ME.id, 5, 5), thing("Canvas", "a-canvas", 6, 5)]));
        await settle();
        expect(spawned()).toEqual(expect.arrayContaining([`spawns player-${ME.id}`, "spawns a-canvas"]));
        expect(stage.events).not.toContain("compiling");

        imageOf(OTHER_PACK).come();
        await settle();
        expect(stage.events[stage.events.length - 1]).toBe("compiling");
        expect(isLoading()).toBe(true);

        compiled();
        await arriving;
        expect(stage.events[stage.events.length - 1]).toBe("loop starts");
        expect(isLoading()).toBe(false);
    });

    it("stops being drawn as it is left, and the next is drawn only once it has loaded", async () => {
        for (const id of ["left", "next"])
        {
            stage.events = [];
            const arriving = arrive(makeRoom(id, OTHER_PACK));
            await settle();
            letImagesCome();
            await arriving;
        }
        expect(stage.events.filter(event => event.startsWith("loop") || event == "graphics" || event == "compiling"))
            .toEqual(["loop stops", "graphics", "compiling", "loop starts"]);
    });

    it("comes on though things go from the one being left meanwhile", async () => {
        // The nearest is unloaded first, and takes the farthest with it.
        vi.mocked(ObjectFactory.createServerSideObject).mockImplementation(params => ({params, components: {},
            onSpawn: async () => {}, onSetMetadata: () => {}, update: GameObject.prototype.update,
            onDespawn: async () => {
                if (params.objectId == "nearest")
                    void ClientObjectManager.removeObject("farthest", false);
            }} as unknown as GameObject));
        const goTo = async (room: Room) => {
            const arriving = arrive(room);
            await settle();
            letImagesCome();
            await arriving;
        };
        await goTo(makeRoom("left", OTHER_PACK, [thing("Canvas", "nearest", 1, 1), player("them", 5, 5),
            thing("Canvas", "farthest", 20, 20)]));

        // Said in one batch with the room change.
        const said = [
            ClientObjectManager.onSetObjectMetadataSignalReceived(new SetObjectMetadataSignal("left", "player-them",
                ObjectMetadataKeyEnumMap.Activity, SpeakerActivityEnumMap.Away)),
            ClientObjectManager.onRemoveObjectSignalReceived(new RemoveObjectSignal("left", "player-them")),
        ];
        const going = goTo(makeRoom("next", OTHER_PACK));
        const outcomes = await Promise.allSettled([...said, going]);

        expect(outcomes.flatMap(outcome => (outcome.status == "rejected") ? [String(outcome.reason)] : [])).toEqual([]);
        expect(window.location.href, "the page gave the room up").toBe("");
        expect(App.getCurrentRoom()?.id).toBe("next");
        expect(["nearest", "player-them", "farthest"].filter(id => ClientObjectManager.getObjectById(id))).toEqual([]);
    });
});

describe("a room taken up again where the server kept the user (see RoomResumeUtil)", () => {
    beforeEach(() => {
        vi.mocked(ObjectFactory.createServerSideObject).mockImplementation(params => ({params, components: {},
            onSpawn: async () => { stage.events.push(`spawns ${params.objectId}`); },
            onDespawn: async () => { stage.events.push(`despawns ${params.objectId}`); },
            setObjectTransform: (pos: {x: number, z: number}) => {
                stage.events.push(`moves ${params.objectId} to ${pos.x},${pos.z}`); },
            onSetMetadata: (_key: number, value: string) => { stage.events.push(`shows ${params.objectId} ${value}`); },
            update: GameObject.prototype.update} as unknown as GameObject));
    });

    /** Has the server send the room as it kept it, to a connection taken up again. */
    function takeUp(room: Room): Promise<void>
    {
        tryStartClientProcess("roomChange", 1, 0); // As the connection, made again, does.
        return App.onRoomChangedSignalReceived(new RoomChangedSignal(new RoomRuntimeMemory(room, {}), true, "a-build"),
            true);
    }

    async function show(room: Room): Promise<Room>
    {
        const arriving = arrive(room);
        await settle();
        letImagesCome();
        await arriving;
        stage.events = [];
        return App.getCurrentRoom()!;
    }

    it("is brought up to date as it stands, the things gone, come, moved or changed meanwhile, but what the page plays",
        async () => {
        const kept = () => makeRoom("kept", DEFAULT_TEXTURE_PACK_PATH, [player(ME.id, 1, 1), player("them", 5, 5),
            thing("Canvas", "stays", 10, 10), thing("Canvas", "goes", 12, 12), thing("Pet", "my-pet", 3, 3, ME.id)]);
        const shown = await show(kept());

        const now = kept();
        delete now.objectById["goes"];
        const comes = thing("Canvas", "comes", 20, 20);
        comes.roomID = "kept";
        now.objectById["comes"] = comes;
        now.objectById["player-them"].transform.pos.x = 6;
        now.objectById["player-them"].metadata[ObjectMetadataKeyEnumMap.Activity] =
            new EncodableByteString(SpeakerActivityEnumMap.Away);
        now.objectById["my-pet"].transform.pos.x = 9;
        now.objectById[`player-${ME.id}`].transform.pos.x = 2;
        await takeUp(now);

        expect(App.getCurrentRoom() === shown, "the room was loaded anew").toBe(true);
        expect([...stage.events].sort()).toEqual(["despawns goes", "moves player-them to 6,5",
            `shows player-them ${SpeakerActivityEnumMap.Away}`, "spawns comes"]);
        expect(Object.keys(shown.objectById).sort()).toEqual(Object.keys(now.objectById).sort());
        expect(shown.objectById["my-pet"].transform.pos.x).toBe(3);
        expect(shown.objectById[`player-${ME.id}`].transform.pos.x).toBe(1);
        expect(isLoading()).toBe(false);
    });

    it("takes the room's blocks as the server has them, its lights worked out anew, only where they differ", async () => {
        const kept = () => makeRoom("blocks", DEFAULT_TEXTURE_PACK_PATH, [player(ME.id, 1, 1)]);
        const shown = await show(kept());

        await takeUp(kept());
        expect(stage.events).toEqual([]);

        const now = kept();
        const filled = now.voxelGrid.voxels.findIndex(voxel => voxel.blockLayerMask != 0);
        now.voxelGrid.voxels[filled].blockLayerMask = 0;
        now.voxelGrid.quadsMem.quads[0] ^= 1;
        await takeUp(now);

        expect(App.getCurrentRoom() === shown, "the room was loaded anew").toBe(true);
        expect(shown.voxelGrid.voxels[filled].blockLayerMask).toBe(0);
        expect(Array.from(shown.voxelGrid.quadsMem.quads)).toEqual(Array.from(now.voxelGrid.quadsMem.quads));
        expect(stage.events).toEqual(["lights worked out"]);
    });
});

