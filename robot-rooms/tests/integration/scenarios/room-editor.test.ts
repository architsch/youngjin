/** The room editor keeping its room (see @docs/networking/single_player_mode.md). */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";
import fs from "fs";
import path from "path";

// ─── The socket, which the tests play the server on ─────────────────────────

const fake = vi.hoisted(() => {
    const handlers: {[event: string]: ((...args: any[]) => void)[]} = {};
    const managerHandlers: {[event: string]: ((...args: any[]) => void)[]} = {};
    const state = {
        options: undefined as any, // What the client opened the socket with.
        connected: false,
        sent: [] as {event: string, bytes: Uint8Array}[], // What the client sent, in order.
        ended: 0, // How many times the client ended the connection itself.
    };
    const socket = {
        get connected() { return state.connected; },
        // What socket.io keeps to send once a connection is made again, each packet's event first.
        sendBuffer: [] as {data: unknown[]}[],
        on(event: string, handler: (...args: any[]) => void)
        {
            (handlers[event] ??= []).push(handler);
            return socket;
        },
        emit(event: string, data: ArrayBuffer)
        {
            state.sent.push({event, bytes: new Uint8Array(data).slice()});
            return true;
        },
        disconnect()
        {
            state.connected = false;
            ++state.ended;
            return socket;
        },
        io: {
            on(event: string, handler: (...args: any[]) => void) { (managerHandlers[event] ??= []).push(handler); },
            engine: {transport: {name: "websocket"}},
        },
    };
    return {state, socket, handlers, managerHandlers};
});

vi.mock("socket.io-client", () => ({
    io: (_url: string, options: any) => {
        fake.state.options = options;
        return fake.socket;
    },
}));

// ─── What draws and simulates a room, which is no part of this ──────────────

vi.mock("../../../src/client/graphics/graphicsManager", () => ({
    default: { initialize() {}, startLoop() {}, stopLoop() {}, update() {}, precompileSceneShaders: async () => {} },
}));

vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { load: async () => {}, unload: async () => {}, update() {}, resync: vi.fn(async () => {}) },
}));

vi.mock("../../../src/client/voxel/clientVoxelManager", () => ({
    default: { load: async () => {}, unload() {}, takeGrid: vi.fn(() => false) },
}));

vi.mock("../../../src/client/graphics/particle/particleSystem", () => ({
    default: { load: async () => {}, unload() {}, update() {} },
}));

vi.mock("../../../src/client/audio/audioManager", () => ({
    default: { load() {}, unload() {}, update() {} },
}));

vi.mock("../../../src/client/object/types/gameObject/dollarBillGameObject", () => ({
    default: { preload: async () => {}, updateFlying() {}, landFlying() {} },
}));

vi.mock("../../../src/client/graphics/light/util/roomLightingUtil", () => ({
    default: { applyRoomLighting() {}, applyIncoming: () => true },
}));

vi.mock("../../../src/client/singlePlayer/singlePlayerManager", () => ({
    default: { update() {}, finishSinglePlayerMode() {} },
}));

// Modules the app imports for what they set up on their own.
vi.mock("../../../src/client/graphics/types/gizmo/colliderDebugGizmo", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/objectAttachmentEditGizmos", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/volumeEditGizmos", () => ({}));
vi.mock("../../../src/client/voxel/util/restrictedZoneOutlineUtil", () => ({}));
vi.mock("../../../src/client/graphics/particle/util/particleTriggerUtil", () => ({}));
vi.mock("../../../src/client/audio/util/audioTriggerUtil", () => ({}));
vi.mock("../../../src/client/graphics/types/gizmo/genericWorldSpaceGizmos", () => ({
    preloadGenericWorldSpaceGizmos: async () => {},
}));

import "../../../src/shared/room/roomMapDependencies";
import App from "../../../src/client/app";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import DoorGameObject from "../../../src/client/object/types/gameObject/doorGameObject";
import RoomEditorUtil from "../../../src/client/singlePlayer/util/roomEditorUtil";
import RoomTemplateUtil from "../../../src/client/singlePlayer/util/roomTemplateUtil";
import { connectionStateObservable, debugPanelOpenObservable, notificationMessageObservable,
    popupStateObservable, underMaintenanceObservable } from "../../../src/client/system/clientObservables";
import { endClientProcess, ongoingClientProcessExists,
    tryStartClientProcess } from "../../../src/client/system/types/clientProcess";
import DebugPanelUtil from "../../../src/client/system/util/debugPanelUtil";
import VersionSyncUtil from "../../../src/client/system/util/versionSyncUtil";
import PopupState from "../../../src/client/ui/types/popupState";
import PopupUtil from "../../../src/client/ui/util/popupUtil";
import SocketUserContext from "../../../src/server/sockets/types/socketUserContext";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodableData from "../../../src/shared/networking/types/encodableData";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectGroup from "../../../src/shared/object/types/objectGroup";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectPathSignal from "../../../src/shared/object/types/setObjectPathSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import { SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import RequestRoomChangeSignal from "../../../src/shared/room/types/requestRoomChangeSignal";
import Room from "../../../src/shared/room/types/room";
import RoomChangedSignal from "../../../src/shared/room/types/roomChangedSignal";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomGenerationUtil from "../../../src/shared/room/util/roomGenerationUtil";
import RoomPrefsUtil from "../../../src/shared/room/util/roomPrefsUtil";
import { COLLISION_LAYER_MAX, HEALTH_ROUTE_PATH, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, ROOM_EDITOR_SINGLE_PLAYER_MODE,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../../src/shared/voxel/types/voxelQuadsRuntimeMemory";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import ClientVoxelManager from "../../../src/client/voxel/clientVoxelManager";
import { MockSocket } from "../helpers/mockSocket";
import { createTestRoom } from "../helpers/roomContent";

const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "admin@test.com", "");
const PAGE_BUILD = "page-build";
const ENV = {mode: "dev", serverType: "Staging", userString: ADMIN.toString(), socket_server_url: "http://socket.test",
    rest_api_server_url: "http://api.test", static_server_url: "http://static.test", assets_url: "http://assets.test",
    gitCommit: PAGE_BUILD, targetRoomID: "from-url", cameraToken: "", watchedUserID: "", loginCount: 0,
    sign_in_providers: []};
const ASSETS_ROOT_PATH = path.join(process.cwd(), "../public/app/assets");

const EDITOR = ROOM_EDITOR_SINGLE_PLAYER_MODE;
const ASKED_FOR_EDITOR = {roomID: EDITOR, allowFallback: false, destinationDoorLabel: ""};
const QUESTION = "The room being edited will be lost unless it has been saved. Do you really want to proceed?";
const WEB_PAGE = "https://thingspool.net/library.html";

// What the client showed and did, as it went.
const connectionStates: string[] = [];
const notifications: (string | null)[] = [];
const popups: PopupState[] = [];
const fetched: string[] = [];
// The build the server says it runs.
let serverBuild = PAGE_BUILD;

/** The server's health route, and the assets a room file is fetched from. */
async function fetchStub(input: unknown): Promise<any>
{
    const url = String(input);
    fetched.push(url);
    if (url.endsWith(`/${HEALTH_ROUTE_PATH}`))
        return {ok: true, status: 200, json: async () => ({gitCommit: serverBuild})};

    const filePath = path.join(ASSETS_ROOT_PATH, new URL(url).pathname);
    if (!fs.existsSync(filePath))
        return {ok: false, status: 404};
    const bytes = fs.readFileSync(filePath);
    return {ok: true, status: 200,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)};
}

function fire(event: string, ...args: any[]): void
{
    for (const handler of fake.handlers[event] ?? [])
        handler(...args);
}

// The page's own events, which the client listens for on the window and the document.
const pageListeners: {[event: string]: (() => void)[]} = {};
const listen = (event: string, listener: () => void) => { (pageListeners[event] ??= []).push(listener); };
const page = {visibilityState: "visible", addEventListener: listen};

function fireOfPage(event: string): void
{
    for (const listener of pageListeners[event] ?? [])
        listener();
}

// The server's side of the socket, for the bytes it would send.
const serverSocket = new MockSocket(ADMIN);
const serverContext = new SocketUserContext(serverSocket as any);

/** Sends the client a signal as the server batches and encodes one. */
function send(signalType: string, signal: EncodableData): void
{
    serverSocket.clearEmitted();
    serverContext.addPendingSignalToUser(signalType, signal);
    serverContext.processAllPendingSignalsToUser();
    for (const {event, data} of serverSocket.emitted)
        fire(event, data);
}

/** Lets the client finish whatever it has begun. */
async function settle(): Promise<void>
{
    for (let i = 0; i < 20; ++i)
        await vi.advanceTimersByTimeAsync(1);
}

/** Lets every wait between two requests for a room go by (see SocketsClient.requestRoomChange). */
async function waitOutRequests(): Promise<void>
{
    await vi.advanceTimersByTimeAsync(10_000);
}

const hubRoom = () => createTestRoom("hub", "Hub", RoomTypeEnumMap.Hub);

// A single-player room as the server sends one: who it is, with nothing in it (see ServerRoomManager).
const editorRoom = () => new Room(EDITOR, EDITOR, RoomTypeEnumMap.SinglePlayer, "", "", "",
    RoomPrefsUtil.getDefaultPrefsString(), "", new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));

/** Has the server send the room, and the client do what it will with it. */
async function arrive(room: Room): Promise<void>
{
    send("roomChangedSignal", new RoomChangedSignal(new RoomRuntimeMemory(room, {})));
    await settle();
}

const isIn = (roomID: string) => App.getCurrentRoom()?.id == roomID;

/** Puts the client in the hub or the editor as a room it asked for, with nothing under way; hands the room back. */
async function putIn(roomID: string): Promise<Room>
{
    if (!isIn(roomID))
    {
        tryStartClientProcess("roomChange", 1, 0); // As whoever asks for a room does.
        await arrive((roomID == EDITOR) ? editorRoom() : hubRoom());
        await waitOutRequests();
    }
    expect(App.getCurrentRoom()?.id).toBe(roomID);
    expect(ongoingClientProcessExists()).toBe(false);
    return App.getCurrentRoom()!;
}

/** The rooms the client asked the server for, in order. */
function sentRequests(): {roomID: string, allowFallback: boolean, destinationDoorLabel: string}[]
{
    return fake.state.sent.filter(sent => sent.event == "requestRoomChangeSignal")
        .map(sent => RequestRoomChangeSignal.decode(new BufferState(sent.bytes)) as RequestRoomChangeSignal)
        .map(({roomID, allowFallback, destinationDoorLabel}) => ({roomID, allowFallback, destinationDoorLabel}));
}

/** The doors those requests named as gone through. */
function sentExitDoorIds(): string[]
{
    return fake.state.sent.filter(sent => sent.event == "requestRoomChangeSignal")
        .map(sent => (RequestRoomChangeSignal.decode(new BufferState(sent.bytes)) as RequestRoomChangeSignal).exitDoorId);
}

/** All the client says with a connection it makes. */
function getWholeHandshake(): {[key: string]: unknown}
{
    let handshake: {[key: string]: unknown} = {};
    fake.state.options.auth((data: {[key: string]: unknown}) => { handshake = data; });
    return handshake;
}

/** What it says of where its user is (see RoomPickerUtil). */
function getHandshake(): unknown
{
    const {page: _page, drop: _drop, ...rest} = getWholeHandshake();
    return rest;
}

/** The question the popup on top asks, if it asks one. */
function getQuestion(): string | undefined
{
    const top = popups[popups.length - 1];
    return (top?.popupType == "confirm") ? top.params.message : undefined;
}

function answer(yes: boolean): void
{
    const top = popups[popups.length - 1];
    if (top?.popupType != "confirm")
        throw new Error("No question is being asked.");
    (yes ? top.params.onConfirm : top.params.onCancel)();
}

/** A door wired to another room, as far as travelling through one goes. */
function makeDoor(): DoorGameObject
{
    const params = new AddObjectSignal("a-room", ADMIN.id, ADMIN.userName, ObjectTypeConfigMap.getIndexByType("Door"),
        "a-door", new ObjectTransform({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}));
    params.metadata[ObjectMetadataKeyEnumMap.DestinationRoomId] = new EncodableByteString("elsewhere");
    params.metadata[ObjectMetadataKeyEnumMap.DestinationDoorLabel] = new EncodableByteString("Side Door");
    return Object.assign(Object.create(DoorGameObject.prototype), {params});
}

/** That door once an admin has led it out of the game, to a web page. */
function makeWebPageDoor(): DoorGameObject
{
    const door = makeDoor();
    door.params.metadata[ObjectMetadataKeyEnumMap.DestinationUrl] = new EncodableByteString(WEB_PAGE);
    return door;
}

beforeAll(async () => {
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"]});
    vi.stubGlobal("window", {location: {href: "", reload: vi.fn()}, history: {replaceState() {}}, addEventListener: listen});
    vi.stubGlobal("document", page);
    vi.stubGlobal("navigator", {userAgent: "", onLine: true});
    vi.stubGlobal("fetch", fetchStub);

    connectionStateObservable.addListener("test", (state: string) => { connectionStates.push(state); });
    notificationMessageObservable.addListener("test", (message: string | null) => { notifications.push(message); });
    popupStateObservable.addListener("test", (state: PopupState) => {
        if (state.popupType != "none")
            popups.push(state);
        else
            popups.pop();
    });

    // The page as it comes up: the socket connects, and the server sends the room it picked.
    App.setEnv(ENV);
    SocketsClient.init(ENV);
    fake.state.connected = true;
    fire("connect");
    await arrive(hubRoom());
    expect(isIn("hub")).toBe(true);
});

afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    // With nothing left under way or on screen from the test before.
    await waitOutRequests();
    for (const processName of ["roomChange", "reconnect", "pageTerminated"])
    {
        while (ongoingClientProcessExists(processName))
            endClientProcess(processName);
    }
    while (popups.length > 0)
        PopupUtil.closePopup();
    fake.state.connected = true;
    fake.state.sent.length = 0;
    fake.state.ended = 0;
    fake.socket.sendBuffer = [];
    page.visibilityState = "visible";
    fireOfPage("visibilitychange");
    connectionStates.length = 0;
    notifications.length = 0;
    fetched.length = 0;
    serverBuild = PAGE_BUILD;
    window.location.href = "";
    vi.mocked(window.location.reload).mockClear();
});

describe("the room editor keeping its room", () => {
    it("turns away a room the server sends unasked, and tells it where the user still is", async () => {
        const room = await putIn(EDITOR);

        await arrive(hubRoom());

        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
        expect(ongoingClientProcessExists()).toBe(false);
        expect(sentRequests()).toEqual([ASKED_FOR_EDITOR]);
    });

    it("gives it up for a new room only once that is laid out and its user says so, then opens on that one", async () => {
        await putIn(EDITOR);
        const params = {...RoomGenerationUtil.getDefaultParams(), hasCeiling: false};

        RoomEditorUtil.openNewRoom();
        expect(popups).toEqual([{popupType: "roomTemplate"}]);
        RoomTemplateUtil.generate(params);
        expect(getQuestion()).toBe(QUESTION);
        answer(false);
        expect(popups).toEqual([{popupType: "roomTemplate"}]);
        expect(sentRequests()).toEqual([]);

        RoomTemplateUtil.generate(params);
        answer(true);
        expect(popups).toEqual([]);
        expect(sentRequests()).toEqual([ASKED_FOR_EDITOR]);

        await arrive(editorRoom());
        expect(VoxelQueryUtil.isVoxelBlockPresentAt(App.getCurrentRoom()!.voxelGrid.voxels, NUM_VOXEL_ROWS / 2,
            NUM_VOXEL_COLS / 2, COLLISION_LAYER_MAX), "the room was not the one laid out").toBe(false);
    });

    it("lays out no new room for anyone but an admin", async () => {
        await putIn("hub");
        const getUser = vi.spyOn(App, "getUser")
            .mockReturnValue(new User("a-member", "Member", UserTypeEnumMap.Member, "member@test.com", ""));
        RoomEditorUtil.openNewRoom();
        getUser.mockRestore();
        expect(popups).toEqual([]);
    });
});

describe("the debug panel, which a line of chat opens", () => {
    afterEach(() => debugPanelOpenObservable.set(false));

    it("opens in a multiplayer room on that line, whatever its case, which isn't then said", async () => {
        await putIn("hub");
        expect(DebugPanelUtil.tryOpenByChat("hello there")).toBe(false);
        expect(debugPanelOpenObservable.peek()).toBe(false);

        expect(DebugPanelUtil.tryOpenByChat(" :DEBUG ")).toBe(true);
        expect(debugPanelOpenObservable.peek()).toBe(true);
    });
});

describe("the game being shut to all but admins", () => {
    it("is known as the server last said it, in the editor and a multiplayer room alike, through a lost connection",
        async () => {
        expect(underMaintenanceObservable.peek()).toBe(false);
        for (const [roomID, sentRoom] of [[EDITOR, editorRoom], ["hub", hubRoom]] as const)
        {
            await putIn(roomID);
            fire("maintenance", true);
            fire("disconnect", "transport close");
            expect(underMaintenanceObservable.peek()).toBe(true);

            fire("connect");
            fire("maintenance", false);
            expect(underMaintenanceObservable.peek()).toBe(false);
            await arrive(sentRoom());
        }
    });
});

describe("a connection that drops, and is made again", () => {
    // The room the server sends a connection it took up again, where it kept the user (see SeatHoldUtil).
    const keptRoom = (room: Room, build: string = PAGE_BUILD) =>
        new RoomChangedSignal(new RoomRuntimeMemory(room, {}), true, build);

    function drop(reason: string = "transport close", details?: unknown): void
    {
        fake.state.connected = false;
        fire("disconnect", reason, details);
    }

    function connectAgain(): void
    {
        fake.state.connected = true;
        fire("connect");
    }

    it("takes up the room on screen again, brought up to date, where the server kept the user", async () => {
        const room = await putIn("hub");
        vi.mocked(ClientVoxelManager.takeGrid).mockClear();
        vi.mocked(ClientObjectManager.resync).mockClear();
        drop();
        connectAgain();

        const sent = hubRoom();
        sent.roomName = "Renamed";
        send("roomChangedSignal", keptRoom(sent));
        await settle();

        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
        expect(room.roomName).toBe("Renamed");
        expect(vi.mocked(ClientVoxelManager.takeGrid).mock.calls.map(([shown]) => shown === room)).toEqual([true]);
        expect(vi.mocked(ClientObjectManager.resync).mock.calls.map(([shown]) => shown === room)).toEqual([true]);
        expect(ongoingClientProcessExists()).toBe(false);
        expect(connectionStates.at(-1)).toBe("connected");
    });

    it("loads the room anew where the server that kept the user runs a build other than the page's", async () => {
        const room = await putIn("hub");
        drop();
        connectAgain();

        send("roomChangedSignal", keptRoom(hubRoom(), "newer-build"));
        await settle();

        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn("hub")).toBe(true);
        expect(ongoingClientProcessExists()).toBe(false);
    });

    it("lets go of the moves made without a connection, and of those waiting to be sent as it drops, but nothing else",
        async () => {
        await putIn("hub");
        fake.socket.sendBuffer = ["setObjectTransformSignal", "setObjectMetadataSignal", "setObjectPathSignal"]
            .map(event => ({data: [event, new ArrayBuffer(1)]}));

        drop("ping timeout");
        expect(fake.socket.sendBuffer.map(packet => packet.data[0])).toEqual(["setObjectMetadataSignal"]);

        SocketsClient.emitSetObjectTransformSignal(new SetObjectTransformSignal("hub", "a-player",
            new ObjectTransform({x: 1, y: 0, z: 1}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}), false));
        SocketsClient.emitSetObjectPathSignal(new SetObjectPathSignal("hub", "a-player", []));
        SocketsClient.emitSetObjectMetadataSignal(new SetObjectMetadataSignal("hub", "a-player",
            ObjectMetadataKeyEnumMap.Activity, SpeakerActivityEnumMap.Typing));
        await settle();
        expect(fake.state.sent.map(({event}) => event)).toEqual(["setObjectMetadataSignal"]);
    });
});

describe("a multiplayer room, where the connection matters as it did", () => {
    it("is left for a web page through a door that leads to one, without a question, whatever room the door names, by " +
        "the door, and nothing more is said", async () => {
        await putIn("hub");

        makeWebPageDoor().enter();

        expect(popups).toHaveLength(0);
        expect(window.location.href).toBe(WEB_PAGE);
        // Out of the room by the door, into none (see ServerRoomManager.onRequestRoomChangeSignalReceived), which no
        // room comes after.
        expect(sentRequests()).toEqual([{roomID: "", allowFallback: false, destinationDoorLabel: ""}]);
        expect(sentExitDoorIds()).toEqual(["a-door"]);
        expect(ongoingClientProcessExists("roomChange")).toBe(false);
        // The page is done with: the loading screen covers it, and what it would say of itself as it goes stays unsaid.
        expect(ongoingClientProcessExists("pageTerminated")).toBe(true);
        SocketsClient.emitSetObjectMetadataSignal(new SetObjectMetadataSignal("hub", "a-player",
            ObjectMetadataKeyEnumMap.Activity, SpeakerActivityEnumMap.Away));
        expect(fake.state.sent).toHaveLength(1);

        // Nor is one that names no room locked.
        window.location.href = "";
        const unwired = makeWebPageDoor();
        delete unwired.params.metadata[ObjectMetadataKeyEnumMap.DestinationRoomId];
        unwired.enter();

        expect(notifications).toEqual([]);
        expect(window.location.href).toBe(WEB_PAGE);
    });

    it("waits out a dropped connection, and then for the room the server sends", async () => {
        const room = await putIn("hub");

        fake.state.connected = false;
        fire("disconnect", "transport close");
        expect(connectionStates).toEqual(["reconnecting"]);
        expect(ongoingClientProcessExists("reconnect")).toBe(true);

        expect(getHandshake()).toMatchObject({targetRoomID: "", roomEditorOpen: false});
        fake.state.connected = true;
        fire("connect");
        expect(connectionStates).toEqual(["reconnecting", "connected"]);
        expect(ongoingClientProcessExists("reconnect")).toBe(false);
        expect(ongoingClientProcessExists("roomChange")).toBe(true);

        await arrive(hubRoom());
        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn("hub")).toBe(true);
        expect(ongoingClientProcessExists()).toBe(false);
    });

    // The last two leave the client waiting to reload for good, so nothing may come after them.

    it("is reloaded for a newer build", async () => {
        await putIn("hub");
        serverBuild = "newer-build";

        await VersionSyncUtil.reloadIfOutdated(PAGE_BUILD);

        expect(window.location.reload).toHaveBeenCalledTimes(1);
    });

    it("is reloaded once the server that ended the connection is back", async () => {
        await putIn("hub");

        fake.state.connected = false;
        fire("disconnect", "io server disconnect");
        await vi.advanceTimersByTimeAsync(3000);

        expect(fetched).toContain(`/${HEALTH_ROUTE_PATH}`);
        expect(window.location.reload).toHaveBeenCalledTimes(1);
    });
});
