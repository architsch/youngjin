/**
 * Scenario tests: a room's load in the browser (see @docs/graphics/materials_and_shaders.md). The real App, voxel and
 * object managers with the rooms a server would send: the room's objects spawn while its texture pack is still on its way,
 * those nearest the user's own player first; nothing is drawn of a room until the pack has come and the shaders have
 * compiled, and the loading screen goes with its first frame; a room left is drawn no more; and shaders that fail to
 * compile hold no room back. Then what is got ready while the first room is on its way: in which order, a step to a frame,
 * over as soon as a room has come or a step has failed, and no more than its view for a camera page. A room taken up again
 * where the server kept the user is brought up to date in place, but for the user's own pets. A fixed texture is there
 * before its image, and asks again for one that failed to come.
 * What draws (it needs a GPU) is stubbed, and images come when a test says so.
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
import fc from "fast-check";
import App from "../../../src/client/app";
import TextureFactory from "../../../src/client/graphics/factories/textureFactory";
import ObjectFactory from "../../../src/client/object/factories/objectFactory";
import InstancedMeshGraphics from "../../../src/client/object/components/instancedMeshGraphics";
import LabelText from "../../../src/client/object/components/labelText";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ClientObjectUtil from "../../../src/client/object/util/clientObjectUtil";
import { MAX_FRAMES_PER_SECOND } from "../../../src/client/system/clientConstants";
import { texturePackURLObservable } from "../../../src/client/system/clientObservables";
import { endClientProcess, ongoingClientProcessExists,
    tryStartClientProcess } from "../../../src/client/system/types/clientProcess";
import FirstRoomPreparationUtil from "../../../src/client/system/util/firstRoomPreparationUtil";
import { SCREEN_FRAME_SAMPLE_COUNT } from "../../../src/client/system/util/frameRateCapUtil";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import Room from "../../../src/shared/room/types/room";
import RoomChangedSignal from "../../../src/shared/room/types/roomChangedSignal";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { DEFAULT_TEXTURE_PACK_PATH, MAX_ROOM_X, MAX_ROOM_Z, UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { createTestRoom } from "../helpers/roomContent";

const ME = new User("me", "Me", UserTypeEnumMap.Guest, "", "");
const OTHER_PACK = "garden";

function setEnv(watchedUserID: string = ""): void
{
    App.setEnv({mode: "dev", serverType: "Live", userString: ME.toString(), socket_server_url: "http://socket.test",
        rest_api_server_url: "http://api.test", static_server_url: "http://static.test", assets_url: "http://assets.test",
        gitCommit: "a-build", targetRoomID: "", cameraToken: "", watchedUserID, sign_in_providers: []});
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

describe("what is got ready while the first room is on its way", () => {
    // Frames as the page shows them, each when a test says so.
    let frames: (() => void)[];

    beforeEach(() => {
        frames = [];
        vi.stubGlobal("requestAnimationFrame", (callback: () => void) => frames.push(callback));
        vi.spyOn(App, "getCurrentRoom").mockReturnValue(undefined);
    });

    async function showFrame(): Promise<void>
    {
        for (const callback of frames.splice(0))
            callback();
        await new Promise(resolve => setTimeout(resolve, 0));
        await settle();
    }

    async function showFrames(): Promise<void>
    {
        while (frames.length > 0)
            await showFrame();
    }

    it("is the texture pack most rooms use, then the sounds and the pets' lines, and what rooms are drawn with", async () => {
        FirstRoomPreparationUtil.start();
        await showFrames();
        expect(images.map(image => image.path)).toEqual([expect.stringContaining(`/${DEFAULT_TEXTURE_PACK_PATH}`)]);
        expect(texturePackURLObservable.peek()).toBe(images[0].path);
        expect(stage.events).toEqual(["graphics", "compiling", "particles", "compiling"]);

        images[0].come();
        await showFrames();
        await settle();
        expect(stage.events.slice(4).sort()).toEqual(["pets' lines", "sounds", "texture pack uploaded"]);
    });

    it("is made a step to a frame, and left to the room's load from the moment a room has come", async () => {
        FirstRoomPreparationUtil.start();
        expect(stage.events).toEqual([]);
        await showFrame();
        expect(stage.events).toEqual(["graphics"]);

        vi.mocked(App.getCurrentRoom).mockReturnValue(makeRoom("hub", OTHER_PACK));
        await showFrames();
        expect(stage.events).toEqual(["graphics"]);
    });

    it("goes on where its shaders fail to compile", async () => {
        stage.compile = async () => { throw new Error("lost the context"); };
        FirstRoomPreparationUtil.start();
        await showFrames();
        expect(stage.events).toEqual(["graphics", "compiling", "particles", "compiling"]);
    });

    it("is left to the room's load from a step that fails", async () => {
        vi.mocked(InstancedMeshGraphics.loadInstancedMesh).mockRejectedValue(new Error("no mesh"));
        FirstRoomPreparationUtil.start();
        await showFrames();
        expect(stage.events).toEqual(["graphics"]);
        expect(console.warn).toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    });

    it("brings the sounds even where that texture pack can't be had", async () => {
        FirstRoomPreparationUtil.start();
        await settle();
        imageOf(DEFAULT_TEXTURE_PACK_PATH).fail();
        await settle();
        expect(stage.events).toContain("sounds");
        expect(console.error).not.toHaveBeenCalled();
    });

    it("is only the view for a camera page, which is never heard and plays no pets", async () => {
        setEnv("an-agent");
        FirstRoomPreparationUtil.start();
        await settle();
        imageOf(DEFAULT_TEXTURE_PACK_PATH).come();
        await showFrames();
        expect(stage.events).toContain("graphics");
        expect(stage.events).not.toContain("sounds");
        expect(stage.events).not.toContain("pets' lines");
    });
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

    it("plays and draws in the loop's very first frame, so that the loading screen uncovers the room itself", async () => {
        const arriving = arrive(makeRoom("drawn", DEFAULT_TEXTURE_PACK_PATH));
        await settle();
        imageOf(DEFAULT_TEXTURE_PACK_PATH).come();
        await arriving;
        expect(stage.events).not.toContain("frame");
        stage.frame!(performance.now());
        expect(stage.events[stage.events.length - 1]).toBe("frame");
    });

    it("is played and drawn at one frame in three of a screen three times as fast as the frame rate cap", async () => {
        const arriving = arrive(makeRoom("capped", DEFAULT_TEXTURE_PACK_PATH));
        await settle();
        imageOf(DEFAULT_TEXTURE_PACK_PATH).come();
        await arriving;
        const timesTheCap = 3;
        const frameMs = 1000 / (MAX_FRAMES_PER_SECOND * timesTheCap);
        const framesDrawn = () => stage.events.filter(event => event == "frame").length;
        // Until the screen's rate has been measured, every frame is drawn (see FrameRateCapUtil).
        let frame = 0;
        for (; frame <= SCREEN_FRAME_SAMPLE_COUNT; ++frame)
            stage.frame!(frame * frameMs);
        const drawnBefore = framesDrawn();
        const rounds = 20;
        for (let i = 0; i < rounds * timesTheCap; ++i, ++frame)
            stage.frame!(frame * frameMs);
        expect(framesDrawn() - drawnBefore).toBe(rounds);

        // The next room's first frame is drawn all the same, though it is the screen's next after one drawn.
        for (let drawn = framesDrawn(); framesDrawn() == drawn; ++frame)
            stage.frame!(frame * frameMs);
        const arrivingNext = arrive(makeRoom("next", DEFAULT_TEXTURE_PACK_PATH));
        await settle();
        letImagesCome();
        await arrivingNext;
        const drawnInFirstRoom = framesDrawn();
        stage.frame!(frame * frameMs);
        expect(framesDrawn()).toBe(drawnInFirstRoom + 1);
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

    it("is shown all the same when its shaders fail to compile ahead", async () => {
        stage.compile = async () => { throw new Error("lost the context"); };
        const arriving = arrive(makeRoom("uncompiled", OTHER_PACK));
        await settle();
        letImagesCome();
        await arriving;
        expect(stage.events[stage.events.length - 1]).toBe("loop starts");
        expect(isLoading()).toBe(false);
    });

    it("spawns what is nearest the user's own player first, whoever else is in it, and on a camera page the watched one's",
        async () => {
        const AT = fc.record({x: fc.double({min: 0, max: MAX_ROOM_X, noNaN: true}),
            z: fc.double({min: 0, max: MAX_ROOM_Z, noNaN: true})});
        let nextRoomNumber = 0;
        await fc.assert(fc.asyncProperty(AT, AT, fc.array(AT, {minLength: 2, maxLength: 12}), fc.boolean(),
            async (mine, theirs, others, watching) => {
            setEnv(watching ? "them" : "");
            const roomID = `room-${nextRoomNumber++}`;
            const ids = others.map((_, i) => `${roomID}-canvas-${i}`);
            const room = makeRoom(roomID, DEFAULT_TEXTURE_PACK_PATH, [player("them", theirs.x, theirs.z),
                ...others.map((at, i) => thing("Canvas", ids[i], at.x, at.z)), player(ME.id, mine.x, mine.z)]);
            stage.events = [];
            const arriving = arrive(room);
            await settle();
            letImagesCome();
            await arriving;

            const from = watching ? theirs : mine;
            const distances = spawned().map(event => event.slice("spawns ".length)).filter(id => ids.includes(id))
                .map(id => others[ids.indexOf(id)]).map(at => Math.hypot(at.x - from.x, at.z - from.z));
            expect(distances).toHaveLength(others.length);
            for (let i = 1; i < distances.length; ++i)
                expect(distances[i]).toBeGreaterThanOrEqual(distances[i - 1] - 1e-9);
        }), {numRuns: 30});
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

    it("is brought up to date as it stands, the things gone, come, moved or changed meanwhile, but the user's own pets",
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
        await takeUp(now);

        expect(App.getCurrentRoom() === shown, "the room was loaded anew").toBe(true);
        expect([...stage.events].sort()).toEqual(["despawns goes", "moves player-them to 6,5",
            `shows player-them ${SpeakerActivityEnumMap.Away}`, "spawns comes"]);
        expect(Object.keys(shown.objectById).sort()).toEqual(Object.keys(now.objectById).sort());
        expect(shown.objectById["my-pet"].transform.pos.x).toBe(3);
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

describe("a fixed texture", () => {
    let nextPath = 0;
    const newPath = () => `http://assets.test/a-texture-${nextPath++}.webp`;

    it("is there at once, and the same one once its image has come", async () => {
        const path = newPath();
        const texture = TextureFactory.getStaticImageTexture(path);
        expect(texture).toBeInstanceOf(THREE.Texture);
        expect(TextureFactory.getLoadedTexture(path)).toBeUndefined();
        const versionWithoutImage = texture.version;

        const loading = TextureFactory.loadStaticImageTexture(path);
        expect(images).toHaveLength(1);
        images[0].come();
        expect(await loading).toBe(texture);
        expect(TextureFactory.getLoadedTexture(path)).toBe(texture);
        // What has it drawn already is told to upload it.
        expect(texture.version).toBeGreaterThan(versionWithoutImage);
    });

    it("asks again for an image that failed to come, for whoever waits for it next", async () => {
        const path = newPath();
        const texture = TextureFactory.getStaticImageTexture(path);
        const loading = TextureFactory.loadStaticImageTexture(path);
        images[0].fail();
        await expect(loading).rejects.toThrow();

        const again = TextureFactory.loadStaticImageTexture(path);
        expect(images).toHaveLength(2);
        images[1].come();
        expect(await again).toBe(texture);
    });

    it("is another one once it has been let go, the image still on its way for the first leaving it alone", async () => {
        const path = newPath();
        const first = TextureFactory.getStaticImageTexture(path);
        const loading = TextureFactory.loadStaticImageTexture(path);
        TextureFactory.unload(path);

        const second = TextureFactory.getStaticImageTexture(path);
        expect(second).not.toBe(first);
        images[0].fail();
        await expect(loading).rejects.toThrow();
        expect(images).toHaveLength(2);
        const loadingAgain = TextureFactory.loadStaticImageTexture(path);
        expect(images).toHaveLength(2);
        images[1].come();
        expect(await loadingAgain).toBe(second);
    });
});
