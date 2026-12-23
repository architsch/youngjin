/**
 * Scenario tests: the user's player turning to whoever answers them (see PlayerAnswerTurn) — a helper or a pet whose
 * answer to a line of theirs comes up at the side of what they see, out of it or behind them is turned to, in place of
 * their own turning, by the shorter way and never past it; one that shows near the middle is not, nor one that answers
 * no line of theirs, a second time for one line, a line said too long before, or in any view but the first-person one.
 * The camera, the user and whoever answers are stood in for.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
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
import { answerShownObservable, cameraModeObservable, chatLineObservable,
    singlePlayerChatLineObservable } from "../../../src/client/system/clientObservables";

const FRAME = 1 / 60;
const ANSWERER = "an-answerer";
const DISTANCE = 4;
// Where whoever answers shows at the side of the view: halfway from the middle part of it to its edge.
const ASIDE = (1 + ANSWER_CENTERED_WITHIN) / 2;

let player: GameObject;
let answerer: {bodyObj: THREE.Object3D};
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
// left below zero, and out of the view past one), or as far behind the camera.
function stand(viewX: number, behind: boolean = false): void
{
    const camera = GraphicsManager.getCamera() as THREE.PerspectiveCamera;
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect;
    const fromCamera = new THREE.Vector3(viewX * halfWidth * DISTANCE, 0, behind ? DISTANCE : -DISTANCE);
    answerer.bodyObj.position.copy(fromCamera.applyQuaternion(player.obj.quaternion).add(player.obj.position));
    answerer.bodyObj.updateMatrixWorld(true);
}

// How far the way the player faces is off the way to whoever answers, across the floor, in radians.
function angleOff(): number
{
    const facing = player.obj.getWorldDirection(new THREE.Vector3()).negate().setY(0);
    return facing.angleTo(answerer.bodyObj.position.clone().sub(player.obj.position).setY(0));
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
    answerer = {bodyObj: new THREE.Object3D()};
    vi.spyOn(ClientObjectManager, "getObjectById").mockImplementation((objectId: string) =>
        (objectId == ANSWERER) ? answerer as unknown as GameObject : undefined);
    cameraModeObservable.set({type: "firstPerson"});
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
    it("is turned to it from wherever it shows but near the middle of the view, by the shorter way and never past it, "
        + "until it faces it or the turn has taken its time", () => {
        for (const [viewX, behind] of [[ASIDE, false], [-ASIDE, false], [1.5, false], [0.2, true], [-0.2, true]] as
            [number, boolean][])
        {
            look();
            stand(viewX, behind);
            askAndBeAnswered();
            let left = angleOff();
            let seconds = 0;
            while (turn.update(FRAME, player))
            {
                expect(angleOff(), `${viewX}`).toBeLessThan(left);
                left = angleOff();
                seconds += FRAME;
            }
            expect(seconds, `${viewX}`).toBeGreaterThan(0);
            expect(left <= ANSWER_TURNED_WITHIN + 1e-9 || seconds >= ANSWER_TURN_MAX_SECONDS - 2 * FRAME, `${viewX}`)
                .toBe(true);
        }
        expect(turned).toBeGreaterThan(0);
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
