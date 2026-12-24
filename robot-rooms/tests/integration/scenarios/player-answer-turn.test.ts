/**
 * Scenario tests: the user's player turning to the one they are talking with as it answers (see PlayerAnswerTurn) — a
 * helper or a pet whose answer comes up at the side of what they see, or only just out of it, is turned to, in place of
 * their own turning, by the shorter way and never past it; one that shows near the middle is not, nor one out of their
 * view, one that answers a line before the last or no line of theirs, a second time for one line, a line said too long
 * before, or in any view but the first-person one. The camera, the user, whom a line is for and whoever answers are stood
 * in for.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// (A square window, whose view is no agent's: see VIEW_DEGREES.)
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    return { default: { getScene: () => scene, addObjectToScene: () => {}, getCamera: () => camera } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getUser: vi.fn(() => ({id: "me"})),
        whenInRoom: vi.fn(),
        getWatchedUserID: vi.fn(() => ""),
    },
}));

vi.mock("../../../src/client/networking/client/socketsClient", () => ({ default: {} }));

import * as THREE from "three";
import GraphicsManager from "../../../src/client/graphics/graphicsManager";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import PlayerAnswerTurn, { ANSWER_AWAITED_MS, ANSWER_CENTERED_WITHIN, ANSWER_TURN_MAX_SECONDS,
    ANSWER_TURNED_WITHIN } from "../../../src/client/object/components/helpers/player/playerAnswerTurn";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import ChatListenerUtil from "../../../src/client/object/util/chatListenerUtil";
import { answerShownObservable, cameraModeObservable, chatLineObservable, chatTypingObservable,
    singlePlayerChatLineObservable, viewDegreesObservable } from "../../../src/client/system/clientObservables";
import { WAITING_VIEW_SLACK } from "../../../src/shared/object/util/npcFacingUtil";

const FRAME = 1 / 60;
const ANSWERER = "an-answerer";
const OTHER = "another-answerer";
const DISTANCE = 4;
// How far to each side the camera shows, in degrees.
const VIEW = 30;
// Where whoever answers shows at the side of the view: halfway from the middle part of it to its edge.
const ASIDE = (1 + ANSWER_CENTERED_WITHIN) / 2;

let player: GameObject;
// Whoever may answer, by object id.
let bodies: {[objectId: string]: {bodyObj: THREE.Object3D}};
let turn: PlayerAnswerTurn;
// How many times the player's turning was told on.
let turned: number;

// The view as the first-person camera has it: from where the player stands, the way it faces (along its object's -Z).
function look(): void
{
    const camera = GraphicsManager.getCamera() as THREE.PerspectiveCamera;
    camera.position.copy(player.obj.position);
    camera.quaternion.copy(player.obj.quaternion);
    camera.updateMatrixWorld(true);
}

// Stands whoever answers where it shows so far across the view from its middle, in shares of half its width (to the
// left below zero, and out of the view past one).
function stand(viewX: number, objectId: string = ANSWERER): void
{
    standOff(THREE.MathUtils.radToDeg(Math.atan(viewX * Math.tan(THREE.MathUtils.degToRad(VIEW)))), objectId);
}

// Stands them so many degrees off the way the player faces, across the floor.
function standOff(degrees: number, objectId: string = ANSWERER): void
{
    const {bodyObj} = bodies[objectId];
    const way = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(degrees));
    bodyObj.position.copy(way.multiplyScalar(DISTANCE).applyQuaternion(player.obj.quaternion).add(player.obj.position));
    bodyObj.updateMatrixWorld(true);
}

// How far the way the player faces is off the way to whoever answers, across the floor, in radians.
function angleOff(): number
{
    const facing = player.obj.getWorldDirection(new THREE.Vector3()).negate().setY(0);
    return facing.angleTo(bodies[ANSWERER].bodyObj.position.clone().sub(player.obj.position).setY(0));
}

// The user says a line, and whoever answers has its answer to it come up.
function askAndBeAnswered(): void
{
    chatLineObservable.set({userID: "me", text: "hello?"});
    answerShownObservable.set(ANSWERER);
}

beforeEach(() => {
    vi.useFakeTimers({toFake: ["Date"]});
    turned = 0;
    const obj = new THREE.Object3D();
    obj.position.set(10, 1.25, 10);
    obj.rotation.y = 0.7;
    player = {params: {objectId: "my-player"}, obj, position: obj.position,
        notifyTransformChanged: () => { ++turned; }} as unknown as GameObject;
    bodies = {[ANSWERER]: {bodyObj: new THREE.Object3D()}, [OTHER]: {bodyObj: new THREE.Object3D()}};
    vi.spyOn(ClientObjectManager, "getObjectById").mockImplementation((objectId: string) =>
        bodies[objectId] as unknown as GameObject | undefined);
    cameraModeObservable.set({type: "firstPerson"});
    viewDegreesObservable.set(VIEW);
    chatTypingObservable.set(false);
    look();
    turn = new PlayerAnswerTurn();
    turn.onSpawn(player);
});

afterEach(() => {
    turn.onDespawn();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("the user's player, when a helper or a pet answers a line of theirs", () => {
    it("is turned to it where it shows off the middle of the view, or has only just got out of it, by the shorter way and "
        + "never past it, until it faces it or the turn has taken its time", () => {
        const justOut = VIEW + WAITING_VIEW_SLACK / 2;
        for (const [where, place] of [["aside", () => stand(ASIDE)], ["aside, left", () => stand(-ASIDE)],
            ["just out", () => standOff(justOut)], ["just out, left", () => standOff(-justOut)]] as [string, () => void][])
        {
            look();
            place();
            askAndBeAnswered();
            let left = angleOff();
            let seconds = 0;
            while (turn.update(FRAME, player))
            {
                expect(angleOff(), where).toBeLessThan(left);
                left = angleOff();
                seconds += FRAME;
            }
            expect(seconds, where).toBeGreaterThan(0);
            expect(left <= ANSWER_TURNED_WITHIN + 1e-9 || seconds >= ANSWER_TURN_MAX_SECONDS - 2 * FRAME, where).toBe(true);
        }
        expect(turned).toBeGreaterThan(0);
    });

    it("is not turned to one out of the view, behind them or aside, whose answer leaves the turn to one that answers in it",
        () => {
        for (const degrees of [180, 90, VIEW + WAITING_VIEW_SLACK + 2, -VIEW - WAITING_VIEW_SLACK - 2])
        {
            standOff(degrees);
            askAndBeAnswered();
            expect(turn.update(FRAME, player), `${degrees}`).toBe(false);
        }
        expect(turned).toBe(0);
        stand(ASIDE);
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(true);
    });

    it("is turned to the one they are talking with alone, whom their last line was for, or the one they are typing would "
        + "be, and of two it is for the one they face most directly: another's answer turns them not at all, and leaves the "
        + "turn to that one", () => {
        const listener = vi.spyOn(ChatListenerUtil, "find");
        stand(-ASIDE, OTHER);
        stand(ASIDE);
        const answersTurn = (objectId: string): boolean => {
            answerShownObservable.set(objectId);
            const turns = turn.update(FRAME, player);
            turn.cancel();
            return turns;
        };

        // Said to the other, and then to this one, before either has answered.
        listener.mockReturnValue([OTHER]);
        chatLineObservable.set({userID: "me", text: "hello?"});
        listener.mockReturnValue([ANSWERER]);
        chatLineObservable.set({userID: "me", text: "and you?"});
        expect(answersTurn(OTHER)).toBe(false);
        expect(answersTurn(ANSWERER)).toBe(true);

        // Said to the other alone, and this one typed to as it answers.
        listener.mockReturnValue([OTHER]);
        chatLineObservable.set({userID: "me", text: "hello again"});
        chatTypingObservable.set(true);
        listener.mockReturnValue([ANSWERER]);
        expect(answersTurn(OTHER)).toBe(false);
        chatTypingObservable.set(false);
        expect(answersTurn(OTHER)).toBe(true);

        // Said to both.
        listener.mockReturnValue([ANSWERER, OTHER]);
        chatLineObservable.set({userID: "me", text: "hello, both"});
        expect(answersTurn(OTHER)).toBe(false);
        expect(answersTurn(ANSWERER)).toBe(true);
    });

    it("is left as it is when the one that answers shows near the middle of the view", () => {
        for (const viewX of [0, ANSWER_CENTERED_WITHIN / 2, -ANSWER_CENTERED_WITHIN / 2])
        {
            stand(viewX);
            askAndBeAnswered();
            expect(turn.update(FRAME, player), `${viewX}`).toBe(false);
        }
        expect(turned).toBe(0);
    });

    it("is turned only for an answer to a line of their own, once for each line, said not too long before, and only in "
        + "the first-person view", () => {
        stand(ASIDE);
        // Someone else's line is none of theirs.
        chatLineObservable.set({userID: "someone-else", text: "hello?"});
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(false);

        // A line of their own, in a single-player room as in any other, brings one turn, and no second.
        singlePlayerChatLineObservable.set("hello?");
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(true);
        turn.cancel();
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(false);

        // Said too long before, it is answered no more; said just in time, it is.
        chatLineObservable.set({userID: "me", text: "anyone?"});
        vi.setSystemTime(Date.now() + ANSWER_AWAITED_MS + 1000);
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(false);
        chatLineObservable.set({userID: "me", text: "anyone?"});
        vi.setSystemTime(Date.now() + ANSWER_AWAITED_MS);
        answerShownObservable.set(ANSWERER);
        expect(turn.update(FRAME, player)).toBe(true);
        turn.cancel();

        // In another view, nothing turns the player.
        cameraModeObservable.set({type: "free"});
        askAndBeAnswered();
        expect(turn.update(FRAME, player)).toBe(false);
    });
});
