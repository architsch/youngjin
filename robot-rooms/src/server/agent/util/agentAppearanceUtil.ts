import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import PlayerObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import ColorUtil from "../../../shared/math/util/colorUtil";
import CompositionMetadataUtil from "../../../shared/graphics/mesh/composition/util/compositionMetadataUtil";
import PlayerCompositionConstants from "../../../shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import PlayerCompositionParams from "../../../shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import BuyItemSignal from "../../../shared/inventory/types/buyItemSignal";
import { InventoryItemTypeEnumMap } from "../../../shared/inventory/types/inventoryItemType";
import PlayerShapeItemUtil from "../../../shared/inventory/util/playerShapeItemUtil";
import Room from "../../../shared/room/types/room";
import { PLAYER_SHAPE_PRICE_DOLLARS } from "../../../shared/system/sharedConstants";
import AgentUserContext from "../types/agentUserContext";
import AgentAppearance from "../types/agentAppearance";
import AgentRoomUtil from "./agentRoomUtil";
import AgentSignalUtil from "./agentSignalUtil";
import AgentBudgetUtil from "./agentBudgetUtil";
import HelperAgentUtil from "./helperAgentUtil";
import PlayerLookUtil from "./playerLookUtil";

// The parts, what each shape is, and a character's look read and described (see PlayerLookUtil).
const {PARTS, EYES, SHAPE_NAMES, read: readParams, describe} = PlayerLookUtil;

const PART_PALETTE = "Player";
const EYE_PALETTE = "PlayerEye";

const playerTypeIndex = ObjectTypeConfigMap.getIndexByType("Player");

// How a character looks, as people see it, and an agent's own changed as a person changes theirs in the customize
// panel: part by part, through the same metadata (see CustomizePlayerPanel).
const AgentAppearanceUtil =
{
    // How many shapes each part can take.
    getShapeCounts: (): {[part: string]: number} =>
    {
        return Object.fromEntries(Object.entries(PARTS).map(([part, key]) =>
            [part, PlayerCompositionConstants.numTypes[key]]));
    },
    // The agent's own look and what it can take, or the look of someone in its room, by name.
    look: (ctx: AgentUserContext, person?: string): object =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        const me = AgentRoomUtil.getMyPlayer(ctx);
        if (room == undefined || me == undefined)
            return {error: "You aren't in a room."};
        if (person != undefined && person.trim().length > 0)
        {
            const character = findCharacter(room, person);
            return (character == undefined) ? {error: `Nobody named "${person}" is in this room.`}
                : {name: character.name, appearance: describe(character.obj)};
        }
        return {
            appearance: describe(me),
            shapes: SHAPE_NAMES,
            locked_shapes: getLockedShapes(ctx),
            shape_price_dollars: PLAYER_SHAPE_PRICE_DOLLARS,
            dollars: ctx.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0,
            part_colors: getHexes(PART_PALETTE),
            eye_colors: getHexes(EYE_PALETTE),
            note: "Each part's shapes are numbered from 1, in the order listed. A color given is changed to the nearest "
                + "one its part can take. change_appearance changes yours, but for a locked shape, which unlock_shape buys.",
        };
    },
    // Only what the request names changes. Costs an edit, as a change in the panel does, unless nothing changes.
    change: async (ctx: AgentUserContext, request: AgentAppearance): Promise<object> =>
    {
        const room = AgentRoomUtil.getCurrentRoom(ctx);
        const me = AgentRoomUtil.getMyPlayer(ctx);
        if (room == undefined || me == undefined)
            return {error: "You aren't in a room."};

        const params = readParams(me);
        const before = encode(params);
        for (const [part, change] of Object.entries(request))
        {
            if (change == undefined)
                continue;
            const key = PARTS[part];
            if (key == undefined && part != EYES)
                return {error: `There is no part "${part}": the parts are ${[...Object.keys(PARTS), EYES].join(", ")}.`};
            if (change.shape != undefined)
            {
                if (key == undefined)
                    return {error: "The eyes have a color, and no shape."};
                const numShapes = PlayerCompositionConstants.numTypes[key];
                if (!Number.isInteger(change.shape) || change.shape < 1 || change.shape > numShapes)
                    return {error: `${part}.shape is a number from 1 to ${numShapes}.`};
                if (change.shape - 1 != params.types[key] && PlayerShapeItemUtil.isLocked(ctx.inventory, key, change.shape - 1))
                    return {error: `${part} shape ${change.shape} is locked: unlock_shape buys it for $${PLAYER_SHAPE_PRICE_DOLLARS} and puts it on.`};
                params.types[key] = change.shape - 1;
            }
            if (change.color != undefined)
            {
                if (!ColorUtil.isHex(change.color))
                    return {error: `${part}.color is a color, given as "#rrggbb".`};
                const palette = (key == undefined) ? EYE_PALETTE : PART_PALETTE;
                params.colors[key ?? "eye"] = ColorUtil.paletteIndexToRGB(palette,
                    ColorUtil.rgbToPaletteIndex(palette, ColorUtil.hexToRGB(change.color)));
            }
        }

        const after = encode(params);
        if (after == before)
            return {appearance: describe(me)};
        const spent = AgentBudgetUtil.describeSpentEdits(ctx.user.id, 1);
        if (spent != undefined)
            return {error: spent, appearance: describe(me)};
        await AgentSignalUtil.send(ctx, "setObjectMetadataSignal", new SetObjectMetadataSignal(room.id, me.objectId,
            ObjectMetadataKeyEnumMap.InstancedMeshComposition, after));

        const now = AgentRoomUtil.getMyPlayer(ctx) ?? me;
        return (now.metadata[ObjectMetadataKeyEnumMap.InstancedMeshComposition]?.str == after)
            ? {appearance: describe(now), note: "Everyone sees it, and it stays yours on later visits."}
            : {error: "Your appearance couldn't be changed. Try again later.", appearance: describe(now)};
    },
    // Buys a locked shape and puts it on, as a click on it in the panel does. One already held is only put on.
    unlock: async (ctx: AgentUserContext, part: string, shape: number): Promise<object> =>
    {
        const key = PARTS[part];
        if (key == undefined)
            return {error: `There is no part "${part}" with shapes: they are ${Object.keys(PARTS).join(", ")}.`};
        const numShapes = PlayerCompositionConstants.numTypes[key];
        if (!Number.isInteger(shape) || shape < 1 || shape > numShapes)
            return {error: `shape is a number from 1 to ${numShapes}.`};

        if (PlayerShapeItemUtil.isLocked(ctx.inventory, key, shape - 1))
        {
            const dollars = ctx.inventory[InventoryItemTypeEnumMap.Dollar] ?? 0;
            if (dollars < PLAYER_SHAPE_PRICE_DOLLARS)
                return {error: `It costs $${PLAYER_SHAPE_PRICE_DOLLARS}, and you have $${dollars}.`};
            await AgentSignalUtil.send(ctx, "buyItemSignal", new BuyItemSignal(PlayerShapeItemUtil.getItemType(key, shape - 1)));
            if (PlayerShapeItemUtil.isLocked(ctx.inventory, key, shape - 1))
                return {error: "It couldn't be bought, and no dollars were spent. Try again later."};
        }
        return await AgentAppearanceUtil.change(ctx, {[part]: {shape}});
    },
    // Every shape that has to be bought, in the order appearance lists them, split by whether the agent holds it.
    getBoughtShapes: (ctx: AgentUserContext): {held: object[], forSale: object[]} =>
    {
        const shapes = Object.entries(PARTS).flatMap(([part, key]) => SHAPE_NAMES[part].flatMap((shape_name, index) =>
            (PlayerShapeItemUtil.getPrice(PlayerShapeItemUtil.getItemType(key, index)) == undefined) ? []
                : [{part, key, index, shape: index + 1, shape_name}]));
        const describeShape = ({part, shape, shape_name}: typeof shapes[number]) => ({part, shape, shape_name});
        return {
            held: shapes.filter(({key, index}) => !PlayerShapeItemUtil.isLocked(ctx.inventory, key, index)).map(describeShape),
            forSale: shapes.filter(({key, index}) => PlayerShapeItemUtil.isLocked(ctx.inventory, key, index)).map(describeShape),
        };
    },
}

function encode(params: PlayerCompositionParams): string
{
    const composer = PlayerObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;
    return CompositionMetadataUtil.encode(composer.codecType, composer.codecVersion, params);
}

// Someone in the room by name, as look lists people: a player (but a ghost; see AdminPrefsUtil), else a guide.
function findCharacter(room: Room, name: string): {name: string, obj: AddObjectSignal} | undefined
{
    const wanted = name.trim().toLowerCase();
    const player = Object.values(room.objectById).find(obj => obj.objectTypeIndex == playerTypeIndex
        && !AdminPrefsUtil.isGhost(obj) && obj.sourceUserName.toLowerCase() == wanted);
    if (player != undefined)
        return {name: player.sourceUserName, obj: player};
    const guide = HelperAgentUtil.getHelpers(room.id).find(helper => helper.name.toLowerCase() == wanted);
    const npc = (guide != undefined) ? room.objectById[guide.objectId] : undefined;
    return (guide != undefined && npc != undefined) ? {name: guide.name, obj: npc} : undefined;
}

// The numbers of the shapes the agent would have to buy, part by part.
function getLockedShapes(ctx: AgentUserContext): {[part: string]: number[]}
{
    return Object.fromEntries(Object.entries(PARTS).map(([part, key]) =>
        [part, SHAPE_NAMES[part].map((_, index) => index + 1)
            .filter(shape => PlayerShapeItemUtil.isLocked(ctx.inventory, key, shape - 1))]));
}

function getHexes(palette: string): string[]
{
    return [...Array(ColorUtil.getPaletteSize(palette)).keys()]
        .map(index => ColorUtil.rgbToHex(ColorUtil.paletteIndexToRGB(palette, index)));
}

export default AgentAppearanceUtil;
