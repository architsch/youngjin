/**
 * A page out of sight makes no connection, nor takes a dropped one up again, until it is shown, and one left hidden
 * lets go of its connection, but for an admin's (see AwayDisconnectUtil).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { AWAY_DISCONNECT_DELAY_MS } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

// The page as the browser reports it, whose it is, and the room the client is in.
const page = vi.hoisted(() => ({
    visibilityState: "visible",
    focused: true,
    userType: 0,
    roomType: 0,
    documentListeners: {} as {[event: string]: (() => void)[]},
    windowListeners: {} as {[event: string]: (() => void)[]},
    reconnectAttemptListeners: [] as (() => void)[],
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: {
        disconnect: vi.fn(),
        connect: vi.fn(),
        onReconnectAttempt: (listener: () => void) => { page.reconnectAttemptListeners.push(listener); },
    },
}));

vi.mock("../../../src/client/app", () => ({
    default: { getUser: () => ({ userType: page.userType }), getCurrentRoom: () => ({ roomType: page.roomType }) },
}));

let SocketsClient: { disconnect: ReturnType<typeof vi.fn>, connect: ReturnType<typeof vi.fn> };

/** Brings the page up as the client does, with a fresh AwayDisconnectUtil. */
async function load(visibilityState: "visible" | "hidden"): Promise<void>
{
    page.visibilityState = visibilityState;
    vi.resetModules();
    SocketsClient = (await import("../../../src/client/networking/client/socketsClient")).default as any;
    (await import("../../../src/client/system/util/awayDisconnectUtil")).default.install();
}

function fire(listeners: {[event: string]: (() => void)[]}, event: string): void
{
    for (const listener of listeners[event] ?? [])
        listener();
}

/** Another tab brought in front, or the window minimized. */
function hide(): void
{
    page.visibilityState = "hidden";
    fire(page.documentListeners, "visibilitychange");
}

function show(): void
{
    page.visibilityState = "visible";
    fire(page.documentListeners, "visibilitychange");
}

/** Socket.IO about to take a dropped connection up again. */
function attemptReconnect(): void
{
    for (const listener of page.reconnectAttemptListeners)
        listener();
}

beforeEach(() => {
    vi.useFakeTimers();
    // The mocked modules outlive vi.resetModules, calls and all.
    vi.clearAllMocks();
    page.focused = true;
    page.userType = UserTypeEnumMap.Member;
    page.roomType = RoomTypeEnumMap.Hub;
    page.documentListeners = {};
    page.windowListeners = {};
    page.reconnectAttemptListeners = [];
    vi.stubGlobal("document", {
        get visibilityState() { return page.visibilityState; },
        get hidden() { return page.visibilityState == "hidden"; },
        hasFocus: () => page.focused,
        addEventListener: (event: string, listener: () => void) => { (page.documentListeners[event] ??= []).push(listener); },
        removeEventListener: () => {},
    });
    vi.stubGlobal("window", {
        addEventListener: (event: string, listener: () => void) => { (page.windowListeners[event] ??= []).push(listener); },
        removeEventListener: () => {},
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("a page opened", () => {
    it("in sight connects at once", async () => {
        await load("visible");
        expect(SocketsClient.connect).toHaveBeenCalledTimes(1);
    });

    it("in the background connects only once it is shown, and is away like any other from then on", async () => {
        await load("hidden");
        vi.advanceTimersByTime(3 * AWAY_DISCONNECT_DELAY_MS);
        expect(SocketsClient.connect).not.toHaveBeenCalled();
        expect(SocketsClient.disconnect).not.toHaveBeenCalled();

        show();
        expect(SocketsClient.connect).toHaveBeenCalledTimes(1);
        hide();
        vi.advanceTimersByTime(AWAY_DISCONNECT_DELAY_MS);
        expect(SocketsClient.disconnect).toHaveBeenCalledTimes(1);
    });
});

describe("a page left hidden", () => {
    it("is disconnected once hidden for the delay, and connected again only when shown", async () => {
        await load("visible");
        hide();
        vi.advanceTimersByTime(AWAY_DISCONNECT_DELAY_MS - 1);
        expect(SocketsClient.disconnect).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(SocketsClient.disconnect).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(3 * AWAY_DISCONNECT_DELAY_MS);
        expect(SocketsClient.disconnect).toHaveBeenCalledTimes(1);
        // The first connection alone, made on loading.
        expect(SocketsClient.connect).toHaveBeenCalledTimes(1);

        show();
        expect(SocketsClient.connect).toHaveBeenCalledTimes(2);
        // Once taken up again, there is nothing more to take up.
        hide();
        show();
        expect(SocketsClient.connect).toHaveBeenCalledTimes(2);
    });

    it("keeps its connection in a single-player room, however long it is hidden", async () => {
        page.roomType = RoomTypeEnumMap.SinglePlayer;
        await load("visible");
        hide();
        vi.advanceTimersByTime(3 * AWAY_DISCONNECT_DELAY_MS);
        expect(SocketsClient.disconnect).not.toHaveBeenCalled();

        show();
        expect(SocketsClient.connect).toHaveBeenCalledTimes(1);
    });
});

describe("a dropped connection", () => {
    it("is taken up again at once while the page is in sight", async () => {
        await load("visible");
        attemptReconnect();
        expect(SocketsClient.disconnect).not.toHaveBeenCalled();
    });
});

describe("an admin's page", () => {
    it("connects and stays connected, however long it is out of sight", async () => {
        page.userType = UserTypeEnumMap.Admin;
        await load("hidden");
        attemptReconnect();
        show();
        hide();
        vi.advanceTimersByTime(3 * AWAY_DISCONNECT_DELAY_MS);
        expect(SocketsClient.connect).toHaveBeenCalledTimes(1);
        expect(SocketsClient.disconnect).not.toHaveBeenCalled();
    });
});
