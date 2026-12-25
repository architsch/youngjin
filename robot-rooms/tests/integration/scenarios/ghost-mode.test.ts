/** Ghost mode, kept in a player's AdminPrefs metadata (see @docs/gameplay/admin.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { runScenario } from "../helpers/scenarioRunner";
import { getPendingSignals } from "../helpers/invariants";
import { regularRoom, namedUser } from "../helpers/scenarioPresets";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import Room from "../../../src/shared/room/types/room";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import Vec3 from "../../../src/shared/math/types/vec3";
import { UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";

const ADMIN_PREFS_KEY = ObjectMetadataKeyEnumMap.AdminPrefs;
const GHOST_ON = AdminPrefsUtil.encode({ghostMode: true});
const GHOST_OFF = AdminPrefsUtil.encode({ghostMode: false});

const STANDING_Y = 0.5 * PLAYER_HEIGHT;
const FRAME = 1 / 60;
// Places to stand on the floor, clear of the room's entrance and of each other, and a column of blocks.
const SPOT: Vec3 = {x: 8, y: STANDING_Y, z: 8};

function standingAt(pos: Vec3): ObjectTransform
{
    return new ObjectTransform({...pos}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3});
}

// Puts a body down at once with its middle here, as a test may and a person may not.
function standAt(room: Room, objectId: string, pos: Vec3): void
{
    PhysicsManager.setObjectTransform(room.id, objectId, standingAt(pos), true);
}

// How fast the walking step moves a body that stands still across the floor: whatever pushes it.
function pushOn(room: Room, objectId: string): number
{
    const velocity = PhysicsManager.getStepVelocity(room.id, objectId, {x: 0, y: 0, z: 0}, FRAME).velocity;
    return Math.hypot(velocity.x, velocity.z);
}

describe("ghost mode", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    // ─── Codec ─────────────────────────────────────────────────────────

    it("ghost mode round-trips through a single base-94 character", () => {
        expect(GHOST_ON.length).toBe(1);
        expect(GHOST_OFF.length).toBe(1);
        expect(GHOST_ON).not.toBe(GHOST_OFF);
        expect(AdminPrefsUtil.decode(GHOST_ON).ghostMode).toBe(true);
        expect(AdminPrefsUtil.decode(GHOST_OFF).ghostMode).toBe(false);
    });

    // ─── Permissions ───────────────────────────────────────────────────

    it("an admin can turn ghost mode on for their own player", async () => {
        await runScenario({
            name: "admin ghost on",
            rooms: [regularRoom("ghost-admin")],
            users: [namedUser("ghost-admin-user", "ghost-admin", {userType: UserTypeEnumMap.Admin})],
            actions: [
                { type: "setObjectMetadata", userIndex: 0, metadataKey: ADMIN_PREFS_KEY, metadataValue: GHOST_ON },
            ],
            assertions: ({ harness }) => {
                const obj = harness.getPlayerObject("ghost-admin-user");
                expect(obj!.metadata[ADMIN_PREFS_KEY]?.str).toBe(GHOST_ON);
                expect(AdminPrefsUtil.getObjectPrefs(obj!).ghostMode).toBe(true);
            },
        });
    });

    for (const [roleName, userType] of [["member", UserTypeEnumMap.Member], ["guest", UserTypeEnumMap.Guest]] as const)
    {
        it(`a ${roleName} cannot put their own player in ghost mode`, async () => {
            await runScenario({
                name: `${roleName} ghost rejected`,
                rooms: [regularRoom(`ghost-${roleName}`)],
                users: [namedUser(`ghost-${roleName}-user`, `ghost-${roleName}`, {userType})],
                actions: [
                    { type: "setObjectMetadata", userIndex: 0, metadataKey: ADMIN_PREFS_KEY, metadataValue: GHOST_ON },
                ],
                assertions: ({ users, harness }) => {
                    const obj = harness.getPlayerObject(`ghost-${roleName}-user`);
                    expect(obj!.metadata[ADMIN_PREFS_KEY]).toBeUndefined();
                    // The rejection is corrected back to the sender.
                    expect(getPendingSignals(users[0], "setObjectMetadataSignal").length).toBeGreaterThan(0);
                },
            });
        });
    }

    it("an admin cannot put another player in ghost mode", async () => {
        await runScenario({
            name: "foreign ghost rejected",
            rooms: [regularRoom("ghost-foreign")],
            users: [
                namedUser("ghost-foreign-admin", "ghost-foreign", {userType: UserTypeEnumMap.Admin}),
                namedUser("ghost-foreign-victim", "ghost-foreign"),
            ],
            actions: [
                { type: "setObjectMetadata", userIndex: 0, targetUserIndex: 1,
                    metadataKey: ADMIN_PREFS_KEY, metadataValue: GHOST_ON },
            ],
            assertions: ({ harness }) => {
                const victim = harness.getPlayerObject("ghost-foreign-victim");
                expect(victim!.metadata[ADMIN_PREFS_KEY]).toBeUndefined();
            },
        });
    });

    // ─── Relay ─────────────────────────────────────────────────────────

    it("entering ghost mode is relayed to the other participants", async () => {
        await runScenario({
            name: "ghost relay",
            rooms: [regularRoom("ghost-relay")],
            users: [
                namedUser("ghost-relay-admin", "ghost-relay", {userType: UserTypeEnumMap.Admin}),
                namedUser("ghost-relay-watcher", "ghost-relay"),
            ],
            actions: [
                { type: "setObjectMetadata", userIndex: 0, metadataKey: ADMIN_PREFS_KEY, metadataValue: GHOST_ON },
            ],
            assertions: ({ users }) => {
                const relayed = getPendingSignals(users[1], "setObjectMetadataSignal");
                expect(relayed.some((s: any) => s.metadataKey == ADMIN_PREFS_KEY)).toBe(true);
            },
        });
    });

    // ─── Persistence ───────────────────────────────────────────────────

    it("a stored ghost mode is restored for an admin", async () => {
        await runScenario({
            name: "ghost restored",
            rooms: [regularRoom("ghost-restore")],
            users: [namedUser("ghost-restore-user", "ghost-restore", {
                userType: UserTypeEnumMap.Admin,
                playerMetadata: { [String(ADMIN_PREFS_KEY)]: GHOST_ON },
            })],
            actions: [],
            assertions: ({ harness }) => {
                const obj = harness.getPlayerObject("ghost-restore-user");
                expect(AdminPrefsUtil.getObjectPrefs(obj!).ghostMode).toBe(true);
            },
        });
    });

    it("a stored ghost mode is dropped for a user who is no longer an admin", async () => {
        await runScenario({
            name: "ghost dropped after demotion",
            rooms: [regularRoom("ghost-demoted")],
            users: [namedUser("ghost-demoted-user", "ghost-demoted", {
                userType: UserTypeEnumMap.Member,
                playerMetadata: { [String(ADMIN_PREFS_KEY)]: GHOST_ON, "0": "still here" },
            })],
            actions: [],
            assertions: ({ harness }) => {
                const obj = harness.getPlayerObject("ghost-demoted-user");
                expect(obj!.metadata[ADMIN_PREFS_KEY]).toBeUndefined();
                // The rest of the stored metadata is restored as usual.
                expect(obj!.metadata[ObjectMetadataKeyEnumMap.SentMessage]?.str).toBe("still here");
            },
        });
    });

    // ─── Physics ───────────────────────────────────────────────────────

    it("lets a ghost and other players pass through each other, from when ghost mode goes on until it goes off",
        async () => {
        await runScenario({
            name: "ghost passing through players",
            rooms: [regularRoom("ghost-through")],
            users: [
                namedUser("ghost-through-admin", "ghost-through", {userType: UserTypeEnumMap.Admin}),
                namedUser("ghost-through-member", "ghost-through"),
            ],
            assertions: ({ users, harness }) => {
                const room = ServerRoomManager.roomRuntimeMemories["ghost-through"].room;
                const ghost = harness.getPlayerObject("ghost-through-admin")!.objectId;
                const member = harness.getPlayerObject("ghost-through-member")!.objectId;
                const setGhostMode = (value: string) => expect(ObjectUpdateUtil.setObjectMetadata(users[0].user, room,
                    new SetObjectMetadataSignal(room.id, ghost, ADMIN_PREFS_KEY, value))).toBe(true);
                // Side by side, each halfway into the other.
                standAt(room, ghost, SPOT);
                standAt(room, member, {...SPOT, x: SPOT.x + PLAYER_RADIUS_XZ});

                expect(pushOn(room, ghost)).toBeGreaterThan(0);
                expect(pushOn(room, member)).toBeGreaterThan(0);

                setGhostMode(GHOST_ON);
                expect(pushOn(room, ghost)).toBe(0);
                expect(pushOn(room, member)).toBe(0);

                setGhostMode(GHOST_OFF);
                expect(pushOn(room, ghost)).toBeGreaterThan(0);
                expect(pushOn(room, member)).toBeGreaterThan(0);
            },
        });
    });
});
