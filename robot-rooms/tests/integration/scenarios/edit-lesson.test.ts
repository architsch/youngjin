/** The editing lesson of a multiplayer room, and the spot the server keeps for it (see @docs/networking/ftue.md). */
import { describe, it, expect, beforeEach, vi } from "vitest";

// ─── Hoisted mock state (vi.mock factories are hoisted, so refs must be too) ─

// The page the lesson runs on: its user and room, the faces its chooser finds, whether the step under way is over, and
// what it sent the server. Assigned per test.
const _page = vi.hoisted(() => ({
    user: null as any, room: null as any, faces: [] as number[], stepIsOver: false,
    select: (_quadIndex: number): void => {}, commands: [] as string[], spotRequests: [] as number[][],
}));

vi.mock("../../../src/client/app", () => ({
    default: { getUser: () => _page.user, getCurrentRoom: () => _page.room },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({
    default: {
        emitUserCommandSignal: (signal: any) => { _page.commands.push(signal.message); },
        emitEditLessonSpotSignal: (signal: any) => { _page.spotRequests.push(signal.quadIndices); },
    },
}));

vi.mock("../../../src/client/singlePlayer/util/editLessonFaceUtil", () => ({
    default: { pickFaces: () => _page.faces },
}));

// The steps are the tutorial's own (see single-player.test.ts). Here each is over when the test says so, and does
// nothing but the selecting that the lesson opens by.
vi.mock("../../../src/client/singlePlayer/util/editLessonStepUtil", async () => {
    const { EDIT_LESSON_STEPS } = await import("../../../src/client/singlePlayer/types/editLessonStep");
    return {
        EDIT_LESSON_MIN_CAMERA_DIST: 0,
        EDIT_LESSON_MAX_CAMERA_DIST: 0,
        default: {
            pickQuadBeside: (quadIndex: number) => quadIndex + 1,
            makeSteps: (_pickTargetQuad: unknown, stepAfter: string) => Object.fromEntries(
                EDIT_LESSON_STEPS.map((step, i) => [step, {
                    startDelay: 0, actionsOnStart: [], actionsOnEnd: [], transitionRules: [{
                        requirements: [{type: "step_is_over"}], nextStep: EDIT_LESSON_STEPS[i + 1] ?? stepAfter,
                        nextStepDelay: 0}],
                }])),
        },
    };
});

vi.mock("../../../src/client/singlePlayer/maps/singlePlayerConditionMap", () => ({
    default: { step_is_over: () => _page.stepIsOver },
}));

vi.mock("../../../src/client/singlePlayer/maps/singlePlayerActionMap", () => ({
    default: new Proxy({}, { get: (_map, type) => (action: any) => {
        if (type == "select_voxel_quad")
            _page.select(action.quadIndex());
    } }),
}));

// ─── Import after mocks ───────────────────────────────────────────────────

import { runScenario } from "../helpers/scenarioRunner";
import { EMPTY_HUB, userAtCenter } from "../helpers/scenarioPresets";
import { getPendingSignals } from "../helpers/invariants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import EditLessonSpotServerUtil from "../../../src/server/voxel/util/editLessonSpotServerUtil";
import { EDIT_LESSON_STEPS } from "../../../src/client/singlePlayer/types/editLessonStep";
import "../../../src/client/singlePlayer/util/editLessonUtil";
import { editLessonObservable, editLessonSpotKeptObservable, editModeOpeningOverrideObservable, gameModeObservable,
    roomChangedObservable, updateObservable, voxelQuadSelectionObservable } from "../../../src/client/system/clientObservables";
import { RoomTypeEnumMap } from "../../../src/shared/room/types/roomType";
import { EDIT_LESSON_SPOT_HOLD_MS } from "../../../src/shared/system/sharedConstants";
import { FTUEElementCodeEnumMap } from "../../../src/shared/user/types/ftueElementCode";
import User from "../../../src/shared/user/types/user";
import UserCommandSignal from "../../../src/shared/user/types/userCommandSignal";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import FTUEElementUtil from "../../../src/shared/user/util/ftueElementUtil";
import EditLessonSpotSignal from "../../../src/shared/voxel/types/editLessonSpotSignal";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import VoxelUpdateUtil from "../../../src/shared/voxel/util/voxelUpdateUtil";

// A face of the room's own floor, clear of its walls, and the cell that a block built on it takes.
const FACE = VoxelQueryUtil.getFloorVoxelQuadIndex(20, 20);
const BUILT = VoxelQueryUtil.getVoxelBlockAddTargetQuadIndex(FACE);

// The command a page records the lesson done by.
const LESSON_DONE = `addFTUEElement ${FTUEElementUtil.toChar(FTUEElementCodeEnumMap.ExitEditMode)}`;

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
});

// ─── Client side: the lesson, from edit mode's opening to its last step ────

describe("the editing lesson (client)", () => {
    // Someone who has never been through the lesson comes into a hub, which ends whatever the test before left under way.
    beforeEach(() => {
        Object.assign(_page, {
            user: new User("user-1", "TestUser", UserTypeEnumMap.Guest, "", ""), room: { roomType: RoomTypeEnumMap.Hub },
            faces: [FACE], stepIsOver: false,
            select: (quadIndex: number) => voxelQuadSelectionObservable.set({ quadIndex } as any),
        });
        roomChangedObservable.set({} as any);
        Object.assign(_page, { commands: [], spotRequests: [] });
    });

    // Edit mode as its switch opens it (see GameModeUtil.enterEditMode): whether on the lesson.
    function openEditMode(): boolean
    {
        gameModeObservable.set("edit");
        return editModeOpeningOverrideObservable.peek()?.() ?? false;
    }

    const playSteps = (count: number) => {
        for (let i = 0; i < count; ++i)
            updateObservable.set(0);
    };

    it("is done at the end of its last step alone, and goes nowhere before the server has kept its spot", () => {
        expect(openEditMode()).toBe(true);
        expect(_page.spotRequests).toEqual([[FACE]]);

        _page.stepIsOver = true;
        playSteps(EDIT_LESSON_STEPS.length);
        editLessonSpotKeptObservable.set(FACE);
        playSteps(EDIT_LESSON_STEPS.length - 1);
        expect([editLessonObservable.peek(), _page.commands]).toEqual([true, []]);

        playSteps(1);
        expect([editLessonObservable.peek(), _page.commands]).toEqual([false, [LESSON_DONE]]);
        expect(openEditMode()).toBe(false);
    });

    it("is given up with its spot as the room is left, and begins anew the next time edit mode opens", () => {
        openEditMode();
        editLessonSpotKeptObservable.set(FACE);

        roomChangedObservable.set({} as any);
        expect([editLessonObservable.peek(), _page.spotRequests]).toEqual([false, [[FACE], []]]);

        expect(openEditMode()).toBe(true);
        expect([_page.commands, _page.spotRequests.at(-1)]).toEqual([[], [FACE]]);
    });
});

// ─── Server side: the spot kept for a lesson ───────────────────────────────

describe("the editing lesson's spot (server)", () => {
    // Keeps the spot of the face for a user, as their page asks as its lesson begins, and returns the server's answer.
    function keepSpot(learner: {socketUserContext: any}): number
    {
        EditLessonSpotServerUtil.onEditLessonSpotSignalReceived(learner.socketUserContext, new EditLessonSpotSignal([FACE]));
        return getPendingSignals(learner as any, "editLessonSpotResultSignal").at(-1).quadIndex;
    }

    // Whether a user may paint the face and build on it, as the server checks an edit.
    function mayEdit(user: User): boolean[]
    {
        const room = ServerRoomManager.roomRuntimeMemories["hub"].room;
        return [VoxelUpdateUtil.canSetVoxelQuadTexture(user, room, FACE), VoxelUpdateUtil.canAddVoxelBlock(user, room, BUILT)];
    }

    it("is kept from everyone but its learner, and no longer than a lesson may take", async () => {
        await runScenario({
            name: "a lesson's spot",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub"), userAtCenter("hub")],
            assertions: ({users: [learner, other]}) => {
                expect(keepSpot(learner)).toBe(FACE);
                expect([mayEdit(learner.user), mayEdit(other.user)]).toEqual([[true, true], [false, false]]);

                const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + EDIT_LESSON_SPOT_HOLD_MS);
                expect(mayEdit(other.user)).toEqual([true, true]);
                now.mockRestore();
            },
        });
    });

    it("is given up as the lesson is done, and kept for nobody who has done it", async () => {
        // The real one: the harness stands a no-op in for it.
        const UserCommandUtil = (await vi.importActual<typeof import("../../../src/server/user/util/userCommandUtil")>(
            "../../../src/server/user/util/userCommandUtil")).default;
        await runScenario({
            name: "a lesson done",
            rooms: [EMPTY_HUB],
            users: [userAtCenter("hub"), userAtCenter("hub")],
            assertions: async ({users: [learner, other]}) => {
                keepSpot(learner);
                await UserCommandUtil.onUserCommandSignalReceived(learner.socketUserContext, new UserCommandSignal(LESSON_DONE));
                expect(mayEdit(other.user)).toEqual([true, true]);

                expect(keepSpot(learner)).toBe(-1);
                expect(mayEdit(other.user)).toEqual([true, true]);
            },
        });
    });
});
