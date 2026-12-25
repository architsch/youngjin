/**
 * The cheat codes, each refused by the servers it is not for (see DebugCommandUtil, UserCommandUtil), from what is
 * typed to what the server does. What they write is the DB suite's.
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
import { inventoryObservable, notificationMessageObservable } from "../../../src/client/system/clientObservables";
import DebugCommandUtil from "../../../src/client/system/util/debugCommandUtil";
import DBInventoryUtil from "../../../src/server/db/util/dbInventoryUtil";
import PetCheatUtil from "../../../src/server/object/util/petCheatUtil";
import TestEnvUtil from "../../../src/server/room/util/testEnvUtil";
import UserContext from "../../../src/server/sockets/types/userContext";
import UserCommandUtil from "../../../src/server/user/util/userCommandUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { CHEAT_DOLLARS, TEST_ENV_SEED_PATTERN } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import UserCommandSignal from "../../../src/shared/user/types/userCommandSignal";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const COMMAND = "rosebud";
const SIGNAL = "grantCheatDollars";
const TEST_ENV_SIGNAL = "openTestEnv";
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const HELD = 3;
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
});
