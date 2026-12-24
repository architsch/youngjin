/**
 * Scenario tests: the room editor keeping its room (see @docs/networking/single_player_mode.md).
 * The real client (App, SocketsClient, RoomEditorUtil, VersionSyncUtil, a door) over a socket the tests play
 * the server on, which sends rooms as the server encodes them. In the editor: a room nobody asked for is turned
 * away and the server told where the user is; nothing the connection does there waits, reloads or redirects; a
 * room is asked for only over a connection; and the editor is left, for a new room or through a door, only on
 * a Yes. In a multiplayer room every one of those stays as it was. The room the page's address names stays in the
 * address and in reconnections until another room is entered. In either, the page goes by what the server last said of
 * the game being shut to all but admins. A connection made again takes up the room on screen where the server kept the
 * user, in the page's own build and formats, and goes on in a single-player room; it lets go of moves made without
 * one, and tells how the last dropped. The page ends its connection itself as it is left. A room that arrives sets the
 * server's clock for the page.
 */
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
import ServerClockUtil from "../../../src/client/system/util/serverClockUtil";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import DoorGameObject from "../../../src/client/object/types/gameObject/doorGameObject";
import RoomEditorUtil from "../../../src/client/singlePlayer/util/roomEditorUtil";
import { connectionStateObservable, debugPanelOpenObservable, notificationMessageObservable,
    popupStateObservable, underMaintenanceObservable } from "../../../src/client/system/clientObservables";
import { endClientProcess, ongoingClientProcessExists,
    tryStartClientProcess } from "../../../src/client/system/types/clientProcess";
import DebugPanelUtil from "../../../src/client/system/util/debugPanelUtil";
import PageLeaveUtil, { UNASKED_LEAVE_MS } from "../../../src/client/system/util/pageLeaveUtil";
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
import RoomFile from "../../../src/shared/room/types/roomFile";
import RoomRuntimeMemory from "../../../src/shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import RoomPrefsUtil from "../../../src/shared/room/util/roomPrefsUtil";
import SinglePlayerModeConfigMap from "../../../src/shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { HEALTH_ROUTE_PATH, ROOM_EDITOR_SINGLE_PLAYER_MODE, TUTORIAL_SINGLE_PLAYER_MODE,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import VoxelGrid from "../../../src/shared/voxel/types/voxelGrid";
import VoxelQuadsRuntimeMemory from "../../../src/shared/voxel/types/voxelQuadsRuntimeMemory";
import ClientVoxelManager from "../../../src/client/voxel/clientVoxelManager";
import { MockSocket } from "../helpers/mockSocket";
import { createTestRoom } from "../helpers/roomContent";

const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "admin@test.com", "");
const PAGE_BUILD = "page-build";
const ENV = {mode: "dev", serverType: "Staging", userString: ADMIN.toString(), socket_server_url: "http://socket.test",
    rest_api_server_url: "http://api.test", static_server_url: "http://static.test", assets_url: "http://assets.test",
    gitCommit: PAGE_BUILD, targetRoomID: "from-url", cameraToken: "", watchedUserID: "", sign_in_providers: []};
const ASSETS_ROOT_PATH = path.join(process.cwd(), "../public/app/assets");

const EDITOR = ROOM_EDITOR_SINGLE_PLAYER_MODE;
const ASKED_FOR_EDITOR = {roomID: EDITOR, allowFallback: false, destinationDoorLabel: ""};
const QUESTION = "The room being edited will be lost unless it has been saved. Do you really want to proceed?";
const WEB_PAGE = "https://thingspool.net/library.html";
const UNREACHABLE = "The server can't be reached right now.";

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

function fireOfManager(event: string): void
{
    for (const handler of fake.managerHandlers[event] ?? [])
        handler();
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

    // Past every wait between two requests, with nothing left under way or on screen from the test before.
    await vi.advanceTimersByTimeAsync(10_000);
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

    it("turns away its own room sent again unasked, with nothing to tell", async () => {
        const room = await putIn(EDITOR);

        await arrive(editorRoom());

        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
        expect(sentRequests()).toEqual([]);
        expect(fetched).toEqual([]);
    });

    it("opens the file its user asked for, in place of the room being edited", async () => {
        const room = await putIn(EDITOR);
        const tutorialFile = new Uint8Array(fs.readFileSync(path.join(ASSETS_ROOT_PATH, "rooms",
            `${SinglePlayerModeConfigMap[TUTORIAL_SINGLE_PLAYER_MODE].roomPath}${RoomFile.FILE_EXTENSION}`)));
        const numObjects = Object.keys(room.objectById).length;

        RoomEditorUtil.openRoomFile(tutorialFile, "kept.room");
        expect(sentRequests()).toEqual([ASKED_FOR_EDITOR]);
        expect(ongoingClientProcessExists("roomChange")).toBe(true);
        await arrive(editorRoom());

        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn(EDITOR)).toBe(true);
        expect(Object.keys(App.getCurrentRoom()!.objectById).length).toBeGreaterThan(numObjects);
        expect(RoomEditorUtil.getEditedFileName()).toBe("kept.room");
        expect(ongoingClientProcessExists()).toBe(false);
    });

    it("puts up no wait when the connection drops, whoever dropped it", async () => {
        await putIn(EDITOR);

        for (const reason of ["transport close", "ping timeout", "io server disconnect"])
        {
            fake.state.connected = false;
            fire("disconnect", reason);
        }

        expect(connectionStates).not.toContain("reconnecting");
        expect(ongoingClientProcessExists()).toBe(false);
    });

    it("is not reloaded once the server that ended the connection is back", async () => {
        await putIn(EDITOR);

        fake.state.connected = false;
        fire("disconnect", "io server disconnect");
        await vi.advanceTimersByTimeAsync(120_000);

        expect(fetched).toEqual([]);
        expect(window.location.reload).not.toHaveBeenCalled();
    });

    it("is not reloaded once the server it couldn't reconnect to is back", async () => {
        await putIn(EDITOR);

        fake.state.connected = false;
        fire("disconnect", "transport close");
        fireOfManager("reconnect_failed");
        await vi.advanceTimersByTimeAsync(120_000);

        expect(fetched).toEqual([]);
        expect(window.location.reload).not.toHaveBeenCalled();
    });

    it("says where its user is as the connection comes back, and waits for no room", async () => {
        const room = await putIn(EDITOR);
        fake.state.connected = false;
        fire("disconnect", "transport close");

        // The page's own room was dropped once the user came into another (see "the room the page's address names").
        expect(getHandshake()).toEqual({targetRoomID: "", roomEditorOpen: true});
        fake.state.connected = true;
        fire("connect");
        expect(ongoingClientProcessExists()).toBe(false);

        // What the server then sends a client it leaves in the editor (see RoomPickerUtil).
        await arrive(editorRoom());
        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
        expect(sentRequests()).toEqual([]);
        expect(fetched).toEqual([]);
        expect(connectionStates).not.toContain("reconnecting");
    });

    it("is neither redirected, nor reloaded for a newer build", async () => {
        await putIn(EDITOR);
        serverBuild = "newer-build";

        fire("forceRedirect", "http://static.test/error/auth-duplication");
        fire("connect_error", new Error("http://static.test/error/auth-failure"));
        await VersionSyncUtil.reloadIfOutdated(PAGE_BUILD);

        expect(window.location.href).toBe("");
        expect(window.location.reload).not.toHaveBeenCalled();
    });

    it("asks the server for nothing without a connection, and says why", async () => {
        const room = await putIn(EDITOR);
        fake.state.connected = false;

        RoomEditorUtil.openRoomFile(new Uint8Array([1, 2, 3]), "unopened.room");
        makeDoor().enter();
        answer(true);
        await settle();

        expect(notifications).toEqual([UNREACHABLE, UNREACHABLE]);
        expect(sentRequests()).toEqual([]);
        expect(ongoingClientProcessExists()).toBe(false);
        // Nor is the file left for whichever room the editor loads next.
        expect(RoomEditorUtil.takeFileToOpen(room)).toBeNull();
        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
    });

    it("asks before a new room takes the place of the one being edited", async () => {
        await putIn(EDITOR);

        RoomEditorUtil.openNewRoom();
        expect(getQuestion()).toBe(QUESTION);
        answer(false);
        expect(popups).toHaveLength(0);
        expect(sentRequests()).toEqual([]);

        RoomEditorUtil.openNewRoom();
        answer(true);
        expect(popups).toHaveLength(0);
        expect(sentRequests()).toEqual([ASKED_FOR_EDITOR]);
    });

    it("asks before a door takes its user out of it", async () => {
        await putIn(EDITOR);
        const door = makeDoor();

        door.enter();
        expect(getQuestion()).toBe(QUESTION);
        answer(false);
        expect(popups).toHaveLength(0);
        expect(sentRequests()).toEqual([]);

        door.enter();
        answer(true);
        expect(sentRequests()).toEqual([{roomID: "elsewhere", allowFallback: false, destinationDoorLabel: "Side Door"}]);

        // The room the door leads to is then one the user asked for.
        await arrive(hubRoom());
        expect(isIn("hub")).toBe(true);
    });

    it("asks before a door takes its user out of the game, to a web page, and has the browser ask nothing more", async () => {
        await putIn(EDITOR);
        const door = makeWebPageDoor();

        door.enter();
        expect(getQuestion()).toBe(QUESTION);
        answer(false);
        expect(popups).toHaveLength(0);
        expect(window.location.href).toBe("");
        expect(PageLeaveUtil.isLeavingUnasked()).toBe(false);

        door.enter();
        answer(true);
        expect(window.location.href).toBe(WEB_PAGE);
        // The page, whatever room the door names, and no room on the server to leave by the door.
        expect(sentRequests()).toEqual([]);
        // The browser's own question about leaving (see usePageLeaveWarning) stays down while the page goes, and no longer.
        expect(PageLeaveUtil.isLeavingUnasked()).toBe(true);
        await vi.advanceTimersByTimeAsync(UNASKED_LEAVE_MS);
        expect(PageLeaveUtil.isLeavingUnasked()).toBe(false);
    });
});

describe("the debug panel, which only a line of chat opens", () => {
    afterEach(() => debugPanelOpenObservable.set(false));

    it("opens in a multiplayer room on that line, whatever its case, which isn't then said", async () => {
        await putIn("hub");
        expect(DebugPanelUtil.tryOpenByChat("hello there")).toBe(false);
        expect(debugPanelOpenObservable.peek()).toBe(false);

        expect(DebugPanelUtil.tryOpenByChat(" :DEBUG ")).toBe(true);
        expect(debugPanelOpenObservable.peek()).toBe(true);
    });

    it("is had in the room editor, which needs its commands, and in no other single-player room", () => {
        const mode = new Room("a-mode", "A Mode", RoomTypeEnumMap.SinglePlayer, "", "", "default",
            RoomPrefsUtil.getDefaultPrefsString(), "", new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));
        expect(DebugPanelUtil.isAvailable(editorRoom())).toBe(true);
        expect(DebugPanelUtil.isAvailable(mode)).toBe(false);
        expect(DebugPanelUtil.isAvailable(undefined)).toBe(false);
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

    const tutorialRoom = () => new Room(TUTORIAL_SINGLE_PLAYER_MODE, TUTORIAL_SINGLE_PLAYER_MODE,
        RoomTypeEnumMap.SinglePlayer, "", "", "", RoomPrefsUtil.getDefaultPrefsString(), "",
        new VoxelGrid([], new VoxelQuadsRuntimeMemory()), new ObjectGroup([]));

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

    it("loads the room anew where its blocks come in a format older than the page's", async () => {
        const room = await putIn("hub");
        const pageFormatVersion = VoxelGrid.latestFormatVersion + 1;
        const formatVersion = vi.spyOn(VoxelGrid, "latestFormatVersion", "get").mockReturnValue(pageFormatVersion);
        drop();
        connectAgain();

        send("roomChangedSignal", keptRoom(hubRoom()));
        await settle();
        formatVersion.mockRestore();

        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn("hub")).toBe(true);
    });

    it("loads the room anew where the server sends it again without having kept the user, its build the page's",
        async () => {
        const room = await putIn("hub");
        drop();
        connectAgain();

        send("roomChangedSignal", new RoomChangedSignal(new RoomRuntimeMemory(hubRoom(), {}), false, PAGE_BUILD));
        await settle();

        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn("hub")).toBe(true);
        expect(ongoingClientProcessExists()).toBe(false);
    });

    it("goes on in the single-player room it was in, which the server held nothing of", async () => {
        tryStartClientProcess("roomChange", 1, 0);
        await arrive(tutorialRoom());
        const room = App.getCurrentRoom()!;
        expect(room.id).toBe(TUTORIAL_SINGLE_PLAYER_MODE);
        fetched.length = 0;
        drop();
        connectAgain();

        await arrive(tutorialRoom());

        expect(App.getCurrentRoom() === room, "the room was replaced").toBe(true);
        expect(fetched.filter(url => !url.endsWith(`/${HEALTH_ROUTE_PATH}`))).toEqual([]);
        expect(ongoingClientProcessExists()).toBe(false);

        // Sent with the connection as it was, it is loaded anew, as any room is.
        tryStartClientProcess("roomChange", 1, 0);
        await arrive(tutorialRoom());
        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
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

    it("tells the next connection how the last one dropped, and names the page the same in each", async () => {
        await putIn("hub");
        const pageID = getWholeHandshake().page;
        expect(pageID).toEqual(expect.any(String));
        expect(pageID).not.toBe("");

        drop("ping timeout");
        expect(getWholeHandshake().drop).toEqual({reason: "ping timeout", hidden: false, offline: false, downMs: 0});

        connectAgain();
        page.visibilityState = "hidden";
        fireOfPage("visibilitychange");
        await vi.advanceTimersByTimeAsync(4000);
        fireOfPage("offline");
        drop("transport close", {description: "websocket connection closed", context: {code: 1006}});
        await vi.advanceTimersByTimeAsync(2500);

        expect(getWholeHandshake()).toEqual(expect.objectContaining({page: pageID, drop: {reason: "transport close",
            detail: "websocket connection closed", closeCode: 1006, hidden: true, hiddenMs: 4000, offline: true,
            downMs: 2500}}));

        connectAgain();
        expect(getWholeHandshake().page).toBe(pageID);
        expect(getWholeHandshake().drop).toBeUndefined();
    });

    it("ends its connection itself as the page is left, once", async () => {
        await putIn("hub");

        fireOfPage("pagehide");
        expect(fake.state.ended).toBe(1);
        expect(ongoingClientProcessExists("pageTerminated")).toBe(true);

        fireOfPage("pagehide");
        expect(fake.state.ended).toBe(1);
    });
});

describe("a multiplayer room, where the connection matters as it did", () => {
    it("brings the server's clock with it, which the page goes by from then on, however far its own is out", async () => {
        const ahead = 3 * 60 * 60 * 1000;
        const sentAt = Date.now();
        send("roomChangedSignal", new RoomChangedSignal(new RoomRuntimeMemory(hubRoom(), {}), false, "", sentAt + ahead));
        await settle();

        // (Set as the room was read, which the test's clock may have moved on to.)
        const readAhead = ServerClockUtil.now() - Date.now();
        expect(readAhead).toBeLessThanOrEqual(ahead);
        expect(readAhead).toBeGreaterThanOrEqual(ahead - (Date.now() - sentAt));
        ServerClockUtil.sync(Date.now());
    });

    it("is left for the editor without a question, by an admin alone", async () => {
        await putIn("hub");

        App.getUser().userType = UserTypeEnumMap.Member;
        RoomEditorUtil.openNewRoom();
        App.getUser().userType = UserTypeEnumMap.Admin;
        expect(notifications).toEqual(["Only an admin can edit single-player rooms."]);
        expect(sentRequests()).toEqual([]);

        RoomEditorUtil.openNewRoom();
        expect(popups).toHaveLength(0);
        expect(sentRequests()).toEqual([ASKED_FOR_EDITOR]);
    });

    it("is left through a door without a question", async () => {
        await putIn("hub");

        makeDoor().enter();

        expect(popups).toHaveLength(0);
        expect(sentRequests()).toEqual([{roomID: "elsewhere", allowFallback: false, destinationDoorLabel: "Side Door"}]);
        expect(sentExitDoorIds()).toEqual(["a-door"]);
        expect(ongoingClientProcessExists("roomChange")).toBe(true);
    });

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

    it("is left for a web page without a connection too, keeping no word of the door to send once one comes back, " +
        "when it would take the user out of the room they came back to", async () => {
        await putIn("hub");
        fake.state.connected = false;

        makeWebPageDoor().enter();

        expect(window.location.href).toBe(WEB_PAGE);
        expect(fake.state.sent).toEqual([]);
        expect(notifications).toEqual([]);
    });

    it("waits out a dropped connection, and then for the room the server sends", async () => {
        const room = await putIn("hub");

        fake.state.connected = false;
        fire("disconnect", "transport close");
        expect(connectionStates).toEqual(["reconnecting"]);
        expect(ongoingClientProcessExists("reconnect")).toBe(true);

        expect(getHandshake()).toEqual({targetRoomID: "", roomEditorOpen: false});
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

    it("keeps the room the page's address names, in the address and in reconnections, until another is entered",
        async () => {
        // The page opened at that room's address. (The page in these tests came up in a hub instead, which had
        // dropped it already.)
        App.getEnv().targetRoomID = "from-url";
        const addresses = vi.spyOn(window.history, "replaceState");
        const lastAddress = () => addresses.mock.calls.at(-1)?.[2];
        const enter = async (room: Room) => {
            tryStartClientProcess("roomChange", 1, 0);
            await arrive(room);
        };

        await enter(createTestRoom("from-url", "Named", RoomTypeEnumMap.Regular));
        expect(lastAddress()).toBe("/from-url");
        expect(getHandshake()).toEqual({targetRoomID: "from-url", roomEditorOpen: false});

        await enter(hubRoom());
        expect(lastAddress()).toBe("/");
        expect(getHandshake()).toEqual({targetRoomID: "", roomEditorOpen: false});

        // For good: coming back by a door doesn't bring it back.
        await enter(createTestRoom("from-url", "Named", RoomTypeEnumMap.Regular));
        expect(lastAddress()).toBe("/");
        await enter(hubRoom());
    });

    it("gives way to a room the server sends unasked", async () => {
        // (A room reloaded with its users in it: see ServerRoomManager.loadRoomFile.)
        const room = await putIn("hub");

        await arrive(hubRoom());

        expect(App.getCurrentRoom() === room, "the room was kept").toBe(false);
        expect(isIn("hub")).toBe(true);
        expect(sentRequests()).toEqual([]);
    });

    it("is left for wherever the server redirects to", async () => {
        await putIn("hub");

        fire("forceRedirect", "http://static.test/error/auth-duplication");
        expect(window.location.href).toBe("http://static.test/error/auth-duplication");

        fire("connect_error", new Error("http://static.test/error/auth-failure"));
        expect(window.location.href).toBe("http://static.test/error/auth-failure");
    });

    it("isn't come back to where the server says so, sending it away or refusing it", async () => {
        await putIn("hub");
        const setItem = vi.fn();
        Object.assign(window, {sessionStorage: {setItem}});
        const refuse = (data?: object) =>
            fire("connect_error", Object.assign(new Error("http://static.test/error/refused"), {data}));

        fire("forceRedirect", "http://static.test/error/sent-away", false);
        refuse();
        expect(setItem).not.toHaveBeenCalled();

        fire("forceRedirect", "http://static.test/error/sent-away", true);
        refuse({noReturn: true});
        expect(setItem.mock.calls.map(([, url]) => url))
            .toEqual(["http://static.test/error/sent-away", "http://static.test/error/refused"]);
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
