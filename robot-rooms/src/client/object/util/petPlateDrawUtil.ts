import PetCompositionConstants from "../../../shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PrintDrawUtil, { PRINT_FONT_FAMILY as FONT_FAMILY } from "./printDrawUtil";

// A plate is drawn this large, in texels, and the word over a battery indicator within this much of one.
export const PET_PLATE_WIDTH = 256;
export const PET_PLATE_HEIGHT = 144;
export const PET_POWER_LABEL_WIDTH = 128;
export const PET_POWER_LABEL_HEIGHT = 40;
// The model every pet is, printed on it so that people see it is a pet an AI plays. The barcode beside it starts where
// it ends, in whatever font draws it.
export const PET_MODEL_NAME = "AI-Pet";
export const PET_POWER_LABEL = "Power";

const MARGIN = 6;
const MODEL_FONT_SIZE = 40;
// Thin enough for a good many bars in the little room the model leaves them.
const BARCODE_BAR_WIDTH = 2;
// The box the name goes in, where the pet's label lies under it (see PetCompositionConstants.nameBox).
const NAME_BOX = PetCompositionConstants.nameBox;
const BOX_LEFT = Math.round(NAME_BOX.left * PET_PLATE_WIDTH);
const BOX_RIGHT = Math.round(NAME_BOX.right * PET_PLATE_WIDTH);
const BOX_TOP = Math.round(NAME_BOX.top * PET_PLATE_HEIGHT);
const BOX_BOTTOM = Math.round(NAME_BOX.bottom * PET_PLATE_HEIGHT);
// Where a plate is parted, from its top (see PetNamePlate): in the blank between its model and barcode and the box.
export const PET_PLATE_SPLIT_ROW = BOX_TOP - 4;
const BOX_BORDER = 4;
const NAME_MAX_FONT_SIZE = 44;
const NAME_MIN_FONT_SIZE = 14;
const POWER_FONT_SIZE = 34;

// What is printed on a pet (see PetNamePlate), as coverage alone: whoever shows it gives it its ink.
const PetPlateDrawUtil =
{
    // The plate under a pet's face, and on its back: its model, a barcode of its own (seed: what tells it from other
    // pets), and its name in a box, as large as the box lets it be. The canvas is shared, so it is to be copied before
    // the next draw.
    drawPlate: (name: string, seed: string): HTMLCanvasElement =>
    {
        const ctx = PrintDrawUtil.clear(PET_PLATE_WIDTH, PET_PLATE_HEIGHT);
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";

        ctx.font = `bold ${MODEL_FONT_SIZE}px ${FONT_FAMILY}`;
        ctx.textAlign = "left";
        ctx.fillText(PET_MODEL_NAME, MARGIN, 0.5 * BOX_TOP + 2);
        const barcodeLeft = MARGIN + Math.ceil(ctx.measureText(PET_MODEL_NAME).width) + 12;
        PrintDrawUtil.drawBarcode(ctx, seed, barcodeLeft, 10, PET_PLATE_WIDTH - MARGIN - barcodeLeft, BOX_TOP - 20,
            BARCODE_BAR_WIDTH);

        const boxWidth = BOX_RIGHT - BOX_LEFT;
        const boxHeight = BOX_BOTTOM - BOX_TOP;
        ctx.fillRect(BOX_LEFT, BOX_TOP, boxWidth, boxHeight);
        ctx.clearRect(BOX_LEFT + BOX_BORDER, BOX_TOP + BOX_BORDER, boxWidth - 2 * BOX_BORDER, boxHeight - 2 * BOX_BORDER);

        const nameWidth = boxWidth - 2 * (BOX_BORDER + 6);
        let fontSize = NAME_MAX_FONT_SIZE;
        ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
        while (fontSize > NAME_MIN_FONT_SIZE && ctx.measureText(name).width > nameWidth)
            ctx.font = `bold ${--fontSize}px ${FONT_FAMILY}`;
        ctx.textAlign = "center";
        ctx.fillText(name, BOX_LEFT + 0.5 * boxWidth, BOX_TOP + 0.5 * boxHeight + 2, nameWidth);
        return ctx.canvas;
    },
    // The word over a battery indicator.
    drawPowerLabel: (): HTMLCanvasElement =>
    {
        const ctx = PrintDrawUtil.clear(PET_POWER_LABEL_WIDTH, PET_POWER_LABEL_HEIGHT);
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.font = `bold ${POWER_FONT_SIZE}px ${FONT_FAMILY}`;
        ctx.fillText(PET_POWER_LABEL, 0.5 * PET_POWER_LABEL_WIDTH, 0.5 * PET_POWER_LABEL_HEIGHT + 2, PET_POWER_LABEL_WIDTH - 4);
        return ctx.canvas;
    },
}

export default PetPlateDrawUtil;
