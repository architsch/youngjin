import ColorUtil from "../../../shared/math/util/colorUtil";
import StringUtil from "../../../shared/math/util/stringUtil";
import Vec3 from "../../../shared/math/types/vec3";
import PlayerCompositionParams from "../../../shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import { decodeCharacterParams } from "../../../shared/graphics/mesh/composition/types/compositionCodec/playerCompositionCodec";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../shared/graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import { HELPER_MODEL_NAME } from "../../../shared/graphics/mesh/composition/types/compositionConstants/npcCompositionConstants";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ObjectCompositionUtil from "../../../shared/object/util/objectCompositionUtil";
import AgentAppearance from "../types/agentAppearance";

// A color's hue by name, in degrees up to each bound; past the last, the wheel is back at the first.
const HUES = [{upTo: 15, name: "red"}, {upTo: 45, name: "orange"}, {upTo: 70, name: "yellow"}, {upTo: 165, name: "green"},
    {upTo: 255, name: "blue"}, {upTo: 285, name: "purple"}, {upTo: 345, name: "pink"}];
// As dark as this, a color is black; as little colored, gray (white, if this light); a warm hue this dark is brown.
const BLACK_VALUE = 0.2;
const GRAY_SATURATION = 0.15;
const WHITE_VALUE = 0.8;
const BROWN_VALUE = 0.6;
const BROWN_HUES = ["red", "orange", "yellow"];
const DARK_VALUE = 0.45;
const PALE_SATURATION = 0.4;

const npcTypeIndex = ObjectTypeConfigMap.getIndexByType("Npc");

// How a player's character looks, in words, or a helper's (see AgentAppearanceUtil, which shows agents theirs and
// changes it, ChatVisitorUtil, which tells helpers and pets whom they answer, and HelperAgentUtil, which tells a helper
// its own).
const PlayerLookUtil =
{
    // The parts with a shape, by the names the customize panel shows them under, and their keys in the composition. The
    // eyes, which come after the head there, have a color only.
    PARTS: {
        head: "head",
        ears: "ear",
        hat: "hat",
        torso: "torso",
        arms: "arm",
        bottom: "bottom",
    } as {[part: string]: keyof PlayerCompositionParams["types"]},
    EYES: "eyes",
    // What each shape is, in a few words, in the order of its part's builders (PlayerHead_0 first; see PlayerHead), which
    // agents number them by, and the panel lays them out in. A shape redesigned there is described anew here.
    SHAPE_NAMES: {
        head: ["box", "drum, its round face forward", "can, round all around", "rolling pin, round on top",
            "box banded around the middle", "cylinder banded around the middle"],
        ears: ["box", "disc", "plate with a knob", "speaker: a wide disc with a small one on it", "block with an antenna",
            "wing sweeping back"],
        hat: ["antenna", "brimmed hat", "flat cap", "propeller beanie", "crown", "crest"],
        torso: ["box", "cylinder", "broad block over a narrower one", "chest, narrow waist and hips",
            "broad cylinder over a narrower one", "bellows"],
        arms: ["straight block", "thick upper arm, thin forearm", "thin arm with a hand", "pipe with ball joints",
            "forearm held forward, with a fist", "pincer"],
        bottom: ["a big wheel on each side", "two wheels on each side", "three small wheels on each side",
            "one wheel in a fork, like a unicycle", "two wheels in a frame, like a bicycle",
            "three wheels in a row under a deck"],
    } as {[part: string]: string[]},
    // A helper's head and torso, which are its own whatever its look stores (see NpcCompositionCodec), and what its eyes'
    // color lights in their place: its face.
    HELPER_SHAPE_NAMES: {
        head: "box with a screen on its front for a face",
        torso: `short box printed "${HELPER_MODEL_NAME}" and a barcode, on a long waist`,
    } as {[part: string]: string},
    FACE: "face",
    // The look browsers draw a character in (see ObjectCompositionUtil): what it stores, or else its default.
    read: (obj: AddObjectSignal): PlayerCompositionParams =>
    {
        const params = {} as PlayerCompositionParams;
        ObjectCompositionUtil.decode(obj, params, []);
        return params;
    },
    describe: (obj: AddObjectSignal): AgentAppearance =>
    {
        const params = PlayerLookUtil.read(obj);
        const helper = obj.objectTypeIndex == npcTypeIndex;
        const appearance: AgentAppearance = {};
        for (const [part, key] of Object.entries(PlayerLookUtil.PARTS))
        {
            const own = helper ? PlayerLookUtil.HELPER_SHAPE_NAMES[part] : undefined;
            const color = ColorUtil.rgbToHex(params.colors[key]);
            appearance[part] = (own != undefined) ? {shape_name: own, color}
                : {shape: params.types[key] + 1, shape_name: PlayerLookUtil.SHAPE_NAMES[part][params.types[key]], color};
            if (part == "head")
                appearance[helper ? PlayerLookUtil.FACE : PlayerLookUtil.EYES] = {color: ColorUtil.rgbToHex(params.colors.eye)};
        }
        return appearance;
    },
    // The same in one line of plain words, each part's color by name: for what is told a model that plays a character.
    describeInWords: (obj: AddObjectSignal): string =>
    {
        return toWords(PlayerLookUtil.read(obj), obj.objectTypeIndex == npcTypeIndex);
    },
    // Likewise, of a look as a character's metadata stores it, a player's or a helper's; "" for one that is no
    // character's (see CompositionMetadataUtil).
    describeStoredInWords: (look: string): string =>
    {
        const codecType = StringUtil.convertVisibleASCIIToRawNumber(look, 0, -1);
        const {Player, Npc} = InstancedMeshCompositionCodecTypeEnumMap;
        if (codecType != Player && codecType != Npc)
            return "";
        const params = {} as PlayerCompositionParams;
        decodeCharacterParams(look, params);
        return toWords(params, codecType == Npc);
    },
    // A color (each of its parts up to 255) by a plain name: a character's parts', and a pet's body's (see
    // PetChatUtil).
    nameColor: ({x: r, y: g, z: b}: Vec3): string =>
    {
        const max = Math.max(r, g, b);
        const range = max - Math.min(r, g, b);
        const value = max / 255;
        const saturation = (max == 0) ? 0 : range / max;
        if (value < BLACK_VALUE)
            return "black";
        if (saturation < GRAY_SATURATION)
            return (value > WHITE_VALUE) ? "white" : "gray";
        const sector = (max == r) ? ((g - b) / range + 6) % 6 : (max == g) ? (b - r) / range + 2 : (r - g) / range + 4;
        const hue = (HUES.find(({upTo}) => 60 * sector < upTo) ?? HUES[0]).name;
        if (BROWN_HUES.includes(hue) && value < BROWN_VALUE)
            return "brown";
        return `${(value < DARK_VALUE) ? "dark " : (saturation < PALE_SATURATION) ? "pale " : ""}${hue}`;
    },
}

// helper: whether it is a helper's look.
function toWords(params: PlayerCompositionParams, helper: boolean): string
{
    const {nameColor} = PlayerLookUtil;
    return Object.entries(PlayerLookUtil.PARTS).flatMap(([part, key]) => [
        `${part}: ${(helper ? PlayerLookUtil.HELPER_SHAPE_NAMES[part] : undefined)
            ?? PlayerLookUtil.SHAPE_NAMES[part][params.types[key]]} (${nameColor(params.colors[key])})`,
        ...(part == "head" ? [`${helper ? PlayerLookUtil.FACE : PlayerLookUtil.EYES}: ${nameColor(params.colors.eye)}`]
            : []),
    ]).join("; ");
}

export default PlayerLookUtil;
