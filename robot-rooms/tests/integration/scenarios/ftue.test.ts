/** FTUE (see @docs/networking/ftue.md). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// ─── Hoisted mock state (vi.mock factories are hoisted, so refs must be too) ─

// The client-side user the FTUE util reads and writes. Assigned per test.
const _clientUser = vi.hoisted(() => ({ current: null as any }));

// Every user command the client emitted, in order.
const _emittedUserCommands = vi.hoisted(() => [] as string[]);

// Whom the user has in front of them (see ChatListenerUtil). Assigned per test.
const _inFront = vi.hoisted(() => ({ objectIds: [] as string[] }));

// What the page was served with, and the room it shows. Assigned per test.
const _page = vi.hoisted(() => ({ loginCount: 0, room: undefined as any }));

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
        getWatchedUserID: () => "",
        getEnv: () => ({ loginCount: _page.loginCount }),
        getCurrentRoom: () => _page.room,
    },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: {
        emitUserCommandSignal: (signal: any) => { _emittedUserCommands.push(signal.message); },
    },
}));

vi.mock("../../../src/client/ui/util/chatFocusUtil", () => ({
    default: {
        keepsFocus: () => true,
    },
}));

vi.mock("../../../src/client/object/util/chatListenerUtil", () => ({
    default: { findInFront: () => _inFront.objectIds, find: () => _inFront.objectIds },
}));

vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getObjectById: (objectId: string) => ({ getSpeakerName: () => objectId }) },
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

import FTUEUtil from "../../../src/client/ui/util/ftueUtil";
import { FTUEElementCodeEnumMap } from "../../../src/shared/user/types/ftueElementCode";
import FTUEElementUtil from "../../../src/shared/user/util/ftueElementUtil";
import { MOVE_LEARNED_WALK_DISTANCE } from "../../../src/client/system/clientConstants";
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
    _inFront.objectIds = [];
    _page.loginCount = 0;
    _page.room = undefined;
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
            Move: "M",
            Talk: "N",
            TurnEditCamera: "O",
            AddBlock: "P",
            RemoveBlock: "Q",
            ExitEditMode: "R",
            HouseRules: "S",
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

// ─── Client side: the house rules ─────────────────────────────────────────

describe("House rules (client)", () => {
    // Each page loads the util afresh, and is sent its first room twice, as a room may be.
    async function openPage()
    {
        vi.resetModules();
        const { popupStateObservable } = await import("../../../src/client/system/clientObservables");
        const { default: HouseRulesUtil } = await import("../../../src/client/ui/util/houseRulesUtil");
        const popups: string[] = [];
        popupStateObservable.addListener("test", ({ popupType }) => { popups.push(popupType); });
        HouseRulesUtil.onRoomEntered();
        HouseRulesUtil.onRoomEntered();
        return { HouseRulesUtil, popups };
    }

    it("come up once a page until accepted, and never again", async () => {
        expect((await openPage()).popups).toEqual(["houseRules"]);

        const { HouseRulesUtil, popups } = await openPage();
        HouseRulesUtil.accept();
        expect(popups).toEqual(["houseRules", "none"]);

        expect((await openPage()).popups).toEqual([]);
    });
});

// ─── Client side: the hints, one at a time ─────────────────────────────────

describe("FTUE hints (client)", () => {
    const { Move, Talk, SendByEnterKey, EnterEditMode, OwnIdentity, ExitEditMode } = FTUEElementCodeEnumMap;

    // What a page has shown is its own, so each test loads the hints afresh, and what they listen to, as a page does.
    let hints: typeof import("../../../src/client/ui/util/ftueHintUtil");
    let observables: typeof import("../../../src/client/system/clientObservables");

    async function openPageInHub(): Promise<void>
    {
        vi.resetModules();
        observables = await import("../../../src/client/system/clientObservables");
        hints = await import("../../../src/client/ui/util/ftueHintUtil");
        await import("../../../src/client/ui/util/ftueActionUtil");
        hints.default.onRoomEntered({ roomType: RoomTypeEnumMap.Hub } as Room);
    }

    const shown = () => observables.ftueHintObservable.peek();
    const marked = () => observables.screenCoachMarksObservable.peek().map(mark => mark.ftueElementCode);
    const play = (seconds: number) => {
        for (let second = 0; second < seconds; ++second)
            observables.updateObservable.set(1);
    };

    beforeEach(() => {
        vi.stubGlobal("document", { getElementById: () => ({}) });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("teach one thing at a time, each until the user has done it, on that page or an earlier one", async () => {
        _inFront.objectIds = ["Bolt"];
        await openPageInHub();
        expect(shown()).toBe(Move);

        observables.steeredObservable.set({ by: "walk", amount: MOVE_LEARNED_WALK_DISTANCE });
        play(1);
        expect(shown()).toBe(Talk);
        expect(observables.screenCoachMarksObservable.peek().map(mark => mark.text)).toEqual([expect.stringContaining("Bolt")]);

        observables.chatLineObservable.set({ userID: _clientUser.current.id, text: "Hi" });
        play(1);
        expect(shown()).toBeNull();

        await openPageInHub();
        expect(shown()).toBeNull();
    });

    it("give up on what the user leaves undone, so that the next one comes", async () => {
        _inFront.objectIds = ["Bolt"];
        await openPageInHub();
        const playOut = (code: number) => play(hints.PLAY_HINTS.find(hint => hint.ftueElementCode == code)!.maxSeconds);

        playOut(Move);
        expect(shown()).toBe(Talk);
        playOut(Talk);
        expect(shown()).toBeNull();
    });

    it("wait under a popup, none of their time passing", async () => {
        await openPageInHub();
        observables.numOpenPopupsObservable.set(1);
        expect(shown()).toBeNull();
        observables.numOpenPopupsObservable.set(0);
        expect(shown()).toBe(Move);

        FTUEUtil.tryAddFTUEElement(Move);
        observables.numOpenPopupsObservable.set(1);
        play(hints.EDIT_MODE_HINT_DELAY);
        observables.numOpenPopupsObservable.set(0);
        expect(marked()).toEqual([]);
        play(hints.EDIT_MODE_HINT_DELAY);
        expect(marked()).toEqual([EnterEditMode]);
    });

    it("point at the switch to edit mode only once the chat has gone quiet", async () => {
        _clientUser.current = makeUser(FTUEElementUtil.toChar(Move));
        await openPageInHub();
        for (const chat of [
            () => observables.chatTextInputObservable.set("H"),
            () => observables.chatLineObservable.set({ userID: _clientUser.current.id, text: "Hi" }),
            () => observables.answerShownObservable.set("Bolt"),
            () => {},
        ])
        {
            play(hints.EDIT_MODE_HINT_DELAY - 1);
            expect(marked()).toEqual([]);
            chat();
        }
        play(1);
        expect(marked()).toEqual([EnterEditMode]);
    });

    it("point at the person button on a later visit alone, and not while the user edits", async () => {
        _clientUser.current = makeUser([Move, EnterEditMode].map(code => FTUEElementUtil.toChar(code)).join(""));
        await openPageInHub();
        play(hints.IDENTITY_HINT_DELAY);
        expect(marked()).toEqual([]);

        _page.loginCount = 1;
        await openPageInHub();
        observables.gameModeObservable.set("edit");
        play(hints.IDENTITY_HINT_DELAY);
        observables.gameModeObservable.set("play");
        play(hints.IDENTITY_HINT_DELAY - 1);
        expect(marked()).toEqual([]);
        play(1);
        expect(marked()).toEqual([OwnIdentity]);
    });

    it("count leaving edit mode as learned in the tutorial alone", async () => {
        const learned = () => _emittedUserCommands.includes(`addFTUEElement ${FTUEElementUtil.toChar(ExitEditMode)}`);
        for (const [roomType, isLearned] of [[RoomTypeEnumMap.Hub, false], [RoomTypeEnumMap.SinglePlayer, true]] as const)
        {
            await openPageInHub();
            _page.room = { roomType };
            observables.gameModeObservable.set("edit");
            observables.gameModeObservable.set("play");
            expect(learned()).toBe(isLearned);
        }
    });

    it("remind whoever sends by the button of the Enter key, once ever", async () => {
        const beginLine = () => {
            observables.chatTextInputObservable.set("H");
            play(1);
        };
        _clientUser.current = makeUser(allFTUEElementCodes.filter(code => code != SendByEnterKey)
            .map(code => FTUEElementUtil.toChar(code)).join(""));
        await openPageInHub();
        beginLine();
        expect(shown()).toBeNull();
        hints.default.noteSentByButton();
        beginLine();
        expect(shown()).toBe(SendByEnterKey);

        await openPageInHub();
        hints.default.noteSentByButton();
        beginLine();
        expect(shown()).toBeNull();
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

    it("migrates a user record written before the field existed to one that knows how to play only if they have been in a room", async () => {
        for (const [lastRoomID, ftue] of [["", ""], ["room-1", "MNOPQR"]])
        {
            let row: any = {
                id: "user-1", userName: "TestUser", userType: UserTypeEnumMap.Member,
                email: "test@test.com", tutorialStep: 3, totalPlaytimeMs: 1000,
                lastRoomID, ownedRoomID: "", version: 0,
            };
            for (let version = 0; version < DBUserVersionMigration.length; ++version)
                row = await DBUserVersionMigration[version](row);

            expect(row.ftue).toBe(ftue);
            expect(row.lastRoomID).toBe(lastRoomID); // the rest of the record is left alone
        }
    });
});
