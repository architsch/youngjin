import * as THREE from "three";
import App from "../../../../app";
import GraphicsManager from "../../../../graphics/graphicsManager";
import { DIRECTION_VECTORS } from "../../../../system/clientConstants";
import { answerShownObservable, cameraModeObservable, chatLineObservable, chatTypingObservable,
    singlePlayerChatLineObservable, viewDegreesObservable } from "../../../../system/clientObservables";
import { WAITING_VIEW_SLACK } from "../../../../../shared/object/util/npcFacingUtil";
import ClientObjectManager from "../../../clientObjectManager";
import GameObject from "../../../types/gameObject/gameObject";
import ChatListenerUtil from "../../../util/chatListenerUtil";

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
// up away from the middle of what they see, so that they see who answered. Only to the one they are talking with: of
// those their last line was for, or the one they are typing now would be, the one they faced most directly; never to one
// that answers an earlier line, nor to one out of their view, whom they have turned from. One turn for each line they
// said: a bubble marked as an answer to them with no line of theirs before it turns nobody.
export default class PlayerAnswerTurn
{
    private listenerKey: string = "";
    private askedAt: number = -Infinity;
    // Whom that line was for, as far as this browser could tell (see ChatListenerUtil).
    private askedId: string | undefined;
    private answererId: string | undefined;
    private secondsLeft: number = 0;

    onSpawn(player: GameObject): void
    {
        this.listenerKey = `${player.params.objectId}.PlayerAnswerTurn`;
        chatLineObservable.addListener(this.listenerKey, line => {
            if (line.userID == App.getUser().id)
                this.noteLine(line.text);
        });
        singlePlayerChatLineObservable.addListener(this.listenerKey, text => this.noteLine(text));
        answerShownObservable.addListener(this.listenerKey, objectId => this.begin(player, objectId));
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

    private noteLine(text: string): void
    {
        if (text.length == 0)
            return;
        this.askedAt = Date.now();
        this.askedId = ChatListenerUtil.find(text)[0];
    }

    // An answer that turns them not at all leaves the turn to the one they await.
    private begin(player: GameObject, objectId: string): void
    {
        const answerer = ClientObjectManager.getObjectById(objectId);
        // Nobody, for a line a helper hears late: whoever is in view may be the one then.
        const talkingWith = chatTypingObservable.peek() ? ChatListenerUtil.find("")[0] : this.askedId;
        if (answerer == undefined || Date.now() - this.askedAt > ANSWER_AWAITED_MS
            || (talkingWith != undefined && talkingWith != objectId) || !isInView(player, answerer))
        {
            return;
        }
        this.askedAt = -Infinity;
        if (cameraModeObservable.peek().type != "firstPerson" || isCentered(answerer))
            return;
        this.answererId = objectId;
        this.secondsLeft = ANSWER_TURN_MAX_SECONDS;
    }
}

// Whether the user has whoever answers in view, or only just out of it (see WAITING_VIEW_SLACK).
function isInView(player: GameObject, answerer: GameObject): boolean
{
    return Math.abs(getTurnTo(player, answerer))
        <= THREE.MathUtils.degToRad(viewDegreesObservable.peek() + WAITING_VIEW_SLACK);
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
