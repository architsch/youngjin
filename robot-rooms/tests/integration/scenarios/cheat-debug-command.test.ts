/**
 * Integration tests: the cheat codes, a dev server's and staging's alone (see App.isPublicSite, IS_PUBLIC_SITE). The one
 * that gives dollars (see DebugCommandUtil, UserCommandUtil), "rosebud" or "rosebud N" for N times as many, from what is
 * typed to the server adding them to what the user holds, for whoever asks there, whatever a browser sends, never past
 * what the count can be sent with; the one that puts the user's pets in a state, "pets H B [A [R [F [S]]]]" (see
 * PetDriverUtil), which their browser alone plays; and "despawn pets", from what is typed to what the server is asked
 * to do (see PetCheatUtil, whose pets the pet suite checks). On the live server each is no command at all, and the
 * server refuses the dollars and the pets however they are asked for. What it writes is the DB suite's. And the one of
 * a dev server alone (see App.isDevServer, IS_DEV_SERVER), "test env" or "test env N" for the seed N, from what is
 * typed to the server being asked for the test room (see TestEnvUtil, whose room the test room's suite checks):
 * staging and the live server have no such command, and refuse it however it is asked for.
 */
import { describe, it, expect, beforeEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const scene = new THREE.Scene();
    return { default: { getScene: () => scene } };
});

vi.mock("../../../src/client/app", () => ({ default: { getUser: vi.fn(), getCurrentRoom: vi.fn(), isPublicSite: vi.fn(),
    isDevServer: vi.fn() } }));

// Whether the server is the live one, or a developer's own (see IS_PUBLIC_SITE, IS_DEV_SERVER), for a test to set.
const server = vi.hoisted(() => ({isLive: false, isDev: false}));
vi.mock("../../../src/server/system/serverConstants", async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    get IS_PUBLIC_SITE() { return server.isLive; },
    get IS_DEV_SERVER() { return server.isDev; },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: { emitUserCommandSignal: vi.fn() } }));

vi.mock("../../../src/server/db/util/dbInventoryUtil", () => ({ default: { addItem: vi.fn(async () => {}) } }));

import App from "../../../src/client/app";
import SocketsClient from "../../../src/client/networking/client/socketsClient";
import PetDriverUtil from "../../../src/client/object/util/petDriverUtil";
import { inventoryObservable, notificationMessageObservable } from "../../../src/client/system/clientObservables";
import DebugCommandUtil from "../../../src/client/system/util/debugCommandUtil";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import PetCheatUtil from "../../../src/server/object/util/petCheatUtil";
import TestEnvUtil from "../../../src/server/room/util/testEnvUtil";
import UserContext from "../../../src/server/sockets/types/userContext";
import UserCommandUtil from "../../../src/server/user/util/userCommandUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import EncodableRaw4ByteNumber from "../../../src/shared/networking/types/encodableRaw4ByteNumber";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { CHEAT_DOLLARS, TEST_ENV_NUM_SEEDS, TEST_ENV_SEED_PATTERN } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import UserCommandSignal from "../../../src/shared/user/types/userCommandSignal";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import { holdDraw } from "../helpers/randomDraws";

const COMMAND = "rosebud";
const SIGNAL = "grantCheatDollars";
const TEST_ENV_SIGNAL = "openTestEnv";
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const HELD = 3;
// The most times over that one holding HELD dollars may ask for, past which the count could not be sent.
const MOST_TIMES = Math.floor((EncodableRaw4ByteNumber.MAX_VALUE - HELD) / CHEAT_DOLLARS);
// The longest seed the test room is built from, and one a digit too long.
const LONGEST_SEED = Array.from({length: 20}, (_, i) => "9".repeat(i + 1)).filter(seed => TEST_ENV_SEED_PATTERN.test(seed)).pop()!;
const TOO_LONG_SEED = `${LONGEST_SEED}9`;

// A connection holding a few dollars already, which hears what the server tells it.
function contextOf(userType: number): UserContext & {told: string[]}
{
    const told: string[] = [];
    return {user: new User("someone", "someone", userType, "", ""), inventory: {[DOLLAR]: HELD}, told,
        addPendingSignalToUser: (signalType: string) => { told.push(signalType); }} as unknown as UserContext & {told: string[]};
}

describe("the cheat code that gives dollars", () => {
    const emit = () => SocketsClient.emitUserCommandSignal as Mock;
    const addItem = () => DBInventoryUtil.addItem as Mock;

    // Off the live server, the page and the server both, unless a test says otherwise.
    beforeEach(() => {
        emit().mockClear();
        addItem().mockClear();
        notificationMessageObservable.set("");
        inventoryObservable.set({});
        (App.isPublicSite as Mock).mockReturnValue(false);
        server.isLive = false;
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it(`gives whoever types it off the live server, in any case, ${CHEAT_DOLLARS} dollars more, and tells them`, async () => {
        DebugCommandUtil.run(`  ${COMMAND.toUpperCase()} `);
        expect(emit()).toHaveBeenCalledTimes(1);
        const signal = emit().mock.lastCall![0] as UserCommandSignal;
        expect(signal.message).toBe(`${SIGNAL} 1`);
        expect(notificationMessageObservable.peek()).toContain(`+$${CHEAT_DOLLARS}.`);

        for (const userType of [UserTypeEnumMap.Guest, UserTypeEnumMap.Member, UserTypeEnumMap.Admin])
        {
            addItem().mockClear();
            const ctx = contextOf(userType);
            await UserCommandUtil.onUserCommandSignalReceived(ctx, signal);
            expect(ctx.inventory[DOLLAR]).toBe(HELD + CHEAT_DOLLARS);
            expect(ctx.told).toEqual(["inventorySignal"]);
            expect(addItem()).toHaveBeenCalledExactlyOnceWith("someone", DOLLAR, CHEAT_DOLLARS);
        }

        // As a browser from before the multiplier sends it.
        const ctx = contextOf(UserTypeEnumMap.Guest);
        await UserCommandUtil.onUserCommandSignalReceived(ctx, new UserCommandSignal(SIGNAL));
        expect(ctx.inventory[DOLLAR]).toBe(HELD + CHEAT_DOLLARS);
    });

    it("gives N times as many for a whole number N from 1 up typed after it, and tells them", async () => {
        for (const times of [1, 2, 3, 120])
        {
            emit().mockClear();
            addItem().mockClear();
            DebugCommandUtil.run(`${COMMAND}  ${times}`);
            expect(emit()).toHaveBeenCalledTimes(1);
            expect(notificationMessageObservable.peek()).toContain(`+$${times * CHEAT_DOLLARS}.`);

            const ctx = contextOf(UserTypeEnumMap.Guest);
            await UserCommandUtil.onUserCommandSignalReceived(ctx, emit().mock.lastCall![0] as UserCommandSignal);
            expect(ctx.inventory[DOLLAR]).toBe(HELD + times * CHEAT_DOLLARS);
            expect(addItem()).toHaveBeenCalledExactlyOnceWith("someone", DOLLAR, times * CHEAT_DOLLARS);
        }
    });

    it("is no command with anything but a whole number from 1 up after it, and sends nothing", () => {
        for (const typed of [`${COMMAND} 0`, `${COMMAND} 00`, `${COMMAND} -2`, `${COMMAND} 1.5`, `${COMMAND} 1e3`,
            `${COMMAND} x`, `${COMMAND} 2 3`, `${COMMAND}2`, `${COMMAND}s`])
        {
            notificationMessageObservable.set("");
            DebugCommandUtil.run(typed);
            expect(notificationMessageObservable.peek(), typed).toBe("Unknown debug command.");
        }
        expect(emit()).not.toHaveBeenCalled();
    });

    it("never takes what someone holds past what the count can be sent with", async () => {
        inventoryObservable.set({[DOLLAR]: HELD});
        DebugCommandUtil.run(`${COMMAND} ${MOST_TIMES + 1}`);
        expect(emit()).not.toHaveBeenCalled();
        expect(notificationMessageObservable.peek()).toBe("Rosebud: more dollars than the count can hold.");
        DebugCommandUtil.run(`${COMMAND} ${MOST_TIMES}`);
        expect(emit()).toHaveBeenCalledTimes(1);

        const ctx = contextOf(UserTypeEnumMap.Guest);
        await UserCommandUtil.onUserCommandSignalReceived(ctx, new UserCommandSignal(`${SIGNAL} ${MOST_TIMES + 1}`));
        expect(ctx.inventory[DOLLAR]).toBe(HELD);
        await UserCommandUtil.onUserCommandSignalReceived(ctx, emit().mock.lastCall![0] as UserCommandSignal);
        expect(ctx.inventory[DOLLAR]).toBe(HELD + MOST_TIMES * CHEAT_DOLLARS);
        expect(ctx.inventory[DOLLAR]).toBeLessThanOrEqual(EncodableRaw4ByteNumber.MAX_VALUE);
    });

    it("is no command on the live server, and sends nothing", () => {
        (App.isPublicSite as Mock).mockReturnValue(true);
        for (const typed of [COMMAND, `${COMMAND} 3`])
        {
            notificationMessageObservable.set("");
            DebugCommandUtil.run(typed);
            expect(notificationMessageObservable.peek()).toBe("Unknown debug command.");
        }
        expect(emit()).not.toHaveBeenCalled();
    });

    it("is refused by the live server, whatever a browser sends", async () => {
        server.isLive = true;
        for (const message of [SIGNAL, `${SIGNAL} 3`])
        {
            const ctx = contextOf(UserTypeEnumMap.Admin);
            await UserCommandUtil.onUserCommandSignalReceived(ctx, new UserCommandSignal(message));
            expect(ctx.inventory[DOLLAR]).toBe(HELD);
            expect(ctx.told).toEqual([]);
        }
        expect(addItem()).not.toHaveBeenCalled();
    });

    it("is refused off the live server for any word but a whole number from 1 up", async () => {
        for (const word of ["0", "-1", "1.5", "1e3", "x", ""])
        {
            const ctx = contextOf(UserTypeEnumMap.Admin);
            await UserCommandUtil.onUserCommandSignalReceived(ctx, new UserCommandSignal(`${SIGNAL} ${word}`));
            expect(ctx.inventory[DOLLAR], word).toBe(HELD);
            expect(ctx.told).toEqual([]);
        }
        expect(addItem()).not.toHaveBeenCalled();
    });
});

describe("the cheat code that puts the user's pets in a state", () => {
    const setNeeds = vi.spyOn(PetDriverUtil, "setNeeds");

    beforeEach(() => {
        setNeeds.mockClear();
        notificationMessageObservable.set("");
    });

    it("puts them off the live server, in any case, in the shares typed, and says how many it put", () => {
        (App.isPublicSite as Mock).mockReturnValue(false);
        DebugCommandUtil.run(" PETS 50 100 20 ");
        expect(setNeeds).toHaveBeenCalledExactlyOnceWith({health: 0.5, energy: 1, anger: 0.2});
        expect(notificationMessageObservable.peek()).toBe("Pets: 0 set to health 50%, energy 100%, anger 20%.");
        // Every share it takes, the last their sadness; one more is no command.
        DebugCommandUtil.run("pets 50 100 20 30 40 90");
        expect(setNeeds).toHaveBeenLastCalledWith({health: 0.5, energy: 1, anger: 0.2, horror: 0.3, fatigue: 0.4,
            sadness: 0.9});
        setNeeds.mockClear();
        DebugCommandUtil.run("pets 50 100 20 30 40 90 10");
        expect(setNeeds).not.toHaveBeenCalled();
        expect(notificationMessageObservable.peek()).toBe("Unknown debug command.");
    });

    it("is no command on the live server", () => {
        (App.isPublicSite as Mock).mockReturnValue(true);
        DebugCommandUtil.run("pets 50 100");
        expect(setNeeds).not.toHaveBeenCalled();
        expect(notificationMessageObservable.peek()).toBe("Unknown debug command.");
    });
});

describe("the cheat code that opens the test room", () => {
    const emit = () => SocketsClient.emitUserCommandSignal as Mock;
    const open = vi.spyOn(TestEnvUtil, "open");
    const sent = () => (emit().mock.lastCall![0] as UserCommandSignal).message;

    // On a dev server, the page and the server both, in a multiplayer room, unless a test says otherwise.
    beforeEach(() => {
        emit().mockClear();
        open.mockReset().mockResolvedValue(true);
        notificationMessageObservable.set("");
        (App.isPublicSite as Mock).mockReturnValue(false);
        (App.isDevServer as Mock).mockReturnValue(true);
        (App.getCurrentRoom as Mock).mockReturnValue({roomType: RoomTypeEnumMap.Hub});
        server.isLive = false;
        server.isDev = true;
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    it("has a dev server build the room from the seed typed after it, in any case, for whoever types it", async () => {
        for (const [typed, seed] of [["test env 7", 7], [" TEST ENV  0042 ", 42],
            [`Test Env ${LONGEST_SEED}`, Number(LONGEST_SEED)]] as const)
        {
            emit().mockClear();
            DebugCommandUtil.run(typed);
            expect(emit(), typed).toHaveBeenCalledTimes(1);
            expect(sent()).toBe(`${TEST_ENV_SIGNAL} ${seed}`);
            for (const userType of [UserTypeEnumMap.Guest, UserTypeEnumMap.Member, UserTypeEnumMap.Admin])
            {
                const ctx = contextOf(userType);
                await UserCommandUtil.onUserCommandSignalReceived(ctx, emit().mock.lastCall![0] as UserCommandSignal);
                expect(open).toHaveBeenLastCalledWith(ctx, seed);
            }
        }
    });

    it("draws a seed where none is typed, one the server takes, and tells it, for the same room to be built again", () => {
        for (const draw of [0, 0.5, 0.999999])
        {
            emit().mockClear();
            holdDraw(draw, () => DebugCommandUtil.run("test env"));
            expect(emit()).toHaveBeenCalledTimes(1);
            const seed = Math.floor(draw * TEST_ENV_NUM_SEEDS);
            expect(sent()).toBe(`${TEST_ENV_SIGNAL} ${seed}`);
            expect(TEST_ENV_SEED_PATTERN.test(`${seed}`), `${seed}`).toBe(true);
            expect(notificationMessageObservable.peek()).toContain(`"test env ${seed}"`);
        }
    });

    it("is no command off a dev server, nor in any other form, and sends nothing", () => {
        for (const typed of ["test env 2 3", "testenv", "test envs", "test", "spawn pets", "spawn pets 3"])
        {
            notificationMessageObservable.set("");
            DebugCommandUtil.run(typed);
            expect(notificationMessageObservable.peek(), typed).toBe("Unknown debug command.");
        }
        // Staging and the live server.
        (App.isDevServer as Mock).mockReturnValue(false);
        for (const isLive of [false, true])
        {
            (App.isPublicSite as Mock).mockReturnValue(isLive);
            for (const typed of ["test env", "test env 7"])
            {
                notificationMessageObservable.set("");
                DebugCommandUtil.run(typed);
                expect(notificationMessageObservable.peek(), typed).toBe("Unknown debug command.");
            }
        }
        expect(emit()).not.toHaveBeenCalled();
    });

    it("says what a seed is for anything else typed after it, and sends nothing", () => {
        for (const word of ["x", "-1", "1.5", "1e3", TOO_LONG_SEED])
        {
            notificationMessageObservable.set("");
            DebugCommandUtil.run(`test env ${word}`);
            expect(notificationMessageObservable.peek(), word).toMatch(/^Test env: a seed is /);
        }
        expect(emit()).not.toHaveBeenCalled();
    });

    it("says it is entered from a multiplayer room outside one, and sends nothing", () => {
        for (const room of [{roomType: RoomTypeEnumMap.SinglePlayer}, undefined])
        {
            (App.getCurrentRoom as Mock).mockReturnValue(room);
            notificationMessageObservable.set("");
            DebugCommandUtil.run("test env");
            expect(notificationMessageObservable.peek()).toBe("Test env: it is entered from a multiplayer room.");
        }
        expect(emit()).not.toHaveBeenCalled();
    });

    it("is refused by any server but a dev one whatever a browser sends, and by a dev one for any word but a seed", async () => {
        server.isDev = false;
        for (const isLive of [false, true])
        {
            server.isLive = isLive;
            for (const message of [TEST_ENV_SIGNAL, `${TEST_ENV_SIGNAL} 7`])
                await UserCommandUtil.onUserCommandSignalReceived(contextOf(UserTypeEnumMap.Admin), new UserCommandSignal(message));
        }
        server.isLive = false;
        server.isDev = true;
        for (const word of ["", "-1", "1.5", "1e3", "x", TOO_LONG_SEED])
        {
            await UserCommandUtil.onUserCommandSignalReceived(contextOf(UserTypeEnumMap.Admin),
                new UserCommandSignal(`${TEST_ENV_SIGNAL} ${word}`));
        }
        expect(open).not.toHaveBeenCalled();
    });
});

describe("the cheat code that despawns the user's pets", () => {
    const emit = () => SocketsClient.emitUserCommandSignal as Mock;
    const despawn = vi.spyOn(PetCheatUtil, "despawn");

    // On staging, the page and the server both, in a multiplayer room, unless a test says otherwise.
    beforeEach(() => {
        emit().mockClear();
        despawn.mockReset().mockReturnValue(0);
        notificationMessageObservable.set("");
        (App.isPublicSite as Mock).mockReturnValue(false);
        (App.isDevServer as Mock).mockReturnValue(false);
        (App.getCurrentRoom as Mock).mockReturnValue({roomType: RoomTypeEnumMap.Hub});
        server.isLive = false;
        server.isDev = false;
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it("despawns all of them off the live server, on staging as on a dev server, and says so", async () => {
        for (const isDev of [false, true])
        {
            (App.isDevServer as Mock).mockReturnValue(isDev);
            server.isDev = isDev;
            emit().mockClear();
            despawn.mockClear();
            DebugCommandUtil.run(" Despawn Pets ");
            expect(emit()).toHaveBeenCalledTimes(1);
            const signal = emit().mock.lastCall![0] as UserCommandSignal;
            expect(signal.message).toBe("despawnPets");
            expect(notificationMessageObservable.peek()).toBe("Despawn pets: all of yours taken away.");
            const ctx = contextOf(UserTypeEnumMap.Member);
            await UserCommandUtil.onUserCommandSignalReceived(ctx, signal);
            expect(despawn).toHaveBeenCalledExactlyOnceWith(ctx);
        }
    });

    it("is no command with anything after it, nor on the live server, which refuses it whatever a browser sends", async () => {
        for (const typed of ["despawn pets 3", "despawnpets", "despawn pet"])
        {
            notificationMessageObservable.set("");
            DebugCommandUtil.run(typed);
            expect(notificationMessageObservable.peek(), typed).toBe("Unknown debug command.");
        }
        (App.isPublicSite as Mock).mockReturnValue(true);
        notificationMessageObservable.set("");
        DebugCommandUtil.run("despawn pets");
        expect(notificationMessageObservable.peek()).toBe("Unknown debug command.");
        expect(emit()).not.toHaveBeenCalled();

        server.isLive = true;
        await UserCommandUtil.onUserCommandSignalReceived(contextOf(UserTypeEnumMap.Admin), new UserCommandSignal("despawnPets"));
        expect(despawn).not.toHaveBeenCalled();
    });

    it("says pets live only in multiplayer rooms outside one, and sends nothing", () => {
        for (const room of [{roomType: RoomTypeEnumMap.SinglePlayer}, undefined])
        {
            (App.getCurrentRoom as Mock).mockReturnValue(room);
            notificationMessageObservable.set("");
            DebugCommandUtil.run("despawn pets");
            expect(notificationMessageObservable.peek()).toBe("Pets live only in multiplayer rooms.");
        }
        expect(emit()).not.toHaveBeenCalled();
    });
});
