import InstancedTexturePackMaterialParams from "../../../../../shared/graphics/material/types/instancedTexturePackMaterialParams";
import { HELPER_MODEL_NAME } from "../../../../../shared/graphics/mesh/composition/types/compositionConstants/npcCompositionConstants";
import PlayerCompositionParams from "../../../../../shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import NpcCompositionUtil from "../../../../../shared/graphics/mesh/composition/util/npcCompositionUtil";
import PetCompositionUtil from "../../../../../shared/graphics/mesh/composition/util/petCompositionUtil";
import MeshDataUtil from "../../../../../shared/graphics/mesh/util/meshDataUtil";
import ObjectCategoryConfigMap from "../../../../../shared/object/maps/objectCategoryConfigMap";
import { ObjectCategoryEnumMap } from "../../../../../shared/object/types/objectCategory";
import TextureAtlas from "../../../../graphics/types/texture/textureAtlas";
import TextureAtlasRegion from "../../../../graphics/types/texture/textureAtlasRegion";
import { graphicsContextRestoredObservable } from "../../../../system/clientObservables";
import GameObject from "../../../types/gameObject/gameObject";
import PrintDrawUtil, { PRINT_FONT_FAMILY } from "../../../util/printDrawUtil";
import InstancedMeshComposer from "../../instancedMeshComposer";
import InstancedMeshGraphics from "../../instancedMeshGraphics";

const GEOMETRY_ID = "Square";
// A print is drawn this large, in texels, in the proportions it is printed in (see NpcCompositionConstants.printSize).
const PRINT_WIDTH = 256;
const PRINT_HEIGHT = 224;
const MARGIN = 6;
// As large as the longest word of its model fits at.
const MODEL_FONT_SIZE = 67;
// The middle of the first word's line, and how far below it the next word's is.
const MODEL_MIDDLE = 38;
const MODEL_LINE_HEIGHT = 72;
const BARCODE_TOP = 164;
const BARCODE_HEIGHT = 54;
// Thick enough not to shimmer from a few steps off.
const BARCODE_BAR_WIDTH = 4;
// One texture for every helper's print, in cells a print large: one for each helper a room can hold at once.
const ATLAS_WIDTH = 2048;
const NUM_ATLAS_COLS = Math.floor(ATLAS_WIDTH / PRINT_WIDTH);
const NUM_ATLAS_ROWS = Math.ceil(getMaxHelpersPerRoom() / NUM_ATLAS_COLS);
const ATLAS_HEIGHT = NUM_ATLAS_ROWS * PRINT_HEIGHT;

const materialParams = new InstancedTexturePackMaterialParams("helper_print", ATLAS_WIDTH, ATLAS_HEIGHT,
    PRINT_WIDTH, PRINT_HEIGHT, "dynamicEmpty", -1, -1,
    true /* see-through around the printing */, "linear" /* lettering (see TextureFilterType) */);
// Each print is one ink, so the atlas holds only its coverage.
materialParams.coverageOnly = true;
const instancedMeshId = MeshDataUtil.getInstancedMeshId(GEOMETRY_ID, materialParams.getMaterialId());
const atlas = new TextureAtlas("the helper print atlas", NUM_ATLAS_COLS, NUM_ATLAS_ROWS);

// What is printed on the front and back of a helper's torso: its model, which tells people it is an AI, over a barcode
// of its own, as a pet's model is printed on a pet (see PetNamePlate), in the ink a pet's would take on a body of its
// torso's color. Drawn on the body in the scene, so that every helper's print in a room is one mesh and one texture. A
// helper's game object owns one, and tells it when the body has been drawn again: moved, turned, recolored or hidden.
export default class HelperPrint
{
    private readonly gameObject: GameObject;
    private readonly graphics: InstancedMeshGraphics;
    private readonly composer: InstancedMeshComposer;
    private readonly key: string;
    private region: TextureAtlasRegion | undefined;
    // None while the pool has none to give.
    private instanceIds: number[] = [];
    private loaded: boolean = false;

    private readonly holder = {onAtlasRegionChanged: (region: TextureAtlasRegion | undefined) => {
        this.region = region;
        this.place();
    }};

    constructor(gameObject: GameObject, graphics: InstancedMeshGraphics, composer: InstancedMeshComposer)
    {
        this.gameObject = gameObject;
        this.graphics = graphics;
        this.composer = composer;
        this.key = `print:${gameObject.params.objectId}`;
    }

    // Ahead of any helper, too (see FirstRoomPreparationUtil).
    static async preload(): Promise<void>
    {
        await InstancedMeshGraphics.loadInstancedMesh(GEOMETRY_ID, materialParams, 2 * getMaxHelpersPerRoom(), true);
    }

    async load(): Promise<void>
    {
        await HelperPrint.preload();
        this.loaded = true;
        spawnedPrints.add(this);
        atlas.acquire(this.key, this.holder, 1, 1, this.draw);
        this.place();
    }

    dispose(): void
    {
        if (!this.loaded)
            return;
        this.loaded = false;
        spawnedPrints.delete(this);
        atlas.release(this.key, this.holder);
        for (const instanceId of this.instanceIds)
            this.graphics.returnInstanceToPool(instancedMeshId, instanceId);
        this.instanceIds = [];
    }

    // Puts the print where the body is now drawn, parked with it when it is.
    place(): void
    {
        if (!this.loaded || this.region == undefined)
            return;
        const prints = NpcCompositionUtil.getPrints();
        if (!this.rentInstances(prints.length))
            return;
        const parked = this.composer.isParked();
        const ink = PetCompositionUtil.getPrintInk((this.composer.getParams() as PlayerCompositionParams).colors.torso);
        const texelX = this.region.col * PRINT_WIDTH;
        const texelY = this.region.row * PRINT_HEIGHT;
        prints.forEach(({offset, dir, size}, i) => {
            const instanceId = this.instanceIds[i];
            this.graphics.updateInstanceTransform(instancedMeshId, instanceId, offset.x, parked ? -9999 : offset.y,
                offset.z, dir.x, dir.y, dir.z, size.x, size.y, 1);
            this.graphics.updateInstanceTextureRect(instancedMeshId, instanceId, texelX, texelY, PRINT_WIDTH,
                PRINT_HEIGHT);
            this.graphics.updateInstanceColor(instancedMeshId, instanceId, ink.x, ink.y, ink.z);
        });
    }

    // So whole-object actions (e.g. occlusion hiding) also reach the print (see OrbitOcclusionHider).
    forEachInstance(visit: (instancedMeshId: string, instanceId: number) => void): void
    {
        for (const instanceId of this.instanceIds)
            visit(instancedMeshId, instanceId);
    }

    // All of them or none: whether it has them.
    private rentInstances(count: number): boolean
    {
        while (this.instanceIds.length < count)
        {
            const instanceId = this.graphics.rentInstanceFromPool(instancedMeshId);
            if (instanceId == undefined)
                return false;
            this.instanceIds.push(instanceId);
        }
        return true;
    }

    // Its model, and under it the barcode its key draws.
    private readonly draw = (region: TextureAtlasRegion): void =>
    {
        const ctx = PrintDrawUtil.clear(PRINT_WIDTH, PRINT_HEIGHT);
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.font = `bold ${MODEL_FONT_SIZE}px ${PRINT_FONT_FAMILY}`;
        HELPER_MODEL_NAME.split(" ").forEach((word, i) => {
            ctx.fillText(word, 0.5 * PRINT_WIDTH, MODEL_MIDDLE + i * MODEL_LINE_HEIGHT, PRINT_WIDTH - 2 * MARGIN);
        });
        PrintDrawUtil.drawBarcode(ctx, this.key, MARGIN, BARCODE_TOP, PRINT_WIDTH - 2 * MARGIN, BARCODE_HEIGHT,
            BARCODE_BAR_WIDTH);
        this.graphics.drawCanvasAtTexel(instancedMeshId, region.col * PRINT_WIDTH, region.row * PRINT_HEIGHT, ctx.canvas);
    }
}

function getMaxHelpersPerRoom(): number
{
    return ObjectCategoryConfigMap.getMaxCountPerRoom(ObjectCategoryEnumMap.Npc);
}

const spawnedPrints: Set<HelperPrint> = new Set();

// The print lives only in a render target (GPU), so all of it is drawn again after a context restore (as labels are).
graphicsContextRestoredObservable.addListener("helperPrint", () => {
    if (spawnedPrints.size > 0)
        atlas.redrawAll();
});
