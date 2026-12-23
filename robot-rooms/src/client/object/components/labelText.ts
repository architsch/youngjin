import GameObjectComponent from "./gameObjectComponent";
import GameObject from "../types/gameObject/gameObject";
import InstancedMeshGraphics from "./instancedMeshGraphics";
import InstancedTexturePackMaterialParams from "../../../shared/graphics/material/types/instancedTexturePackMaterialParams";
import MeshDataUtil from "../../../shared/graphics/mesh/util/meshDataUtil";
import { ObjectMetadataKey, ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import { LABEL_ATLAS_CELL_SIZE, LABEL_ATLAS_CELL_WORLD_SIZE, LABEL_ATLAS_SIZE, LABEL_COLOR_PALETTE_NAME,
    LABEL_GEOMETRY_ID, LABEL_PIXELS_PER_WORLD_UNIT } from "../../../shared/system/sharedConstants";
import ColorUtil from "../../../shared/math/util/colorUtil";
import Transform from "../../../shared/math/types/transform";
import Vec2 from "../../../shared/math/types/vec2";
import Vec3 from "../../../shared/math/types/vec3";
import ObjectScaleUtil from "../../../shared/object/util/objectScaleUtil";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectCategoryConfigMap from "../../../shared/object/maps/objectCategoryConfigMap";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import LabelTextLayoutUtil from "../util/labelTextLayoutUtil";
import LabelTextBlock from "../types/labelTextBlock";
import TextureAtlas from "../../graphics/types/texture/textureAtlas";
import TextureAtlasHolder from "../../graphics/types/texture/textureAtlasHolder";
import TextureAtlasRegion from "../../graphics/types/texture/textureAtlasRegion";
import TexelRect from "../../graphics/types/texture/texelRect";
import TextureAtlasLayoutUtil from "../../graphics/util/textureAtlasLayoutUtil";
import FontMetrics from "../../graphics/types/fontMetrics";
import FontMetricsUtil from "../../graphics/util/fontMetricsUtil";
import { graphicsContextRestoredObservable } from "../../system/clientObservables";
import fontDataUrl from "../../../../../public/app/assets/resources/Tinos/Tinos-Regular-Latin.ttf";

// An object's "Label" text, or what the object has it show instead (see setBlocks), drawn onto a patch of the
// object in the scene (not an HTML overlay), so walls occlude it. All labels in a room share one mesh and one
// atlas (one draw call). Each label holds a region of the atlas sized to its patch in whole cells, so only a
// resize reallocates it.

// Inner margin of the text area, in world units.
const PADDING = 0.025;

// A roman serif, as on brass plates and signwriting: Tinos (Times New Roman's widths), bundled rather than
// left to each system's fonts, and measured from its own file (see FontMetricsUtil), so every browser
// breaks and sizes a label's text alike. Named apart from any installed copy.
const FONT_FAMILY = "LabelTextTinos";

const NUM_ATLAS_CELLS_PER_SIDE = LABEL_ATLAS_SIZE / LABEL_ATLAS_CELL_SIZE;

export default class LabelText extends GameObjectComponent implements TextureAtlasHolder
{
    private static readonly materialParams: InstancedTexturePackMaterialParams = createMaterialParams();
    private static readonly instancedMeshId: string = MeshDataUtil.getInstancedMeshId(LABEL_GEOMETRY_ID,
        LabelText.materialParams.getMaterialId());
    private static atlas = new TextureAtlas("the label atlas", NUM_ATLAS_CELLS_PER_SIDE,
        NUM_ATLAS_CELLS_PER_SIDE);

    private instancedMeshGraphics: InstancedMeshGraphics;
    private instanceId: number = -1;
    // Where the text is drawn, as last told by the atlas (keyed by the object's id).
    private region: TextureAtlasRegion | undefined;
    // The part of the patch the text keeps to, in world units, when the object narrows it.
    private contentSize: Vec2 | undefined;
    // What is shown in place of the object's "Label", when the object lays it out itself.
    private blocks: LabelTextBlock[] | undefined;

    // Work is deferred to update(), so the several notices one edit can cause (e.g. a resize, and the
    // frame that resize rebuilds) are applied once.
    private spawned: boolean = false;
    private needsAllocation: boolean = false;
    private needsPlacement: boolean = false;
    private needsDrawing: boolean = false;
    private needsColoring: boolean = false;

    // Ahead of any label, too (see FirstRoomPreparationUtil).
    static async preload(): Promise<void>
    {
        await Promise.all([
            InstancedMeshGraphics.loadInstancedMesh(LABEL_GEOMETRY_ID, LabelText.materialParams,
                getMaxLabelsPerRoom(), true),
            loadFont(),
        ]);
    }

    // A string's width at a font size of 1, as a label draws it (see LabelTextLayoutUtil), for an object that lays out what
    // it says itself (see setBlocks). Only once a label has spawned, which loads the font.
    static measureWidth(str: string): number
    {
        const metrics = fontMetrics!;
        return FontMetricsUtil.measureWidth(metrics, FontMetricsUtil.replaceMissingChars(metrics, str));
    }

    constructor(gameObject: GameObject, componentConfig: {[key: string]: any})
    {
        super(gameObject, componentConfig);

        this.instancedMeshGraphics = gameObject.components.instancedMeshGraphics as InstancedMeshGraphics;
        if (!this.instancedMeshGraphics)
            throw new Error("LabelText requires InstancedMeshGraphics component");
    }

    async onSpawn(): Promise<void>
    {
        await LabelText.preload();
        spawnedLabelTexts.add(this);
        this.spawned = true;
        this.needsAllocation = true;
        this.needsDrawing = true;
    }

    async onDespawn(): Promise<void>
    {
        spawnedLabelTexts.delete(this);
        this.spawned = false;
        this.releaseInstance();
        LabelText.atlas.release(this.gameObject.params.objectId, this);
        this.region = undefined;
    }

    onAtlasRegionChanged(region: TextureAtlasRegion | undefined): void
    {
        this.region = region;
        this.needsPlacement = true;
    }

    onTransformChanged(resized: boolean): void
    {
        this.needsPlacement = true;
        if (resized)
        {
            this.needsAllocation = true;
            this.needsDrawing = true;
        }
    }

    onSetMetadata(key: ObjectMetadataKey, value: string): void
    {
        if (key === ObjectMetadataKeyEnumMap.Label || key === ObjectMetadataKeyEnumMap.LabelFont)
            this.needsDrawing = true;
        else if (key === ObjectMetadataKeyEnumMap.LabelColor)
            this.needsColoring = true;
    }

    // For an object that frames its text (e.g. a label's board): the text keeps to this size, centred on
    // the patch, instead of filling it. Undefined fills the patch again. Never reallocates.
    setContentSize(size: Vec2 | undefined): void
    {
        if (size?.x === this.contentSize?.x && size?.y === this.contentSize?.y)
            return;
        this.contentSize = (size != undefined) ? {x: size.x, y: size.y} : undefined;
        this.needsPlacement = true;
        this.needsDrawing = true;
    }

    // For an object that works out what it says (e.g. a rent kiosk): shown in place of its "Label". Undefined shows that
    // again.
    setBlocks(blocks: LabelTextBlock[] | undefined): void
    {
        if (JSON.stringify(blocks) === JSON.stringify(this.blocks))
            return;
        this.blocks = blocks;
        this.needsDrawing = true;
    }

    update(deltaTime: number): void
    {
        if (!this.spawned)
            return;
        if (this.needsAllocation)
        {
            this.needsAllocation = false;
            this.allocateRegion();
        }
        // Without a region there is nothing to show.
        if (this.region == undefined)
        {
            this.releaseInstance();
            return;
        }
        // The pool may be exhausted; the label then stays undrawn until an instance frees up.
        if (this.instanceId === -1 && !this.rentInstance())
            return;

        if (this.needsPlacement)
        {
            this.needsPlacement = false;
            this.place();
        }
        if (this.needsColoring)
        {
            this.needsColoring = false;
            const rgb = ColorUtil.hexToRGB(this.getFontColorHex());
            this.instancedMeshGraphics.updateInstanceColor(LabelText.instancedMeshId, this.instanceId,
                rgb.x, rgb.y, rgb.z);
        }
        if (this.needsDrawing)
            LabelText.atlas.invalidate(this.gameObject.params.objectId);
    }

    // The atlas's draw for this label (see TextureAtlasDraw), whenever its text needs drawing where it is.
    private readonly drawText = (region: TextureAtlasRegion): void =>
    {
        this.needsDrawing = false;
        const texels = this.getTextTexels(region);
        this.instancedMeshGraphics.drawCanvasAtTexel(LabelText.instancedMeshId, texels.x, texels.y,
            this.renderTextToCanvas(texels.width, texels.height));
    }

    // For when the atlas's contents were lost, not replaced (context restore, below).
    redrawLostContents(): void
    {
        this.needsDrawing = true;
    }

    // So whole-object actions (e.g. occlusion hiding) also reach the label (see OrbitOcclusionHider).
    forEachInstance(visit: (instancedMeshId: string, instanceId: number) => void)
    {
        if (this.instanceId !== -1)
            visit(LabelText.instancedMeshId, this.instanceId);
    }

    // The patch in the object's local space: localTransform with the object's scale applied (see
    // ObjectTypeConfig).
    private getPatch(): {pos: Vec3, dir: Vec3, size: Vec2}
    {
        const localTransform = this.componentConfig.localTransform as Transform;
        const scale = ObjectScaleUtil.sanitize(this.gameObject.params.objectTypeIndex,
            this.gameObject.params.transform.scale);
        return {
            pos: {
                x: localTransform.pos.x * scale.x,
                y: localTransform.pos.y * scale.y,
                z: localTransform.pos.z * scale.z,
            },
            dir: localTransform.dir,
            size: {x: localTransform.scale.x * scale.x, y: localTransform.scale.y * scale.y},
        };
    }

    // The text area in atlas texels (the same density at any size), within a region.
    private getTextTexels(region: TextureAtlasRegion): TexelRect
    {
        return TextureAtlasLayoutUtil.getDensityTexels(this.contentSize ?? this.getPatch().size, region,
            LABEL_ATLAS_CELL_SIZE, LABEL_PIXELS_PER_WORLD_UNIT);
    }

    // A region of the patch's size in whole cells; the atlas keeps the one it has while that size holds
    // (and draws the text into a new one when it doesn't; see TextureAtlas).
    private allocateRegion(): void
    {
        const size = this.getPatch().size;
        LabelText.atlas.acquire(this.gameObject.params.objectId, this,
            TextureAtlasLayoutUtil.getNumCells(size.x, LABEL_ATLAS_CELL_WORLD_SIZE),
            TextureAtlasLayoutUtil.getNumCells(size.y, LABEL_ATLAS_CELL_WORLD_SIZE),
            this.drawText);
    }

    private rentInstance(): boolean
    {
        const rentedInstanceId = this.instancedMeshGraphics.rentInstanceFromPool(LabelText.instancedMeshId);
        if (rentedInstanceId == undefined)
            return false;
        this.instanceId = rentedInstanceId;
        this.needsPlacement = true;
        this.needsColoring = true;
        return true;
    }

    private releaseInstance(): void
    {
        if (this.instanceId === -1)
            return;
        this.instancedMeshGraphics.returnInstanceToPool(LabelText.instancedMeshId, this.instanceId);
        this.instanceId = -1;
    }

    // The quad covers the text area, centred on the patch, and samples exactly the pixels drawn for it.
    private place(): void
    {
        const patch = this.getPatch();
        const {quadSize, texelRect} = TextureAtlasLayoutUtil.getLayout(this.contentSize ?? patch.size,
            this.getTextTexels(this.region!), "fill", 0);
        this.instancedMeshGraphics.updateInstanceTransform(
            LabelText.instancedMeshId, this.instanceId,
            patch.pos.x, patch.pos.y, patch.pos.z,
            patch.dir.x, patch.dir.y, patch.dir.z,
            quadSize.x, quadSize.y, 1);
        this.instancedMeshGraphics.updateInstanceTextureRect(LabelText.instancedMeshId, this.instanceId,
            texelRect.x, texelRect.y, texelRect.width, texelRect.height);
    }

    // The object's chosen ink color, falling back to its type default.
    private getFontColorHex(): string
    {
        const stored = this.gameObject.params.metadata[ObjectMetadataKeyEnumMap.LabelColor]?.str;
        if (stored != undefined && stored.length > 0)
        {
            const index = parseInt(stored);
            if (!isNaN(index))
            {
                return ColorUtil.rgbToHex(
                    ColorUtil.paletteIndexToRGB(LABEL_COLOR_PALETTE_NAME, index));
            }
        }
        return this.componentConfig.defaultFontColorHex;
    }

    // Renders the text onto a transparent canvas the size of the text area, one pixel per atlas texel.
    private renderTextToCanvas(width: number, height: number): HTMLCanvasElement
    {
        const ctx = getSharedCanvasContext();
        const canvas = ctx.canvas;
        if (canvas.width != width || canvas.height != height)
        {
            canvas.width = width; // Resizing clears the canvas, and resets the context's state too.
            canvas.height = height;
        }
        else
        {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, width, height);
        }

        // Only coverage reaches the atlas, so any opaque ink will do.
        ctx.fillStyle = "#ffffff";
        if (this.blocks != undefined)
        {
            for (const block of this.blocks)
                drawBlock(ctx, block);
            return canvas;
        }
        const padding = PADDING * LABEL_PIXELS_PER_WORLD_UNIT;
        const {autoSize, fontSize} = LabelTextUtil.getFont(this.gameObject.params);
        drawWords(ctx, LabelTextUtil.getText(this.gameObject.params), padding, padding, width - 2 * padding,
            height - 2 * padding, autoSize, fontSize);
        return canvas;
    }
}

function drawBlock(ctx: CanvasRenderingContext2D, block: LabelTextBlock): void
{
    const width = block.size.x * LABEL_PIXELS_PER_WORLD_UNIT;
    const height = block.size.y * LABEL_PIXELS_PER_WORLD_UNIT;
    const left = 0.5 * (ctx.canvas.width - width) + block.center.x * LABEL_PIXELS_PER_WORLD_UNIT;
    const top = 0.5 * (ctx.canvas.height - height) - block.center.y * LABEL_PIXELS_PER_WORLD_UNIT;
    drawWords(ctx, block.text, left, top, width, height, true, 0);
}

// Words in a rectangle of the canvas, in pixels: centred when they fit; otherwise from its top, so that what doesn't fit
// is cut off at the canvas's bottom. (fontSize is of no matter with autoSize; see LabelTextLayoutUtil.)
function drawWords(ctx: CanvasRenderingContext2D, text: string, left: number, top: number, width: number,
    height: number, autoSize: boolean, fontSize: number): void
{
    const metrics = fontMetrics!; // loaded before spawning
    const measureWidth = (str: string) => FontMetricsUtil.measureWidth(metrics, str);
    const layout = LabelTextLayoutUtil.layOut(FontMetricsUtil.replaceMissingChars(metrics, text), width, height,
        autoSize, fontSize, measureWidth);

    ctx.font = `${layout.fontSize}px ${FONT_FAMILY}, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    // The font's full height is centred in each line.
    const lineHeight = layout.fontSize * LabelTextLayoutUtil.lineSpacing;
    const firstLineTop = top + Math.max(0, 0.5 * (height - layout.lines.length * lineHeight));
    const baselineOffset = 0.5 * (lineHeight
        + layout.fontSize * (metrics.ascent - metrics.descent) / metrics.unitsPerEm);
    for (let i = 0; i < layout.lines.length; ++i)
    {
        const lineTop = firstLineTop + i * lineHeight;
        if (lineTop >= ctx.canvas.height)
            break;
        // Character by character at the font's own advances, so the browser's spacing can't stray from
        // the layout's.
        const line = layout.lines[i];
        let x = left + 0.5 * (width - measureWidth(line) * layout.fontSize);
        for (const char of line)
        {
            ctx.fillText(char, x, lineTop + baselineOffset);
            x += measureWidth(char) * layout.fontSize;
        }
    }
}

function createMaterialParams(): InstancedTexturePackMaterialParams
{
    // Negative polygon offset: the quad sits flat on a surface. As much as a glow's (see MaterialConstructorMap), which a
    // rent kiosk's lies on: with less, seen from the side it would sink behind it.
    const params = new InstancedTexturePackMaterialParams("label_text",
        LABEL_ATLAS_SIZE, LABEL_ATLAS_SIZE,
        LABEL_ATLAS_CELL_SIZE, LABEL_ATLAS_CELL_SIZE,
        "dynamicEmpty", -2, -2,
        true /* see-through around the lettering */,
        "linear" /* a glyph's edges are its legibility (see TextureFilterType) */);
    // Every label is one ink, so the atlas holds only the lettering's coverage.
    params.coverageOnly = true;
    return params;
}

// Every object that can carry a label at once: each labeled category's room cap, counted once.
function getMaxLabelsPerRoom(): number
{
    const categories = new Set<string>();
    for (const config of ObjectTypeConfigMap.getAllConfigs())
    {
        if (config.components.spawnedByAny?.labelText)
            categories.add(config.category);
    }
    let maxLabels = 0;
    categories.forEach(category => maxLabels += ObjectCategoryConfigMap.getMaxCountPerRoom(category));
    return maxLabels;
}

// One canvas serves every label, since drawCanvasAtTexel copies it into the atlas before returning.
let sharedCanvasContext: CanvasRenderingContext2D | undefined;

function getSharedCanvasContext(): CanvasRenderingContext2D
{
    if (sharedCanvasContext == undefined)
    {
        const ctx = document.createElement("canvas").getContext("2d");
        if (ctx == null)
            throw new Error("LabelText :: Failed to acquire a 2D canvas context");
        sharedCanvasContext = ctx;
    }
    return sharedCanvasContext;
}

const spawnedLabelTexts: Set<LabelText> = new Set();

let fontMetrics: FontMetrics | undefined;
let fontLoading: Promise<void> | undefined;

// Once for every label, from the bytes inlined in the bundle. Should the browser refuse the face, the text is
// still laid out by its metrics, and drawn in a fallback serif.
function loadFont(): Promise<void>
{
    if (fontLoading == undefined)
    {
        fontLoading = (async () => {
            const base64 = fontDataUrl.slice(fontDataUrl.indexOf(",") + 1);
            const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
            fontMetrics = FontMetricsUtil.parse(bytes.buffer);
            try
            {
                document.fonts.add(await new FontFace(FONT_FAMILY, bytes).load());
            }
            catch (err)
            {
                console.error(`LabelText :: Failed to load the label font (${err})`);
            }
        })();
    }
    return fontLoading;
}

// Labels live only in a render target (GPU), so all of them redraw after a context restore (as
// PictureGameObject does).
graphicsContextRestoredObservable.addListener("labelText", () => {
    spawnedLabelTexts.forEach((labelText) => labelText.redrawLostContents());
});
