/**
 * The wheel and the pinch as the camera reads them (PlayerPointerInput + PointerZoomInput). The DOM is stood in for.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// A stand-in canvas and window that record their listeners, so events can be fired at them directly.
const canvasListeners: {[type: string]: (ev: any) => void} = {};
const canvas = {
    style: {cursor: ""},
    addEventListener: (type: string, listener: (ev: any) => void) => { canvasListeners[type] = listener; },
    removeEventListener: (type: string) => { delete canvasListeners[type]; },
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
};
const windowListeners: {[type: string]: (ev: any) => void} = {};
vi.stubGlobal("window", {
    addEventListener: (type: string, listener: (ev: any) => void) => { windowListeners[type] = listener; },
    removeEventListener: (type: string) => { delete windowListeners[type]; },
});

// An element as far as scrolling goes: what its style lets it do, and how its contents fit its box.
class FakeElement extends EventTarget
{
    parentElement: FakeElement | null = null;
    overflowX = "visible";
    overflowY = "visible";
    scrollWidth = 300;
    clientWidth = 300;
    scrollHeight = 80;
    clientHeight = 80;
    scrollLeft = 0;
    scrollTop = 0;
    // Each scroll asked for by scrollBy, which a browser may animate.
    scrolledBy: ScrollToOptions[] = [];

    constructor(init: Partial<FakeElement> = {})
    {
        super();
        Object.assign(this, init);
    }

    scrollBy(options: ScrollToOptions): void
    {
        this.scrolledBy.push(options);
    }
}
vi.stubGlobal("Element", FakeElement);
vi.stubGlobal("getComputedStyle", (element: FakeElement) => {
    // As a browser has it.
    if (!(element instanceof FakeElement))
        throw new TypeError("getComputedStyle: parameter 1 is not of type 'Element'.");
    return {overflowX: element.overflowX, overflowY: element.overflowY};
});
vi.stubGlobal("WheelEvent", {DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2});

vi.mock("../../../src/client/graphics/graphicsManager", () => ({
    default: {
        getGameCanvas: () => canvas,
        getGameRenderer: () => ({getSize: (out: any) => out.set(800, 600)}),
    },
}));

vi.mock("../../../src/client/graphics/util/cameraUtil", () => ({
    default: {castFromPointer: vi.fn(() => undefined), getObjectFromIntersection: vi.fn()},
}));

import PlayerPointerInput from "../../../src/client/object/components/helpers/player/playerPointerInput";
import PlayerController from "../../../src/client/object/components/playerController";
import GizmoDragUtil from "../../../src/client/graphics/util/gizmoDragUtil";
import ScrollAreaUtil from "../../../src/client/ui/util/scrollAreaUtil";
import { gameModeObservable, numOpenPopupsObservable } from "../../../src/client/system/clientObservables";
import { viewScalePerWheelNotch, wheelPixelsPerNotch }
    from "../../../src/client/object/components/helpers/player/pointer/pointerZoomInput";

// What one notch of a wheel pushed away scales the view by, and what a browser reports a notch as, in pixels (or as
// three lines, or a page).
const ONE_NOTCH_IN = viewScalePerWheelNotch;
const NOTCH_PX = wheelPixelsPerNotch;

/** A row of tiles wider than its box, which scrolls sideways only (e.g. the texture strip). */
function strip(parentElement: FakeElement | null = null): FakeElement
{
    return new FakeElement({parentElement, overflowX: "auto", overflowY: "auto", scrollWidth: 900});
}

/** A column of rows taller than its box, which scrolls up and down only (e.g. a popup's form). */
function list(parentElement: FakeElement | null = null): FakeElement
{
    return new FakeElement({parentElement, overflowY: "auto", scrollHeight: 400});
}

/** Something drawn inside another element, which doesn't scroll itself (a button, a tile). */
function inside(parentElement: FakeElement | null): FakeElement
{
    return new FakeElement({parentElement});
}

// A gizmo occupying the left of the canvas.
const GIZMO_EDGE_X = 100;
const gizmo = {onMove: vi.fn(), onEnd: vi.fn(), onCancel: vi.fn()};
GizmoDragUtil.addSource("zoom-input.test", {
    pick: (ev: PointerEvent) => (ev.clientX < GIZMO_EDGE_X) ? {cursor: "move", begin: () => gizmo} : null,
});

const controller = {dx: 0, dy: 0} as unknown as PlayerController;
let input: PlayerPointerInput;

interface FiredEvent
{
    prevented: boolean;
}

function roll(target: unknown, init: Record<string, unknown> = {}): FiredEvent
{
    const ev = {target, deltaX: 0, deltaY: -NOTCH_PX, deltaMode: 0, ctrlKey: false, prevented: false,
        preventDefault() { this.prevented = true; }, ...init};
    windowListeners["wheel"]?.(ev);
    return ev;
}

// A touch event: every finger now down, as [what it landed on, x, y].
function touch(type: string, fingers: [unknown, number, number][], cancelable: boolean = true): FiredEvent
{
    const ev = {cancelable, prevented: false, preventDefault() { this.prevented = true; },
        touches: fingers.map(([target, clientX, clientY]) => ({target, clientX, clientY}))};
    windowListeners[type](ev);
    return ev;
}

function press(x: number, y: number, pointerId: number = 1): void
{
    canvasListeners["pointerdown"]({pointerId, pointerType: "touch", buttons: 1, clientX: x, clientY: y});
}

function move(x: number, y: number, pointerId: number = 1): void
{
    canvasListeners["pointermove"]({pointerId, pointerType: "touch", buttons: 1, clientX: x, clientY: y});
}

// One frame of input: the view scale the camera would read.
function frameViewScale(): number
{
    input.update(1 / 60, controller);
    return input.viewScale;
}

function frameDragDelta(): {x: number, y: number}
{
    input.update(1 / 60, controller);
    return {x: input.dragDelta.x, y: input.dragDelta.y};
}

beforeEach(() => {
    gizmo.onMove.mockClear();
    gizmo.onCancel.mockClear();
    gameModeObservable.set("edit");
    input = new PlayerPointerInput();
    input.onSpawn(controller);
});

afterEach(() => {
    input.onDespawn(controller);
    gameModeObservable.set("play");
    numOpenPopupsObservable.set(0);
});

describe("a wheel roll", () => {
    it("on the canvas zooms in either mode, and is kept from the page", () => {
        for (const mode of ["play", "edit"] as const)
        {
            gameModeObservable.set(mode);
            const ev = roll(canvas);

            expect(frameViewScale(), mode).toBeCloseTo(ONE_NOTCH_IN, 6);
            expect(ev.prevented, mode).toBe(true);
            expect(frameViewScale(), "asked for once, not every frame after").toBe(1);
        }
    });

    it("over a scrollable area is that area's, and never zooms", () => {
        for (const area of [strip(), list()])
        {
            // On the area itself, and on something inside it.
            for (const target of [area, inside(inside(area))])
            {
                const ev = roll(target);
                expect(frameViewScale()).toBe(1);
                expect(ev.prevented, "the camera keeps nothing from the browser there").toBe(false);
            }
        }
    });
});

describe("a scrollable area", () => {
    it("is the nearest element around the pointer whose contents overflow a way its style scrolls", () => {
        const outer = list();
        const row = strip(outer);
        const tile = inside(row);

        expect(ScrollAreaUtil.find(tile)).toBe(row);
        expect(ScrollAreaUtil.find(row)).toBe(row);
        expect(ScrollAreaUtil.find(tile, "x")).toBe(row);
        expect(ScrollAreaUtil.find(tile, "y"), "past the row, which only scrolls sideways").toBe(outer);
        expect(ScrollAreaUtil.find(inside(outer), "x")).toBeNull();
    });
});

describe("a pinch", () => {
    const button = inside(null);

    it("on the canvas scales the view by how far apart its fingers move, in either mode", () => {
        for (const mode of ["play", "edit"] as const)
        {
            gameModeObservable.set(mode);
            touch("touchstart", [[canvas, 300, 300]]);
            touch("touchstart", [[canvas, 300, 300], [canvas, 400, 300]]);
            expect(frameViewScale(), "landing is no movement").toBe(1);

            touch("touchmove", [[canvas, 250, 300], [canvas, 400, 300]]);
            touch("touchmove", [[canvas, 250, 300], [canvas, 450, 300]]);
            expect(frameViewScale(), mode).toBeCloseTo(2, 6);

            touch("touchmove", [[canvas, 300, 300], [canvas, 400, 300]]);
            expect(frameViewScale(), mode).toBeCloseTo(0.5, 6);
            touch("touchend", []);
        }
    });

    it("takes the drag away from a finger on the canvas, wherever its second finger lands in edit mode", () => {
        press(400, 300);
        touch("touchstart", [[canvas, 400, 300]]);
        frameDragDelta();
        move(430, 300);
        expect(frameDragDelta().x).toBeCloseTo(30);

        touch("touchstart", [[canvas, 430, 300], [button, 100, 500]]);
        move(480, 300);
        expect(frameDragDelta()).toEqual({x: 0, y: 0});

        // Nor does the drag come back once the second finger has lifted.
        touch("touchend", [[canvas, 480, 300]]);
        move(520, 300);
        expect(frameDragDelta()).toEqual({x: 0, y: 0});
    });
});
