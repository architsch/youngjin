/** FTUE (see @docs/networking/ftue.md). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// ─── Hoisted mock state (vi.mock factories are hoisted, so refs must be too) ─

// The client-side user the FTUE util reads and writes. Assigned per test.
const _clientUser = vi.hoisted(() => ({ current: null as any }));

// Every user command the client emitted, in order.
const _emittedUserCommands = vi.hoisted(() => [] as string[]);

// Whether the page is on a touch screen (see ChatFocusUtil). Assigned per test.
const _device = vi.hoisted(() => ({ touch: false }));

const _mockDBUserUtil = vi.hoisted(() => ({
    setFTUE: vi.fn(async () => ({ success: true, data: [] })),
    setSinglePlayerMode: vi.fn(async () => ({ success: true, data: [] })),
    findUserById: vi.fn(),
    lookUpUserById: vi.fn(async () => ({ success: true, data: [] })),
    fromDBType: vi.fn((u: any) => u),
    createUser: vi.fn(),
    updateLastLogin: vi.fn(),
    setLastRoomID: vi.fn(),
    savePlayerMetadata: vi.fn(),
    saveMultipleUsersPlayerMetadata: vi.fn(),
    upgradeGuestToMember: vi.fn(),
    deleteStaleGuestsByTier: vi.fn(),
    deleteAnonymousGuest: vi.fn(),
}));

// ─── Apply mocks ──────────────────────────────────────────────────────────
// The client util runs against a plain user object and a socket client that records sends.

vi.mock("../../../src/client/app", () => ({
    default: {
        getUser: () => _clientUser.current,
    },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: {
        emitUserCommandSignal: (signal: any) => { _emittedUserCommands.push(signal.message); },
    },
}));

vi.mock("../../../src/client/ui/util/chatFocusUtil", () => ({
    default: {
        keepsFocus: () => !_device.touch,
    },
}));

vi.mock("../../../src/server/db/util/dbUserUtil", () => ({
    default: _mockDBUserUtil,
}));

vi.mock("../../../src/server/db/util/dbSearchUtil", () => ({
    default: {
        rooms: { all: vi.fn(), withRoomType: vi.fn(), withRoomNameAndType: vi.fn() },
        users: { all: vi.fn(), withUserName: vi.fn(), withEmail: vi.fn(), withUserNameOrEmail: vi.fn() },
    },
}));

vi.mock("../../../src/client/networking/api/restAPI", () => ({
    default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock("../../../src/server/networking/util/addressUtil", () => ({
    default: {
        getErrorPageURL: (name: string) => `/error/${name}`,
        getEnvStaticURL: () => "http://localhost:3000",
        getEnvDynamicURL: () => "http://localhost:3000",
    },
}));

vi.mock("../../../src/server/user/util/userTokenUtil", () => ({
    default: {
        getUserIdFromToken: vi.fn(),
        addTokenForUserId: vi.fn(),
        clearToken: vi.fn(),
    },
}));

vi.mock("../../../src/server/user/util/userIdentificationUtil", () => ({
    default: {
        // A pre-set userString stands in for the auth middleware.
        identifyAnyUser: async (req: any, res: any, next: () => void) => {
            if (req.userString) next();
            else res.status(401).send("Unauthorized");
        },
        identifyRegisteredUser: async (req: any, res: any, next: () => void) => {
            if (req.userString) next();
            else res.status(401).send("Unauthorized");
        },
        // Nobody here is one; UserRouter needs it to load.
        identifyAdmin: async (_req: any, res: any) => {
            res.status(403).send("Forbidden");
        },
    },
}));

vi.mock("../../../src/server/system/util/latencySimUtil", () => ({
    default: {
        networkLatencyEnabled: false,
        dbLatencyEnabled: false,
        simulateNetworkLatency: async () => {},
        simulateDBLatency: async () => {},
        getConfigSummary: () => "",
    },
}));

// ─── Import after mocks ───────────────────────────────────────────────────

import FTUEUtil, { ENTER_KEY_COACH_MARK_DURATION_MS } from "../../../src/client/ui/util/ftueUtil";
import { FTUEElementCodeEnumMap } from "../../../src/shared/user/types/ftueElementCode";
import { screenCoachMarksObservable } from "../../../src/client/system/clientObservables";
import UserCommandUtil from "../../../src/server/user/util/userCommandUtil";
import UserCommandSignal from "../../../src/shared/user/types/userCommandSignal";
import UserRouter from "../../../src/server/networking/router/api/userRouter";
import UserContext from "../../../src/server/sockets/types/userContext";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import Room from "../../../src/shared/room/types/room";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../src/shared/system/sharedConstants";
import DBUserVersionMigration from "../../../src/server/db/types/versionMigration/dbUserVersionMigration";

// ─── Helpers ──────────────────────────────────────────────────────────────

function makeUser(ftue: string = "", singlePlayerMode: string = ""): User
{
    return new User("user-1", "TestUser", UserTypeEnumMap.Member, "test@test.com",
        singlePlayerMode, "", "", ftue);
}

/** Runs the add-FTUE-element command the way a client would send it. */
async function sendAddFTUEElement(user: User, element: string): Promise<void>
{
    await UserCommandUtil.onUserCommandSignalReceived(contextOf(user),
        new UserCommandSignal(`addFTUEElement ${element}`));
}

/** The connection a command comes in on, as far as these commands read it. */
function contextOf(user: User): UserContext
{
    return {user} as unknown as UserContext;
}

/** Calls a POST route on UserRouter directly, with an already-identified user. */
async function callUserRoute(path: string, user: User): Promise<{statusCode: number, body: any, clearedCookies: string[]}>
{
    const req: any = { userString: user.toString(), body: {}, cookies: {}, ip: "127.0.0.1", headers: {} };
    const res: any = {
        statusCode: 200,
        body: undefined,
        clearedCookies: [] as string[],
        status(code: number) { this.statusCode = code; return this; },
        cookie() { return this; },
        clearCookie(name: string) { this.clearedCookies.push(name); return this; },
    };

    return new Promise((resolve) => {
        res.send = (data: any) => { res.body = data; resolve(res); return res; };
        res.json = (data: any) => { res.body = data; resolve(res); return res; };

        const layer = (UserRouter as any).stack.find(
            (l: any) => l.route && l.route.path === path && l.route.methods["post"]);
        if (!layer)
        {
            res.status(404).send("Route not found");
            return;
        }
        const handlers = layer.route.stack.map((s: any) => s.handle);
        let i = 0;
        const next = () => {
            i++;
            if (i < handlers.length)
                handlers[i](req, res, next);
        };
        handlers[0](req, res, next);
    });
}

const allFTUEElementCodes = Object.values(FTUEElementCodeEnumMap);

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    _emittedUserCommands.length = 0;
    _device.touch = false;
    _clientUser.current = makeUser();
    screenCoachMarksObservable.set([]);
});

// ─── Client side: how an experience is recorded ────────────────────────────

describe("FTUE element records (client)", () => {
    it("stores every element as the same character it has always been stored as", () => {
        // Codes are positional and already stored, so the whole mapping is pinned: closing the gap left by
        // a retired element would shift every later element onto another feature's character.
        const storedChars: Record<string, string> = {};
        for (const [name, code] of Object.entries(FTUEElementCodeEnumMap))
        {
            _clientUser.current = makeUser();
            FTUEUtil.tryAddFTUEElement(code);
            storedChars[name] = _clientUser.current.ftue;
        }

        expect(storedChars).toEqual({
            CustomizePlayer: "A", // retired element: the slot stays reserved, never reused
            _NOT_USED_: "B", // retired element: the slot stays reserved, never reused
            EnterMyRoom: "C",
            MyRoomSettings: "D",
            AddCanvas: "E", // retired element: the slot stays reserved, never reused
            ChangeCanvasImage: "F", // retired element: the slot stays reserved, never reused
            ChangeCanvasFrame: "G", // retired element: the slot stays reserved, never reused
            EnterHub: "H",
            Basics: "I",
            EnterEditMode: "J",
            OwnIdentity: "K",
            SendByEnterKey: "L",
        });
    });
});

// ─── Client side: when a coach mark is shown ───────────────────────────────

describe("FTUE coach marks (client)", () => {
    it("puts a coach mark on the control the user has not used yet", () => {
        FTUEUtil.tryShowCoachMark(FTUEElementCodeEnumMap.AddCanvas, "addCanvasButton", "Hang a picture.");

        expect(screenCoachMarksObservable.peek()).toEqual([{
            ftueElementCode: FTUEElementCodeEnumMap.AddCanvas,
            targetElementId: "addCanvasButton",
            text: "Hang a picture.",
        }]);
    });

    it("takes a mark down the moment the user uses the feature it points at", () => {
        FTUEUtil.tryShowCoachMark(FTUEElementCodeEnumMap.AddCanvas, "addCanvasButton", "Hang a picture.");
        FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.AddCanvas);

        expect(screenCoachMarksObservable.peek()).toEqual([]);
    });
});

// ─── Client side: the top bar's marks, timed from landing ──────────────────

describe("FTUE coach marks timed from landing (client)", () => {
    // The clock is the page's, so each test loads FTUEUtil afresh, and what it listens to, as a page does.
    let PageFTUEUtil: typeof FTUEUtil;
    let observables: typeof import("../../../src/client/system/clientObservables");

    beforeEach(async () => {
        vi.useFakeTimers();
        await loadPage();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    async function loadPage(): Promise<void>
    {
        vi.resetModules();
        PageFTUEUtil = (await import("../../../src/client/ui/util/ftueUtil")).default;
        observables = await import("../../../src/client/system/clientObservables");
    }

    function enterRoom(roomType: number): void
    {
        PageFTUEUtil.onRoomEntered({ roomType } as Room);
    }

    describe("the chat field's, that Enter sends", () => {
        const enterKeyMarks = () => observables.screenCoachMarksObservable.peek()
            .filter(mark => mark.ftueElementCode == FTUEElementCodeEnumMap.SendByEnterKey);
        // Typed, pasted or spoken alike (see ChatTypingUtil).
        const beginLine = () => observables.chatTypingObservable.set(true);
        const sayLine = (userID: string) => observables.chatLineObservable.set({userID, text: "Hi"});

        it("comes with the first line after the tutorial, and goes after a while", () => {
            enterRoom(RoomTypeEnumMap.SinglePlayer);
            beginLine();
            expect(enterKeyMarks()).toEqual([]);

            enterRoom(RoomTypeEnumMap.Hub);
            expect(enterKeyMarks()).toEqual([]);
            beginLine();
            expect(enterKeyMarks().map(mark => mark.targetElementId)).toEqual(["chatField"]);

            vi.advanceTimersByTime(ENTER_KEY_COACH_MARK_DURATION_MS - 1);
            expect(enterKeyMarks().length).toBe(1);
            vi.advanceTimersByTime(1);
            expect(enterKeyMarks()).toEqual([]);
        });

        it("never comes again, on that page or a later one", async () => {
            enterRoom(RoomTypeEnumMap.Hub);
            beginLine();
            sayLine(_clientUser.current.id);
            beginLine();
            expect(enterKeyMarks()).toEqual([]);
            expect(_emittedUserCommands.length).toBe(1);

            // All a later page has of it is the user's record.
            _clientUser.current = makeUser(_clientUser.current.ftue);
            await loadPage();
            enterRoom(RoomTypeEnumMap.Hub);
            beginLine();
            expect(enterKeyMarks()).toEqual([]);
        });
    });
});

// ─── Client and server agree on the stored form ────────────────────────────

describe("FTUE client/server agreement", () => {
    it("the server accepts every element the client can send", async () => {
        // Client and server own the element list separately and could drift, silently dropping progress.
        for (const code of allFTUEElementCodes)
        {
            _clientUser.current = makeUser();
            _emittedUserCommands.length = 0;
            FTUEUtil.tryAddFTUEElement(code);

            const serverUser = makeUser();
            await UserCommandUtil.onUserCommandSignalReceived(contextOf(serverUser),
                new UserCommandSignal(_emittedUserCommands[0]));

            expect(serverUser.ftue, `element code ${code}`).toBe(_clientUser.current.ftue);
            expect(_mockDBUserUtil.setFTUE).toHaveBeenLastCalledWith(serverUser.id, serverUser.ftue);
        }
    });
});

// ─── Server side: the add-FTUE-element command ─────────────────────────────

describe("FTUE user command (server)", () => {
    it("appends the element to the user's record and persists it", async () => {
        const user = makeUser();
        await sendAddFTUEElement(user, "A");

        expect(user.ftue).toBe("A");
        expect(_mockDBUserUtil.setFTUE).toHaveBeenCalledTimes(1);
        expect(_mockDBUserUtil.setFTUE).toHaveBeenCalledWith("user-1", "A");
    });

    it("stores nothing that is not a single letter", async () => {
        // Only letters: the record is embedded verbatim in the boot page.
        for (const element of ["", "AB", "1", "\"", "\\", "<", " ", "$"])
        {
            const user = makeUser();
            await sendAddFTUEElement(user, element);
            expect(user.ftue, `element "${element}"`).toBe("");
        }
        expect(_mockDBUserUtil.setFTUE).not.toHaveBeenCalled();
    });
});

// ─── Persistence ──────────────────────────────────────────────────────────

describe("FTUE persistence", () => {
    it("restarting the tutorial wipes the record, so the guidance runs again", async () => {
        const res = await callUserRoute("/restart_tutorial", makeUser("ABC"));

        expect(res.statusCode).toBe(200);
        expect(_mockDBUserUtil.setSinglePlayerMode).toHaveBeenCalledWith("user-1", TUTORIAL_SINGLE_PLAYER_MODE);
        expect(_mockDBUserUtil.setFTUE).toHaveBeenCalledWith("user-1", "");
    });

    it("migrates a user record written before the field existed to an empty record", async () => {
        // Existing users start with everything undiscovered.
        let row: any = {
            id: "user-1", userName: "TestUser", userType: UserTypeEnumMap.Member,
            email: "test@test.com", tutorialStep: 3, totalPlaytimeMs: 1000,
            lastRoomID: "room-1", ownedRoomID: "", version: 0,
        };
        for (let version = 0; version < DBUserVersionMigration.length; ++version)
            row = await DBUserVersionMigration[version](row);

        expect(row.ftue).toBe("");
        expect(row.lastRoomID).toBe("room-1"); // the rest of the record is left alone
    });
});
