import * as THREE from "three";
import App from "../../../../app";
import GraphicsManager from "../../../../graphics/graphicsManager";
import { DIRECTION_VECTORS } from "../../../../system/clientConstants";
import { answerShownObservable, cameraModeObservable, chatLineObservable,
    singlePlayerChatLineObservable } from "../../../../system/clientObservables";
import ClientObjectManager from "../../../clientObjectManager";
import GameObject from "../../../types/gameObject/gameObject";

// Whoever answers shows near enough the middle of the view when no farther from it than this share of half its width.
export const ANSWER_CENTERED_WITHIN = 0.5;
// An answer is one to a line the user said no longer ago than this.
export const ANSWER_AWAITED_MS = 60_000;
// The turn's pace, in radians a second: so many times the angle left to turn, between a least and a most. It is done
// within so many radians of them, or after so many seconds.
const TURN_EASING = 6;
const TURN_RATES = [0.8, 5];
export const ANSWER_TURNED_WITHIN = 0.01;
export const ANSWER_TURN_MAX_SECONDS = 2;

const facingTemp = new THREE.Vector3();
const placeTemp = new THREE.Vector3();

// Turns the user's player, in the first-person view, to a helper or a pet whose answer to a line of theirs has just come
// up away from the middle of what they see, so that they see who answered. One turn for each line they said: a bubble
// marked as an answer to them with no line of theirs before it turns nobody.
export default class PlayerAnswerTurn
{
    private listenerKey: string = "";
    private askedAt: number = -Infinity;
    private answererId: string | undefined;
    private secondsLeft: number = 0;

    onSpawn(player: GameObject): void
    {
        this.listenerKey = `${player.params.objectId}.PlayerAnswerTurn`;
        chatLineObservable.addListener(this.listenerKey, line => {
            if (line.userID == App.getUser().id && line.text.length > 0)
                this.askedAt = Date.now();
        });
        singlePlayerChatLineObservable.addListener(this.listenerKey, text => {
            if (text.length > 0)
                this.askedAt = Date.now();
        });
        answerShownObservable.addListener(this.listenerKey, objectId => this.begin(objectId));
    }

    onDespawn(): void
    {
        chatLineObservable.removeListener(this.listenerKey);
        singlePlayerChatLineObservable.removeListener(this.listenerKey);
        answerShownObservable.removeListener(this.listenerKey);
    }

    cancel(): void
    {
        this.answererId = undefined;
    }

    // Whether it turned the player this frame, in place of any turning of the user's own.
    update(deltaTime: number, player: GameObject): boolean
    {
        const answerer = (this.answererId == undefined) ? undefined : ClientObjectManager.getObjectById(this.answererId);
        const angle = (answerer == undefined) ? 0 : getTurnTo(player, answerer);
        this.secondsLeft -= deltaTime;
        if (answerer == undefined || Math.abs(angle) <= ANSWER_TURNED_WITHIN || this.secondsLeft <= 0)
        {
            this.answererId = undefined;
            return false;
        }
        const rate = Math.min(TURN_RATES[1], Math.max(TURN_RATES[0], TURN_EASING * Math.abs(angle)));
        const turn = Math.sign(angle) * Math.min(Math.abs(angle), rate * deltaTime);
        player.obj.rotateOnWorldAxis(DIRECTION_VECTORS["+y"], turn);
        player.notifyTransformChanged();
        return true;
    }

    private begin(objectId: string): void
    {
        const awaited = Date.now() - this.askedAt <= ANSWER_AWAITED_MS;
        this.askedAt = -Infinity;
        const answerer = ClientObjectManager.getObjectById(objectId);
        if (!awaited || answerer == undefined || cameraModeObservable.peek().type != "firstPerson"
            || isCentered(answerer))
        {
            return;
        }
        this.answererId = objectId;
        this.secondsLeft = ANSWER_TURN_MAX_SECONDS;
    }
}

// Whether something shows in front of the camera, within the middle of the view's width.
function isCentered(answerer: GameObject): boolean
{
    answerer.bodyObj.getWorldPosition(placeTemp).project(GraphicsManager.getCamera());
    return placeTemp.z <= 1 && Math.abs(placeTemp.x) <= ANSWER_CENTERED_WITHIN;
}

// The turn about the up axis, in radians, that brings the player to face something: a player faces along its object's
// -Z (see PlayerController).
function getTurnTo(player: GameObject, answerer: GameObject): number
{
    player.obj.getWorldDirection(facingTemp).negate();
    answerer.bodyObj.getWorldPosition(placeTemp).sub(player.position);
    return Math.atan2(facingTemp.z * placeTemp.x - facingTemp.x * placeTemp.z,
        facingTemp.x * placeTemp.x + facingTemp.z * placeTemp.z);
}
