import { numActiveInputElementsObservable, numOpenPopupsObservable } from "../../../../system/clientObservables";
import KeyPressUtil from "../../../../ui/util/keyPressUtil";
import ChatFocusUtil from "../../../../ui/util/chatFocusUtil";
import PlayerController from "../../playerController";

export default class FirstPersonKeyInput
{
    private upKeyPressed: boolean = false;
    private downKeyPressed: boolean = false;
    private leftKeyPressed: boolean = false;
    private rightKeyPressed: boolean = false;
    private keyVelocityX: number = 0;
    private keyVelocityY: number = 0;

    onSpawn(controller: PlayerController): void
    {
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        this.processKey = this.processKey.bind(this);
        this.onNumActiveTextInputsUpdated = this.onNumActiveTextInputsUpdated.bind(this);
        
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
        numActiveInputElementsObservable.addListener(`${controller.gameObject.params.objectId}.PlayerController`, this.onNumActiveTextInputsUpdated);
    }

    onDespawn(controller: PlayerController): void
    {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
        numActiveInputElementsObservable.removeListener(`${controller.gameObject.params.objectId}.PlayerController`);
    }

    update(deltaTime: number, controller: PlayerController): void
    {
        const keyInputX = (this.leftKeyPressed ? -0.4 : 0) + (this.rightKeyPressed ? 0.4 : 0);
        const keyInputY = (this.upKeyPressed ? 0.5 : 0) + (this.downKeyPressed ? -0.5 : 0);
        const diffX = keyInputX - this.keyVelocityX;
        const diffY = keyInputY - this.keyVelocityY;
        const accelX = 3 * deltaTime;
        const accelY = 2.5 * deltaTime;
        this.keyVelocityX = (Math.abs(diffX) > accelX)
            ? (this.keyVelocityX + accelX * (diffX > 0 ? 1 : -1))
            : keyInputX;
        this.keyVelocityY = (Math.abs(diffY) > accelY)
            ? (this.keyVelocityY + accelY * (diffY > 0 ? 1 : -1))
            : keyInputY;

        controller.dx += this.keyVelocityX;
        controller.dy += this.keyVelocityY;
    }

    private onKeyDown(ev: KeyboardEvent)
    {
        this.processKey(ev, true);
    }

    private onKeyUp(ev: KeyboardEvent)
    {
        this.processKey(ev, false);
    }

    private processKey(ev: KeyboardEvent, keyDown: boolean)
    {
        const direction = KeyPressUtil.getDirection(ev);
        if (direction == undefined || !KeyPressUtil.isArrow(ev))
            return;
        // A release always counts, so that no key is left held once a field has taken the keys meanwhile.
        if (keyDown)
        {
            if (!arrowsWalk())
                return;
            ev.preventDefault();
        }
        switch (direction)
        {
            case "up":
                this.upKeyPressed = keyDown;
                break;
            case "down":
                this.downKeyPressed = keyDown;
                break;
            case "left":
                this.leftKeyPressed = keyDown;
                break;
            case "right":
                this.rightKeyPressed = keyDown;
                break;
        }
    }

    private onNumActiveTextInputsUpdated()
    {
        // An arrow held as the chat's field comes up and takes the keyboard walks on. As the field loses it, every key is
        // let go, since the window may have too.
        if (numActiveInputElementsObservable.peek() > 0 && arrowsWalk())
            return;
        this.upKeyPressed = false;
        this.downKeyPressed = false;
        this.leftKeyPressed = false;
        this.rightKeyPressed = false;
        this.keyVelocityX = 0;
        this.keyVelocityY = 0;
    }
}

// A focused UI input takes the keys for itself, but the chat's lets the arrows through (see ChatFocusUtil). Nobody walks
// under a popup.
function arrowsWalk(): boolean
{
    return numOpenPopupsObservable.peek() == 0
        && (numActiveInputElementsObservable.peek() == 0 || ChatFocusUtil.passesArrowKeys());
}