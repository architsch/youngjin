import * as THREE from "three";
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import GraphicsManager from "../../graphics/graphicsManager";
import GameObjectComponent from "./gameObjectComponent";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import SocketsClient from "../../networking/client/socketsClient";
import App from "../../app";
import CameraUtil from "../../graphics/util/cameraUtil";
import Geometry3DUtil from "../../../shared/math/util/geometry3DUtil";
import { answerShownObservable, cameraModeObservable, pendingPurchaseElementObservable, updateObservable }
    from "../../system/clientObservables";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import MessageSegment from "../../../shared/object/types/messageSegment";
import { ScreenControl } from "../../../shared/object/types/screenControl";
import MessageLinkUtil from "../../../shared/object/util/messageLinkUtil";
import SpeakerActivityUtil from "../../../shared/object/util/speakerActivityUtil";
import OverlayClickTargetUtil from "../../graphics/util/overlayClickTargetUtil";
import MessageLinkOpenUtil from "../../ui/util/messageLinkOpenUtil";
import ScreenControlPictureUtil from "../../ui/util/screenControlPictureUtil";
import PriceTagPictureUtil from "../../ui/util/priceTagPictureUtil";
import SpinnerPictureUtil from "../../ui/util/spinnerPictureUtil";
import SpeechBubbleButton from "../types/speechBubbleButton";
import SpeechLineEffect from "../types/speechLineEffect";

// Room left between a bubble and the edges of the view (see keepInView).
const VIEW_MARGIN_PX = 8;
// How long a helper is shown thinking on the browser's word alone, before the server's takes over (see
// HelperThinkingUtil); one the server never confirms was a wrong guess.
const EXPECTED_THINKING_MS = 3000;
const PADDING_X_REM = 0.4;
// A bubble runs as wide as its speaker's type has it, unless its message could take more lines than this there: then it
// is widened until it can't, at most this many times as wide, and never past the view's sides, so that it rises less
// far over its speaker.
const MAX_LINES_AT_TYPE_WIDTH = 3;
const MAX_WIDENING = 2;
const DEFAULT_WIDTH_IN_CHARS = 18;
// What a link's button adds to its label, in characters: its margins, padding and icon. A button of the bubble's own
// (see setButtons) adds its padding, and a price its sign and the room around it, to the price's digits; words on its line
// are this far from it.
const LINK_BUTTON_EXTRA_CHARS = 4;
const BUTTON_EXTRA_CHARS = 2;
const PRICE_EXTRA_CHARS = 3;
const INLINE_BUTTON_GAP_CHARS = 1;
// The room between two of the bubble's own buttons, one under the other.
const BUTTON_GAP_EM = 0.3;
// The small print under a button of the bubble's own: its size against the bubble's words, and its color (Tailwind's
// gray-300).
const BUTTON_NOTE_SCALE = 0.7;
const BUTTON_NOTE_COLOR = "oklch(87.2% 0.01 258.338)";
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
// What a speaker shows in place of its words (see SpeakerActivityUtil.replacesWords): editing in the mode switch's green
// for Edit (Tailwind's green-300), reading a page over the game in a pale sky blue (its sky-300), away behind another tab
// as offline in a medium gray (its gray-400), and how long their dots take to come.
const ACTIVITY_LINES: {[activity: SpeakerActivity]: {word: string, color: string}} = {
    [SpeakerActivityEnumMap.Editing]: {word: "Editing", color: "oklch(87.1% 0.15 154.449)"},
    [SpeakerActivityEnumMap.Reading]: {word: "Reading", color: "oklch(82.8% 0.111 230.318)"},
    [SpeakerActivityEnumMap.Away]: {word: "Offline", color: "oklch(70.7% 0.022 261.325)"},
};
const ACTIVITY_DOTS_CYCLE_MS = 1200;
const BUBBLE_COLOR = "rgba(0, 0, 0, 0.75)";
// A line coming up (see SpeechLineEffect): how far the bubble swells, once, and over how long, with a glow and without;
// and the glow, about the bubble and in it, at rest and at its height.
const LINE_SWELL = 1.4;
const POP_MS = 400;
const BOUNCE_MS = 500;
const POP_GLOW = {
    rest: {boxShadow: "0 0 0 0 rgba(255, 244, 214, 0)", backgroundColor: BUBBLE_COLOR},
    peak: {boxShadow: "0 0 1.1rem 0.3rem rgba(255, 244, 214, 0.9)", backgroundColor: "rgba(96, 88, 64, 0.9)"},
};
// The dots by a typist's name: how long each takes to swell and shrink, and how far behind the one before it.
const TYPING_DOT_CYCLE_MS = 1000;
const TYPING_DOT_LAG_MS = 160;
// Characters about twice as wide as a Latin letter in the bubble's monospace font: Hangul, kana, CJK ideographs, and
// full-width forms.
const WIDE_CHARACTER = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;

const anchorTemp = new THREE.Vector3();
const viewSizeTemp = new THREE.Vector2();
let instanceCount = 0;
// Every bubble there is by its root element, for the one observer that tells each its size (see SpeechBubble.measure).
const bubbleByElement = new Map<Element, SpeechBubble>();
let sizeObserver: ResizeObserver | undefined;

export default class SpeechBubble extends GameObjectComponent
{
    private speechBubbleHotspot: THREE.Object3D = new THREE.Object3D();
    private textElement: HTMLElement | undefined; // CSS2D root; its transform is owned by the renderer for on-screen positioning.
    private bubbleElement: HTMLElement | undefined; // Child holding the visual box + text; safe to animate without fighting the renderer.
    private textCSS2DObject: CSS2DObject | undefined;

    private vecTemp1 = new THREE.Vector3();
    private vecTemp2 = new THREE.Vector3();

    // Set when the speaker's body isn't drawn (see PlayerGameObject), so the bubble doesn't float alone.
    private hidden: boolean = false;
    // What it was last given to say, which a redrawn bubble shows again (see refresh). The user's own words are never
    // written back to their player in a multiplayer room.
    private message: string = "";
    // Until when a helper or a pet is shown thinking before the server says so (see expectThinking).
    private thinkingExpectedUntil: number = 0;
    // The color its words show in, if not the bubble's own (see setWordsColor).
    private wordsColor: string | undefined = undefined;
    // What a click on the bubble itself does, if anything (see setOnClick).
    private onBubbleClick: (() => void) | undefined = undefined;
    // Buttons of this browser's own under the speaker's words (see setButtons), and words of its own under them (see
    // showWords), with the text those are drawn as, which they change in place.
    private buttons: SpeechBubbleButton[] = [];
    private ownWords: string = "";
    private ownWordsText: Text | undefined = undefined;
    // The parts of the message as last drawn, which its width is worked out from.
    private segments: MessageSegment[] = [];

    // How far the bubble is lowered to keep its top in view, and moved sideways to keep its sides in view.
    private lowered: number = 0;
    private shifted: number = 0;
    // Its size as the page last laid it out (see measure), none while it isn't drawn, and where in the view its speaker
    // was at the last frame (see keepInView).
    private width: number = 0;
    private height: number = 0;
    private anchorX: number = 0;
    private anchorY: number = 0;
    private readonly listenerKey = `speechBubble${++instanceCount}`;
    private listening: boolean = false;

    async onSpawn(): Promise<void>
    {
        this.gameObject.bodyObj.add(this.speechBubbleHotspot);
        this.speechBubbleHotspot.position.set(0, this.componentConfig.yOffset as number, 0);

        const metadata = this.gameObject.params.metadata[ObjectMetadataKeyEnumMap.SentMessage];
        const initialMessage = metadata ? metadata.str : "";
        this.displayMessage(initialMessage, false); // No bounce for the message already present at spawn.

        // After the overlay has placed the bubble for the frame (see GraphicsManager.update).
        updateObservable.addListener(this.listenerKey, () => this.keepInView());
        pendingPurchaseElementObservable.addListener(this.listenerKey, () => {
            if (this.buttons.length > 0)
                this.refresh();
        });
        this.listening = true;
    }

    async onDespawn(): Promise<void>
    {
        if (this.listening)
        {
            updateObservable.removeListener(this.listenerKey);
            pendingPurchaseElementObservable.removeListener(this.listenerKey);
            this.listening = false;
        }
        this.hideSpeechBubble();
    }

    update(deltaTime: number)
    {
        if (this.thinkingExpectedUntil > 0 && performance.now() >= this.thinkingExpectedUntil)
        {
            this.thinkingExpectedUntil = 0;
            this.refresh();
        }

        // If the speech bubble is active (visible), update its position and size.
        if (this.textElement)
        {
            if (this.hidden)
            {
                this.setElementHidden(true);
                return;
            }

            this.speechBubbleHotspot.getWorldPosition(this.vecTemp1);
            GraphicsManager.getCamera().getWorldPosition(this.vecTemp2);
            const dist = this.vecTemp1.distanceTo(this.vecTemp2);

            // Near, in the field of view (hides one's own bubble in first person), and optionally unoccluded, unless its
            // words are for the user.
            if (dist < 12 && CameraUtil.pointIsInFieldOfView(this.vecTemp1) &&
                (!this.componentConfig.checkLineOfSight || this.orbitCameraIsFramingSpeaker() ||
                this.speaksToUserInFirstPerson() || CameraUtil.objectIsInLineOfSight(this.vecTemp1, this.gameObject)))
            {
                const scaleFactor = Math.max(0.1, 1.5 - 0.12 * dist);
                const scaleFactorStr = `${scaleFactor.toFixed(3)}rem`;
                this.textElement.style.fontSize = scaleFactorStr;
                this.setElementHidden(false);
            }
            else
            {
                this.setElementHidden(true);
            }
        }
    }

    // Written only as it changes: set again to what it was, it still has the browser work the page's styles out anew.
    private setElementHidden(hidden: boolean): void
    {
        if (this.textElement!.hidden != hidden)
            this.textElement!.hidden = hidden;
    }

    setHidden(hidden: boolean)
    {
        this.hidden = hidden;
    }

    // Words of this browser's own under the first of its buttons (see setButtons), which nobody else sees (a kiosk's, to its
    // renter), until none takes them away. They may change by the second, so they change in place, and a press of a button
    // isn't lost to a redraw.
    showWords(words: string): void
    {
        if (words == this.ownWords)
            return;
        this.ownWords = words;
        if (words.length > 0 && this.ownWordsText?.isConnected)
        {
            this.ownWordsText.data = words;
            this.bubbleElement!.style.maxWidth = this.getMaxWidth(this.segments);
        }
        else
            this.refresh();
    }

    setMessage(message: string, broadcastToServer: boolean)
    {
        this.displayMessage(message, true);

        if (broadcastToServer)
        {
            const room = App.getCurrentRoom();
            if (!room)
            {
                console.error("SpeechBubble.setMessage :: Current room not found");
                return;
            }
            if (room.roomType != RoomTypeEnumMap.SinglePlayer)
            {
                const params = new SetObjectMetadataSignal(
                    room.id, this.gameObject.params.objectId,
                    ObjectMetadataKeyEnumMap.SentMessage, message);
                SocketsClient.emitSetObjectMetadataSignal(params);
            }
        }
    }

    onSetMetadata(key: ObjectMetadataKey, value: string): void
    {
        if (key === ObjectMetadataKeyEnumMap.SentMessage)
        {
            this.displayMessage(value, true);
            if (value.length > 0 && this.answersUser())
                answerShownObservable.set(this.gameObject.params.objectId);
        }
        else if (key === ObjectMetadataKeyEnumMap.Activity)
        {
            this.thinkingExpectedUntil = 0;
            this.refresh();
        }
    }

    // A helper or a pet shown thinking at once, for the user's line it is about to hear, until the server's word comes.
    expectThinking(): void
    {
        this.thinkingExpectedUntil = performance.now() + EXPECTED_THINKING_MS;
        this.refresh();
    }

    // Shows the message again, for a speaker whose name has changed (see GameObject.getSpeakerName), or who has turned to
    // something else (see SpeakerActivity).
    refresh(): void
    {
        this.displayMessage(this.message, false);
    }

    // The color the speaker's words show in from now on, their name aside (a pet's, by what it speaks of; see
    // PetGameObject); undefined for the bubble's own.
    setWordsColor(color: string | undefined): void
    {
        if (color == this.wordsColor)
            return;
        this.wordsColor = color;
        this.refresh();
    }

    // What a click on the bubble does from now on, besides its links' own (a pet asking for help is selected by it; see
    // PetGameObject); undefined for nothing, the bubble letting clicks through to the room.
    setOnClick(onClick: (() => void) | undefined): void
    {
        this.onBubbleClick = onClick;
        this.applyClickable();
    }

    // Buttons of this browser's own under the speaker's words, one under another, or among those words where they picture
    // its control (see SpeechBubbleButton.control), which nobody else sees, until none takes them away. A bubble with
    // nothing else to show shows the buttons alone. Set again with the same looks, they only change what a press does.
    setButtons(buttons: SpeechBubbleButton[]): void
    {
        const shown = this.buttons;
        this.buttons = buttons;
        if (shown.length != buttons.length || shown.some((button, i) => !looksAlike(button, buttons[i])))
            this.refresh();
    }

    // Scales bubbleElement, since the renderer overwrites the CSS2D root's transform each frame.
    playLineEffect(effect: SpeechLineEffect): void
    {
        if (effect == "none")
            return;
        const pops = effect == "pop";
        const rest = {transform: "scale(1)", ...(pops ? POP_GLOW.rest : {})};
        this.bubbleElement?.animate([rest, {transform: `scale(${LINE_SWELL})`, ...(pops ? POP_GLOW.peak : {})}, rest],
            {duration: pops ? POP_MS : BOUNCE_MS, easing: "ease-out"});
    }

    // Places the bubble for where its speaker is in the view at this frame (see place).
    private keepInView(): void
    {
        // Off the screen: the overlay takes a bubble behind the camera off it.
        if (!this.textElement || this.textElement.hidden || this.textElement.style.display == "none")
            return;
        this.speechBubbleHotspot.getWorldPosition(anchorTemp).project(GraphicsManager.getCamera());
        this.anchorX = anchorTemp.x;
        this.anchorY = anchorTemp.y;
        this.place();
    }

    // Read only when the page has just laid it out (see observeSize): a read once a frame has moved it would have the
    // whole page laid out then and there.
    private measure(): void
    {
        this.width = this.textElement?.offsetWidth ?? 0;
        this.height = this.textElement?.offsetHeight ?? 0;
    }

    // A long message from a speaker close by would rise past the top of the view: it is lowered over the speaker instead,
    // so that it reads from its first line, and bounces from its top. One from a speaker near a side of the view, which
    // would run past it, is moved in from that side (from the left, where it is wider than the view).
    private place(): void
    {
        if (!this.bubbleElement || this.height == 0) // Not drawn, or not laid out yet: it is placed once it is.
            return;
        const width = this.width;
        GraphicsManager.getGameRenderer().getSize(viewSizeTemp);
        const top = (1 - this.anchorY) / 2 * viewSizeTemp.y - (this.componentConfig.hangs ? 0 : this.height);
        const left = (1 + this.anchorX) / 2 * viewSizeTemp.x - 0.5 * width;
        const lowered = Math.max(0, Math.round(VIEW_MARGIN_PX - top));
        const shifted = Math.round((left < VIEW_MARGIN_PX) ? VIEW_MARGIN_PX - left
            : Math.min(0, viewSizeTemp.x - VIEW_MARGIN_PX - (left + width)));
        if (lowered == this.lowered && shifted == this.shifted)
            return;
        this.lowered = lowered;
        this.shifted = shifted;
        this.bubbleElement.style.top = `${lowered}px`;
        this.bubbleElement.style.left = `${shifted}px`;
        this.bubbleElement.style.transformOrigin = (lowered > 0) ? "top" : "";
    }

    // While the orbit frames this speaker, skip the bubble's own occlusion test: it disagrees
    // momentarily with OrbitOcclusionHider during camera turns, causing blinks.
    private orbitCameraIsFramingSpeaker(): boolean
    {
        const mode = cameraModeObservable.peek();
        return mode.type === "orbit" &&
            Geometry3DUtil.pointOverlapsAABB(this.gameObject.position, mode.target);
    }

    // A line it newly shows, local or remote, comes up as its speaker has it (see SpeechLineEffect), but not as one clears
    // (a message's time running out, see PlayerMessageExpiryUtil), nor while a speaker shows only what it is busy with,
    // under its name.
    private displayMessage(message: string, animate: boolean): void
    {
        this.message = message;
        const prepend = this.componentConfig.prependUserNameToMessage;
        const activity = this.gameObject.getSpeakerActivity();
        const busyElsewhere = SpeakerActivityUtil.replacesWords(activity);
        const saying = !busyElsewhere && message.length > 0;
        const buttonsUnder = this.getButtonsUnderWords();

        if (!prepend && !busyElsewhere && !saying && buttonsUnder.length == 0 && this.ownWords.length == 0)
        {
            this.hideSpeechBubble();
            return;
        }

        const segments: MessageSegment[] = saying ? MessageLinkUtil.parse(message) : [];
        this.segments = segments;
        this.showSpeechBubble();
        this.bubbleElement!.replaceChildren();
        this.bubbleElement!.style.maxWidth = this.getMaxWidth(segments);

        if (prepend)
        {
            const userName = this.gameObject.getSpeakerName();
            const userNameSpan = document.createElement("span");
            userNameSpan.style.color = "oklch(87.9% 0.169 91.605)";
            userNameSpan.textContent = userName + (saying ? ":" : "");
            // Someone writing a line, or a helper or a pet thinking of an answer, its last words still up.
            if (activity == SpeakerActivityEnumMap.Typing || performance.now() < this.thinkingExpectedUntil)
                userNameSpan.appendChild(createTypingDots());
            this.bubbleElement!.appendChild(userNameSpan);

            if (busyElsewhere || saying)
                this.bubbleElement!.appendChild(document.createElement("br"));
        }

        if (busyElsewhere)
            this.bubbleElement!.appendChild(createActivityLine(ACTIVITY_LINES[activity]));
        let words: HTMLElement = this.bubbleElement!;
        if (this.wordsColor != undefined && segments.length > 0)
        {
            words = document.createElement("span");
            words.style.color = this.wordsColor;
            this.bubbleElement!.appendChild(words);
        }
        for (const segment of segments)
        {
            words.appendChild((segment.kind == "text") ? document.createTextNode(segment.text)
                : (segment.kind == "control") ? this.createControl(segment.control)
                : createLinkButton(segment.href, segment.label));
        }
        // Each on a line of its own, with blocks under it: its small print, and, under the first, the bubble's own words.
        this.ownWordsText = undefined;
        let lineOpen = this.bubbleElement!.childNodes.length > 0;
        buttonsUnder.forEach((button, i) => {
            if (lineOpen)
                this.bubbleElement!.appendChild(document.createElement("br"));
            this.bubbleElement!.append(...createButtonLine(button, i > 0, () => this.pressButton(button.id)));
            const under: HTMLElement[] = [];
            if (button.note != undefined)
                under.push(createButtonNote(button.note));
            if (i == 0 && this.ownWords.length > 0)
                under.push(this.createOwnWords());
            this.bubbleElement!.append(...under);
            lineOpen = under.length == 0;
        });
        if (buttonsUnder.length == 0 && this.ownWords.length > 0)
            this.bubbleElement!.appendChild(this.createOwnWords());

        if (animate && saying)
            this.playLineEffect(this.gameObject.getLineEffect());
    }

    private getButtonsUnderWords(): SpeechBubbleButton[]
    {
        return this.buttons.filter(button => button.control == undefined);
    }

    private getButtonFor(control: ScreenControl): SpeechBubbleButton | undefined
    {
        return this.buttons.find(button => button.control == control);
    }

    // A control among the words: the button that does its work here, if there is one, or else its picture.
    private createControl(control: ScreenControl): Element
    {
        const button = this.getButtonFor(control);
        return (button == undefined) ? ScreenControlPictureUtil.create(control)
            : createButton(button, () => this.pressButton(button.id));
    }

    // As large as speech, unlike small print.
    private createOwnWords(): HTMLElement
    {
        const block = document.createElement("div");
        block.style.margin = (this.bubbleElement!.childNodes.length > 0) ? `${BUTTON_GAP_EM}em 0 0` : "0";
        this.ownWordsText = document.createTextNode(this.ownWords);
        block.appendChild(this.ownWordsText);
        return block;
    }

    // What a button does now, which may have been set since it was drawn.
    private pressButton(id: string): void
    {
        const button = this.buttons.find(button => button.id == id);
        if (button != undefined && !button.disabled)
            button.onClick();
    }

    // In characters, as many as the message needs to take no more than MAX_LINES_AT_TYPE_WIDTH lines however its words
    // wrap: a line falls short of the width by less than the longest word. A line may break on either side of a wide
    // character, as at a space, and of a link or a picture, which is a word as wide as it is drawn. Each of the bubble's
    // own buttons, on a line of its own, is such a word too, with the words round it on that line, and its small print, on
    // lines of its own, is held to as many. The bubble's own words take one line, with a character to spare.
    private getMaxWidth(segments: MessageSegment[]): string
    {
        const typeWidth = this.componentConfig.widthInChars ?? DEFAULT_WIDTH_IN_CHARS;
        let messageWidth = 0;
        let longestWordWidth = 0;
        for (const segment of segments)
        {
            const drawnWidth = (segment.kind == "link") ? Array.from(segment.label).length + LINK_BUTTON_EXTRA_CHARS
                : (segment.kind == "control") ? this.getControlWidthInChars(segment.control) : 0;
            const words = (segment.kind == "text") ? measureWords(segment.text)
                : {width: drawnWidth, longestWordWidth: drawnWidth};
            messageWidth += words.width;
            longestWordWidth = Math.max(longestWordWidth, words.longestWordWidth);
        }
        const buttonsUnder = this.getButtonsUnderWords();
        for (const button of buttonsUnder)
        {
            const wordsWidth = [button.before, button.after].reduce(
                (width, words) => width + ((words != undefined) ? measureWords(words).width + INLINE_BUTTON_GAP_CHARS : 0), 0);
            longestWordWidth = Math.max(longestWordWidth, wordsWidth + getButtonWidthInChars(button));
        }
        let width = Math.max(typeWidth, Math.ceil(messageWidth / MAX_LINES_AT_TYPE_WIDTH) + longestWordWidth);
        for (const {note} of buttonsUnder)
        {
            if (note == undefined)
                continue;
            const measured = measureWords(note);
            width = Math.max(width,
                Math.ceil(BUTTON_NOTE_SCALE * (measured.width / MAX_LINES_AT_TYPE_WIDTH + measured.longestWordWidth)));
        }
        if (this.ownWords.length > 0)
            width = Math.max(width, measureWords(this.ownWords).width + 1);
        width = Math.min(MAX_WIDENING * typeWidth, width);
        return `min(${width}ch, calc(100vw - ${2 * VIEW_MARGIN_PX}px - ${2 * PADDING_X_REM}rem))`;
    }

    private getControlWidthInChars(control: ScreenControl): number
    {
        const button = this.getButtonFor(control);
        return (button == undefined) ? ScreenControlPictureUtil.getWidthInChars(control)
            : getButtonWidthInChars(button) + INLINE_BUTTON_GAP_CHARS;
    }

    // Whether the words now up answer a line of the user's own (see GameObject.getAnsweredId).
    private answersUser(): boolean
    {
        return isUsersOwn(this.gameObject.getAnsweredId());
    }

    // Whether the words now up are for the user (see GameObject.getSpokenToIds), who sees through their player's eyes.
    private speaksToUserInFirstPerson(): boolean
    {
        return cameraModeObservable.peek().type === "firstPerson" && this.gameObject.getSpokenToIds().some(isUsersOwn);
    }

    private showSpeechBubble(): void
    {
        if (!this.textElement)
        {
            this.textElement = document.createElement("div");
            this.textElement.style = "position:absolute; font-size:0.75rem; pointer-events:none;"; // font-size (inherited by the child) is then driven per-frame in update().

            this.bubbleElement = document.createElement("div");
            // Relative, so that it can be moved into view (see keepInView) without moving the root the renderer places.
            // Its text's width, its padding aside, is the message's (see getMaxWidth).
            this.bubbleElement.style = `position:relative; margin:auto auto; box-sizing:content-box; padding:0.2rem ${PADDING_X_REM}rem; color:white; background-color:${BUBBLE_COLOR}; border-radius:0.4rem; text-align:center; white-space:normal;`;
            this.lowered = 0;
            this.shifted = 0;
            this.width = 0;
            this.height = 0;
            OverlayClickTargetUtil.makeClickable(this.bubbleElement, () => this.onBubbleClick?.());
            this.applyClickable();
            this.textElement.appendChild(this.bubbleElement);
            this.observeSize(this.textElement);

            this.textCSS2DObject = new CSS2DObject(this.textElement);
            this.speechBubbleHotspot.add(this.textCSS2DObject);
            this.textCSS2DObject.center.set(0.5, this.componentConfig.hangs ? 0 : 1);
            this.textCSS2DObject.position.set(0, 0, 0);
        }
    }

    // Only a bubble that does something when clicked takes the pointer.
    private applyClickable(): void
    {
        if (this.bubbleElement == undefined)
            return;
        this.bubbleElement.style.pointerEvents = (this.onBubbleClick != undefined) ? "auto" : "";
        this.bubbleElement.style.cursor = (this.onBubbleClick != undefined) ? "pointer" : "";
    }

    // Has the page tell the bubble whenever it lays it out at another size, whatever changed it (its words, how far it
    // is seen from, the view), before that frame is shown.
    private observeSize(element: HTMLElement): void
    {
        sizeObserver ??= new ResizeObserver(SpeechBubble.onSizesChanged);
        bubbleByElement.set(element, this);
        sizeObserver.observe(element);
    }

    // Every size is read before any bubble is moved, so that no read has the page laid out again.
    private static onSizesChanged(entries: ResizeObserverEntry[]): void
    {
        const resized: SpeechBubble[] = [];
        for (const entry of entries)
        {
            const bubble = bubbleByElement.get(entry.target);
            if (bubble == undefined)
                continue;
            bubble.measure();
            resized.push(bubble);
        }
        for (const bubble of resized)
            bubble.place();
    }

    private hideSpeechBubble(): void
    {
        if (this.textElement)
        {
            sizeObserver?.unobserve(this.textElement);
            bubbleByElement.delete(this.textElement);
            this.textElement?.remove();
            this.textElement = undefined;
            this.bubbleElement = undefined;
            this.textCSS2DObject?.removeFromParent();
            this.textCSS2DObject = undefined;
        }
    }
}

// A link in a message, as a button that opens it (see MessageLinkOpenUtil). Its address shows when the pointer rests on
// it, since its label is whatever its sender wrote.
function createLinkButton(href: string, label: string): HTMLElement
{
    const button = document.createElement("span");
    button.className = "speechBubbleLink yj-link-button";
    button.title = href;
    button.append(label, createLinkIcon());
    OverlayClickTargetUtil.makeClickable(button, () => MessageLinkOpenUtil.open(href));
    return button;
}

// The line of a button of the bubble's own (see SpeechBubble.setButtons): the button, with its words before it and after it.
// While a purchase it asked for is awaited, a spinner shows beside the last thing on it. belowAnother: a little apart from
// the button over it.
function createButtonLine(button: SpeechBubbleButton, belowAnother: boolean, press: () => void): Node[]
{
    const {id, before, after} = button;
    const element = createButton(button, press);
    // On a line of its own, it needn't give back the room its finger margins take, as one among words does.
    element.style.margin = belowAnother ? `${BUTTON_GAP_EM}em 0 0` : "0";
    const line: Node[] = (before != undefined) ? [document.createTextNode(`${before} `), element] : [element];
    let last = element;
    if (after != undefined)
    {
        last = document.createElement("span");
        last.textContent = after;
        line.push(document.createTextNode(" "), last);
    }
    if (pendingPurchaseElementObservable.peek() == id)
    {
        last.style.position = "relative";
        last.append(createSpinner());
    }
    return line;
}

// It looks as a link's does, without its arrow, and with its price after its label.
function createButton({id, label, dollars, disabled}: SpeechBubbleButton, press: () => void): HTMLElement
{
    const button = document.createElement("span");
    button.id = id;
    button.className = `speechBubbleButton yj-link-button${disabled ? " yj-link-button-disabled" : ""}`;
    button.setAttribute("aria-disabled", `${disabled}`);
    button.append(label);
    if (dollars != undefined)
    {
        const price = PriceTagPictureUtil.create(dollars) as HTMLElement;
        price.style.marginLeft = "0.4em";
        button.append(price);
    }
    OverlayClickTargetUtil.makeClickable(button, press);
    return button;
}

// Beside what holds it, out of its line, so that the line stays where it is.
function createSpinner(): HTMLElement
{
    const spinner = document.createElement("span");
    spinner.style = "position:absolute; left:calc(100% + 0.5em); top:calc(50% - 0.6em); width:1.2em; height:1.2em;";
    spinner.append(SpinnerPictureUtil.create());
    return spinner;
}

// Whether an object of the room, by its id, is the user's own player.
function isUsersOwn(playerObjectId: string): boolean
{
    const player = App.getCurrentRoom()?.objectById[playerObjectId];
    return player != undefined && player.sourceUserID == App.getUser().id;
}

function getButtonWidthInChars({label, dollars}: SpeechBubbleButton): number
{
    return Array.from(label).length + BUTTON_EXTRA_CHARS
        + ((dollars != undefined) ? `${dollars}`.length + PRICE_EXTRA_CHARS : 0);
}

function looksAlike(a: SpeechBubbleButton, b: SpeechBubbleButton): boolean
{
    return a.id === b.id && a.control === b.control && a.label === b.label && a.before === b.before && a.after === b.after
        && a.dollars === b.dollars && a.disabled === b.disabled && a.note === b.note;
}

function createButtonNote(note: string): HTMLElement
{
    const element = document.createElement("div");
    element.style = `font-size:${BUTTON_NOTE_SCALE}em; line-height:1.3; margin:0.3em 0 0.1em; color:${BUTTON_NOTE_COLOR};`;
    element.textContent = note;
    return element;
}

// How wide text runs, in characters of the bubble's font (a wide one counting two), and its longest word, which a line
// breaks on either side of, as at a space.
function measureWords(text: string): {width: number, longestWordWidth: number}
{
    let width = 0;
    let wordWidth = 0;
    let longestWordWidth = 0;
    for (const char of text)
    {
        const wide = WIDE_CHARACTER.test(char);
        width += wide ? 2 : 1;
        wordWidth = (wide || /\s/.test(char)) ? 0 : wordWidth + 1;
        longestWordWidth = Math.max(longestWordWidth, wide ? 2 : wordWidth);
    }
    return {width, longestWordWidth};
}

// A word and its dots, which come one by one and go together, each at a step rather than a fade. Dots not yet come keep
// their room, so the line stays where it is.
function createActivityLine({word, color}: {word: string, color: string}): HTMLElement
{
    const line = document.createElement("span");
    line.style = `color:${color}; font-weight:bold;`;
    line.append(word);
    for (let i = 1; i <= 3; ++i)
    {
        const dot = document.createElement("span");
        dot.textContent = ".";
        dot.animate([{opacity: 0, easing: "step-end"}, {opacity: 1, offset: i / 4}, {opacity: 1}],
            {duration: ACTIVITY_DOTS_CYCLE_MS, iterations: Infinity});
        line.append(dot);
    }
    return line;
}

// Three dots in the name's color, swelling and shrinking one after another. In ems, so that they scale with the bubble.
function createTypingDots(): HTMLElement
{
    const dots = document.createElement("span");
    dots.style = "display:inline-flex; align-items:center; gap:0.18em; height:1em; margin-left:0.35em;"
        + " vertical-align:-0.15em;";
    for (let i = 0; i < 3; ++i)
    {
        const dot = document.createElement("span");
        dot.style = "width:0.32em; height:0.32em; border-radius:50%; background-color:currentColor;";
        dot.animate([{transform: "scale(0.6)", easing: "ease-out"},
            {transform: "scale(1.35)", offset: 0.25, easing: "ease-in"},
            {transform: "scale(0.6)", offset: 0.55},
            {transform: "scale(0.6)"}],
            {duration: TYPING_DOT_CYCLE_MS, delay: i * TYPING_DOT_LAG_MS, fill: "backwards", iterations: Infinity});
        dots.append(dot);
    }
    return dots;
}

// An arrow out of the bubble, up and to the right.
function createLinkIcon(): SVGElement
{
    const icon = document.createElementNS(SVG_NAMESPACE, "svg");
    icon.setAttribute("viewBox", "0 0 12 12");
    icon.setAttribute("style", "width:0.8em; height:0.8em; margin-left:0.25em; flex-shrink:0;");
    const arrow = document.createElementNS(SVG_NAMESPACE, "path");
    arrow.setAttribute("d", "M4.5 2.5h5v5M9.5 2.5l-7 7");
    arrow.setAttribute("style", "fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round;");
    icon.append(arrow);
    return icon;
}
