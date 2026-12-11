import PetCompositionConstants, { PET_DEFAULT_WIDTH_SCALE } from "../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import InstancedMeshCompositionPart from "../../../shared/graphics/mesh/composition/types/instancedMeshCompositionPart";
import PetCompositionUtil from "../../../shared/graphics/mesh/composition/util/petCompositionUtil";
import Vec2 from "../../../shared/math/types/vec2";
import Vec3 from "../../../shared/math/types/vec3";
import ColorUtil from "../../../shared/math/util/colorUtil";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import { FaceExpressionEnumMap } from "../../../shared/object/types/faceExpression";
import { PET_COLOR_PALETTE_NAME } from "../../../shared/object/util/petIdentityUtil";
import { PET_RUST_LEVELS } from "../../../shared/object/util/petShownStateUtil";
import TinLookUtil from "../../graphics/util/tinLookUtil";
import PetPlateDrawUtil, { PET_PLATE_HEIGHT, PET_PLATE_SPLIT_ROW, PET_PLATE_WIDTH } from "../../object/util/petPlateDrawUtil";
import IsometricProjectionUtil from "../svg/util/isometricProjectionUtil";

const C = PetCompositionConstants;
// At most this many of the picture's pixels to a CSS pixel.
const MAX_PIXEL_RATIO = 2;
// Room left around the pet, as a share of the picture's side.
const PADDING = 0.06;
// How far past its outline a face still takes a pixel, as a share of its side, so that none is left out between two.
const FACE_SLACK = 0.002;
const UP: Vec3 = {x: 0, y: 1, z: 0};
// What a screen and a battery indicator show where nothing is lit, as instancedEmissiveShader draws them.
const SCREEN_COLOR = "rgb(52, 53, 55)";
const CELL_COLOR = "rgb(41, 43, 43)";
const CASING_COLOR = "rgb(121, 124, 124)";
// Points of a wheel's own shape its color is averaged over: one flat color does for a thing so small.
const WHEEL_SAMPLES: Vec3[] = [0, 1, 2, 3, 4, 5].map(i => ({x: 0.3 * Math.cos(i), y: 0.3 * Math.sin(i), z: 0.5}));

// The tin of the last picture drawn, which only its color and its rust change.
let tinLayer: {key: string, canvas: HTMLCanvasElement} | undefined;
let printCanvas: HTMLCanvasElement | undefined;

// The picture of a pet in the form that generates or changes one (see PetPreview): the pet's own parts (see
// PetCompositionUtil), seen from in front of it, to one side and above, with no perspective, as the pictures of a
// character's parts are (see IsometricProjectionUtil). Drawn on a 2D canvas, cheaply: its tin a pixel at a time, as the
// game's tin looks at that point (see TinLookUtil), so that its rust is the rust the pet will show, its face and its
// battery indicator as flat shapes, and what is printed on it as the game prints it (see PetPlateDrawUtil).
const PetPreviewUtil =
{
    // Fills the canvas, at the size it is laid out at. rust and batteryLevel: as PetShownState has them.
    draw: (canvas: HTMLCanvasElement, name: string, colorIndex: number, rust: number, batteryLevel: number): void =>
    {
        const size = Math.round(canvas.clientWidth * Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1));
        const ctx = canvas.getContext("2d");
        if (size <= 0 || ctx == null)
            return;
        if (canvas.width != size || canvas.height != size)
        {
            canvas.width = size;
            canvas.height = size;
        }
        const bodyColor = ColorUtil.paletteIndexToRGB(PET_COLOR_PALETTE_NAME, colorIndex);
        const parts = PetCompositionUtil.buildParts();
        PetCompositionUtil.paint(parts, bodyColor);
        PetCompositionUtil.pose(parts, rust, PET_RUST_LEVELS, batteryLevel, FaceExpressionEnumMap.Neutral, false, false);
        const wheels = parts.slice(C.firstWheelIndex, C.firstWheelIndex + C.numWheels);
        // The base, the upper half on it, and the label on its front, each over the last.
        const boxes = [parts[C.baseIndex], parts[C.headIndex], parts[C.firstLabelIndex]];
        const place = fit([...wheels, ...boxes], size);

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, size, size);
        // The wheels first: the base hides all of each that is tucked up into it.
        drawWheels(ctx, wheels, place);
        ctx.drawImage(getTinLayer(boxes, place, size, `${size} ${colorIndex} ${rust}`), 0, 0);
        drawPrint(ctx, name, bodyColor, place);
        drawScreen(ctx, parts[C.screenIndex], place);
        drawBattery(ctx, parts[C.firstBatteryIndex], batteryLevel, place);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
}

// A point of the pet's own space in the space the view is drawn from: as narrow as a pet is drawn, and mirrored across
// its width, which turns the view IsometricProjectionUtil draws (a mirror image of what stands before it) into a true
// one, from the pet's other side.
function toView(point: Vec3): Vec3
{
    return {x: -PET_DEFAULT_WIDTH_SCALE * point.x, y: point.y, z: point.z};
}

// A part likewise. One that faces sideways lies across the pet by its own depth.
function toViewPart(part: InstancedMeshCompositionPart): InstancedMeshCompositionPart
{
    const sideways = Math.abs(part.dir.x) > 0.5;
    return {...part, offset: toView(part.offset), dir: {...part.dir, x: -part.dir.x},
        scale: sideways ? {...part.scale, z: PET_DEFAULT_WIDTH_SCALE * part.scale.z}
            : {...part.scale, x: PET_DEFAULT_WIDTH_SCALE * part.scale.x}};
}

// Where a point of the view's space lies in a picture of that size which the parts just fit in.
function fit(parts: InstancedMeshCompositionPart[], size: number): (viewPoint: Vec3) => Vec2
{
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const part of parts)
    {
        for (const corner of IsometricProjectionUtil.getVisiblePolygons(toViewPart(part)).flat())
        {
            const {x, y} = IsometricProjectionUtil.project(corner);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
        }
    }
    const scale = (1 - 2 * PADDING) * size / Math.max(maxX - minX, maxY - minY);
    const originX = 0.5 * (size - (minX + maxX) * scale);
    const originY = 0.5 * (size - (minY + maxY) * scale);
    return viewPoint => {
        const {x, y} = IsometricProjectionUtil.project(viewPoint);
        return {x: originX + x * scale, y: originY + y * scale};
    };
}

// The farther ones first, each in the one color its tin averages to, lit by the way each face looks.
function drawWheels(ctx: CanvasRenderingContext2D, wheels: InstancedMeshCompositionPart[],
    place: (viewPoint: Vec3) => Vec2): void
{
    const getDepth = (wheel: InstancedMeshCompositionPart) => wheel.offset.x + wheel.offset.y - wheel.offset.z;
    for (const wheel of wheels.map(toViewPart).sort((a, b) => getDepth(a) - getDepth(b)))
    {
        const colors = WHEEL_SAMPLES.map(position => TinLookUtil.getColor(wheel.color, position, wheel.scale, wheel.rust ?? 0));
        const color = Vector3DUtil.scale(colors.reduce((sum, each) => Vector3DUtil.add(sum, each)), 1 / colors.length);
        for (const polygon of IsometricProjectionUtil.getVisiblePolygons(wheel))
        {
            const shade = IsometricProjectionUtil.getShade(polygon);
            ctx.fillStyle = `rgb(${color.x * shade}, ${color.y * shade}, ${color.z * shade})`;
            ctx.beginPath();
            polygon.map(place).forEach(({x, y}, i) => (i == 0) ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
            ctx.closePath();
            ctx.fill();
        }
    }
}

// The boxes' faces, painted into a picture of their own, which is kept: only a new size, color or rust draws it again.
function getTinLayer(boxes: InstancedMeshCompositionPart[], place: (viewPoint: Vec3) => Vec2, size: number,
    key: string): HTMLCanvasElement
{
    if (tinLayer?.key == key)
        return tinLayer.canvas;
    const canvas = tinLayer?.canvas ?? document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(size, size);
    for (const box of boxes)
        paintBox(image, box, place);
    ctx.putImageData(image, 0, 0);
    tinLayer = {key, canvas};
    return canvas;
}

// Paints each face of a box that shows, a pixel at a time: as its tin looks at that point of it, lit by the way the
// face looks.
function paintBox(image: ImageData, box: InstancedMeshCompositionPart, place: (viewPoint: Vec3) => Vec2): void
{
    const viewBox = toViewPart(box);
    const {offset: middle, scale} = viewBox;
    for (const polygon of IsometricProjectionUtil.getVisiblePolygons(viewBox))
    {
        // A corner of the face and the two beside it, in the view's space and in the picture.
        const [corner, along, , across] = polygon;
        const [a, b, d] = [corner, along, across].map(place);
        const edge1 = {x: b.x - a.x, y: b.y - a.y};
        const edge2 = {x: d.x - a.x, y: d.y - a.y};
        const area = edge1.x * edge2.y - edge1.y * edge2.x;
        if (Math.abs(area) < 1e-9)
            continue;
        const shade = IsometricProjectionUtil.getShade(polygon);
        const xs = [a.x, b.x, d.x, b.x + edge2.x];
        const ys = [a.y, b.y, d.y, b.y + edge2.y];
        const minX = Math.max(0, Math.floor(Math.min(...xs))), maxX = Math.min(image.width - 1, Math.ceil(Math.max(...xs)));
        const minY = Math.max(0, Math.floor(Math.min(...ys))), maxY = Math.min(image.height - 1, Math.ceil(Math.max(...ys)));
        for (let y = minY; y <= maxY; ++y)
        {
            for (let x = minX; x <= maxX; ++x)
            {
                // How far along each of the face's two sides the pixel's middle lies, from 0 to 1 within the face.
                const dx = x + 0.5 - a.x, dy = y + 0.5 - a.y;
                const s = (dx * edge2.y - dy * edge2.x) / area;
                const t = (edge1.x * dy - edge1.y * dx) / area;
                if (s < -FACE_SLACK || s > 1 + FACE_SLACK || t < -FACE_SLACK || t > 1 + FACE_SLACK)
                    continue;
                // The point of the box there, as a point of the part's own unit shape, which faces the pet's front.
                const at = (axis: "x" | "y" | "z") => (corner[axis] + s * (along[axis] - corner[axis])
                    + t * (across[axis] - corner[axis]) - middle[axis]) / scale[axis];
                const color = TinLookUtil.getColor(box.color, {x: at("x"), y: at("y"), z: -at("z")}, scale, box.rust ?? 0);
                const i = 4 * (y * image.width + x);
                image.data[i] = color.x * shade;
                image.data[i + 1] = color.y * shade;
                image.data[i + 2] = color.z * shade;
                image.data[i + 3] = 255;
            }
        }
    }
}

// Where a flat thing on the pet's front or side lies in the picture: its middle, and how far its right edge and its
// top edge lie from that, as whoever stands before it sees them.
function getFrame(middle: Vec3, normal: Vec3, width: number, height: number, place: (viewPoint: Vec3) => Vec2):
    {middle: Vec2, right: Vec2, up: Vec2, aspect: number}
{
    const rightward = Vector3DUtil.cross(UP, normal);
    const at = (rightShare: number, upShare: number) => place(toView(Vector3DUtil.add(middle, Vector3DUtil.add(
        Vector3DUtil.scale(rightward, rightShare * width), Vector3DUtil.scale(UP, upShare * height)))));
    const [m, r, u] = [at(0, 0), at(0.5, 0), at(0, 0.5)];
    const drawnWidth = width * Vector3DUtil.length(toView(rightward));
    return {middle: m, right: {x: r.x - m.x, y: r.y - m.y}, up: {x: u.x - m.x, y: u.y - m.y}, aspect: drawnWidth / height};
}

// What is printed on the plate on its front: its model and barcode in the ink that shows on its body, its name in the
// label's (see PetNamePlate).
function drawPrint(ctx: CanvasRenderingContext2D, name: string, bodyColor: Vec3, place: (viewPoint: Vec3) => Vec2): void
{
    const plate = PetCompositionUtil.getPlates().find(each => each.dir.z < 0);
    if (plate == undefined)
        return;
    printCanvas ??= document.createElement("canvas");
    printCanvas.width = PET_PLATE_WIDTH;
    printCanvas.height = PET_PLATE_HEIGHT;
    const print = printCanvas.getContext("2d")!;
    print.drawImage(PetPlateDrawUtil.drawPlate(name, name), 0, 0);
    // Each ink over what is drawn in its band alone, the rest of the drawing left as it is.
    print.globalCompositeOperation = "source-atop";
    print.fillStyle = ColorUtil.rgbToHex(PetCompositionUtil.getPrintInk(bodyColor));
    print.fillRect(0, 0, PET_PLATE_WIDTH, PET_PLATE_SPLIT_ROW);
    print.fillStyle = ColorUtil.rgbToHex(C.inkColor);
    print.fillRect(0, PET_PLATE_SPLIT_ROW, PET_PLATE_WIDTH, PET_PLATE_HEIGHT - PET_PLATE_SPLIT_ROW);

    // The drawing's own pixels, from its top left corner, across and down.
    const {middle, right, up} = getFrame(plate.offset, plate.dir, plate.size.x, plate.size.y, place);
    ctx.setTransform(2 * right.x / PET_PLATE_WIDTH, 2 * right.y / PET_PLATE_WIDTH, -2 * up.x / PET_PLATE_HEIGHT,
        -2 * up.y / PET_PLATE_HEIGHT, middle.x - right.x + up.x, middle.y - right.y + up.y);
    ctx.drawImage(printCanvas, 0, 0);
}

// Has what is drawn next lie on a flat part: in units of the part's height about its middle, x to the right and y up,
// as instancedEmissiveShader draws within one. How many times its height it is wide.
function drawOn(ctx: CanvasRenderingContext2D, part: InstancedMeshCompositionPart, place: (viewPoint: Vec3) => Vec2): number
{
    const {middle, right, up, aspect} = getFrame(part.offset, part.dir, part.scale.x, part.scale.y, place);
    ctx.setTransform(2 * right.x / aspect, 2 * right.y / aspect, 2 * up.x, 2 * up.y, middle.x, middle.y);
    return aspect;
}

// Its face at rest on its screen, as the shader lays one out: two round eyes over a level mouth.
function drawScreen(ctx: CanvasRenderingContext2D, screen: InstancedMeshCompositionPart,
    place: (viewPoint: Vec3) => Vec2): void
{
    const aspect = drawOn(ctx, screen, place);
    ctx.fillStyle = SCREEN_COLOR;
    fillRoundBox(ctx, 0, 0, 0.5 * aspect, 0.5, 0.13);
    ctx.fillStyle = ColorUtil.rgbToHex(screen.color);
    for (const side of [-1, 1])
    {
        ctx.beginPath();
        ctx.arc(side * 0.24 * aspect, 0.12, 0.105, 0, 2 * Math.PI);
        ctx.fill();
    }
    ctx.fillRect(-0.29, -0.22, 0.58, 0.04);
}

// Its battery indicator, likewise: a casing with its nub, and three cells, as many of them lit as its charge lights.
function drawBattery(ctx: CanvasRenderingContext2D, battery: InstancedMeshCompositionPart, level: number,
    place: (viewPoint: Vec3) => Vec2): void
{
    const halfWidth = 0.5 * drawOn(ctx, battery, place);
    const casingMiddle = -0.07 * halfWidth;
    const casingHalfWidth = 0.86 * halfWidth;
    ctx.fillStyle = CASING_COLOR;
    fillRoundBox(ctx, casingMiddle, 0, casingHalfWidth, 0.42, 0.1);
    fillRoundBox(ctx, 0.89 * halfWidth, 0, 0.08 * halfWidth, 0.17, 0.04);
    const cellHalfWidth = (casingHalfWidth - 0.09 - 0.06) / 3;
    for (let i = 0; i < 3; ++i)
    {
        ctx.fillStyle = (i < level) ? ColorUtil.rgbToHex(battery.color) : CELL_COLOR;
        fillRoundBox(ctx, casingMiddle + (i - 1) * (2 * cellHalfWidth + 0.06), 0, cellHalfWidth, 0.42 - 0.09, 0.03);
    }
}

function fillRoundBox(ctx: CanvasRenderingContext2D, x: number, y: number, halfWidth: number, halfHeight: number,
    radius: number): void
{
    const left = x - halfWidth, right = x + halfWidth, bottom = y - halfHeight, top = y + halfHeight;
    ctx.beginPath();
    ctx.moveTo(left + radius, bottom);
    ctx.arcTo(right, bottom, right, top, radius);
    ctx.arcTo(right, top, left, top, radius);
    ctx.arcTo(left, top, left, bottom, radius);
    ctx.arcTo(left, bottom, right, bottom, radius);
    ctx.closePath();
    ctx.fill();
}

export default PetPreviewUtil;
