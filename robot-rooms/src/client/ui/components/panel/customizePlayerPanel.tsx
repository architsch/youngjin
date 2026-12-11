import { useEffect, useMemo, useState } from "react";
import Text from "../basic/text";
import GameObject from "../../../object/types/gameObject/gameObject";
import InstancedMeshComposer from "../../../object/components/instancedMeshComposer";
import ColorUtil from "../../../../shared/math/util/colorUtil";
import PlayerCompositionParams from "../../../../shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import PlayerCompositionConstants from "../../../../shared/graphics/mesh/composition/types/compositionConstants/playerCompositionConstants";
import { InstancedMeshCompositionCodecTypeEnumMap } from "../../../../shared/graphics/mesh/composition/types/instancedMeshCompositionCodecType";
import PlayerShapeUnlockUtil from "../../../inventory/util/playerShapeUnlockUtil";
import { inventoryObservable } from "../../../system/clientObservables";
import PaletteColorInput from "../input/paletteColorInput";
import PartShapeInput from "../input/partShapeInput";
import createDeferredSave from "../../util/deferredSave";
import ScrollPanel from "./scrollPanel";

// Edits the PlayerCompositionParams of a character (the user's own, or an NPC) in place (type + color per part, and
// the eyes' color) and rebuilds its parts.

// builderName + selected type names the composition builder (also used for the preview icon). The eyes have a color
// but no shape.
const columns: {title: string, colorKey: keyof PlayerCompositionParams["colors"], paletteName: string,
    part?: {key: keyof PlayerCompositionParams["types"], builderName: string}}[] = [
    {title: "Head", colorKey: "head", paletteName: "Player", part: {key: "head", builderName: "PlayerHead"}},
    {title: "Ears", colorKey: "ear", paletteName: "Player", part: {key: "ear", builderName: "PlayerEar"}},
    {title: "Hat", colorKey: "hat", paletteName: "Player", part: {key: "hat", builderName: "PlayerHat"}},
    {title: "Torso", colorKey: "torso", paletteName: "Player", part: {key: "torso", builderName: "PlayerTorso"}},
    {title: "Arms", colorKey: "arm", paletteName: "Player", part: {key: "arm", builderName: "PlayerArm"}},
    {title: "Bottom", colorKey: "bottom", paletteName: "Player", part: {key: "bottom", builderName: "PlayerBottom"}},
    {title: "Eyes", colorKey: "eye", paletteName: "PlayerEye"},
];
// An NPC's head and torso have one shape each, and its eyes' color is the face on its screen (see NpcCompositionCodec).
const npcColumns = columns.map(column => (column.colorKey == "head" || column.colorKey == "torso")
    ? {...column, part: undefined} : (column.colorKey == "eye") ? {...column, title: "Face"} : column);

export default function CustomizePlayerPanel({ gameObject, shapesLocked = false, onClose }: Props)
{
    const [editCount, setEditCount] = useState(0);
    // Shows shapes unlocking.
    const [, setInventory] = useState(inventoryObservable.peek());

    useEffect(() => {
        inventoryObservable.addListener("ui.customizePlayerPanel", setInventory);
        return () => inventoryObservable.removeListener("ui.customizePlayerPanel");
    }, []);

    // Re-read 'params' whenever 'editCount' changes.
    const params = useMemo(() => getParams(gameObject), [gameObject, editCount]);
    if (params == undefined)
        return null;

    // Writes to the live params, since the composition may have been swapped by a reload (see
    // InstancedMeshComposition).
    const applyEdit = (mutateParams: (liveParams: PlayerCompositionParams) => void) => {
        const liveParams = getParams(gameObject);
        if (liveParams == undefined)
            return;
        trySave(gameObject);
        mutateParams(liveParams);
        getComposer(gameObject)?.rebuildParts();
        setEditCount(prev => prev + 1);
    };

    const shownColumns = (getComposer(gameObject)?.getCodecType() == InstancedMeshCompositionCodecTypeEnumMap.Npc)
        ? npcColumns : columns;
    // Closable only where its owner says so (see ScrollPanel): the user's own character's goes away with the
    // selection or edit mode.
    return <ScrollPanel id="customizePlayerOptions" onClose={onClose}>
        {shownColumns.map((column, columnIndex) =>
            <div key={"part-slot-" + column.colorKey} className="flex flex-row items-stretch gap-3 shrink-0">
                <div className="flex flex-col items-center gap-2 shrink-0">
                    <div className="flex flex-row items-center gap-1 shrink-0">
                        <Text content={column.title} size="sm"/>
                        <PaletteColorInput
                            paletteName={column.paletteName}
                            currValue={ColorUtil.rgbToPaletteIndex(column.paletteName, params.colors[column.colorKey])}
                            setColorIndex={(index: number) => applyEdit(
                                (p) => p.colors[column.colorKey] = ColorUtil.paletteIndexToRGB(column.paletteName, index))}
                        />
                    </div>
                    {column.part && <PartShapeInput
                        id={`partShape_${column.part.key}`}
                        builderName={column.part.builderName}
                        numShapes={PlayerCompositionConstants.numTypes[column.part.key]}
                        params={params}
                        currValue={params.types[column.part.key]}
                        setValue={(value: number) => applyEdit((p) => p.types[column.part!.key] = value)}
                        isLocked={(shape: number) => shapesLocked && PlayerShapeUnlockUtil.isLocked(column.part!.key, shape)}
                        unlock={(shape: number, elementId: string, onUnlocked: () => void) =>
                            PlayerShapeUnlockUtil.unlock(column.part!.key, shape, elementId, onUnlocked)}
                    />}
                </div>
                {columnIndex < shownColumns.length - 1 &&
                    <div className="w-px self-stretch bg-gray-500"/>}
            </div>
        )}
    </ScrollPanel>;
}

// Batches rapid edits into one save; an edit of another character first saves the one pending.
const trySave = createDeferredSave(
    (gameObject: GameObject) => {
        // (The character may have left the room meanwhile.)
        if (gameObject.spawnFinished && gameObject.obj.parent != null)
            getComposer(gameObject)?.saveParts();
    },
    (gameObject: GameObject) => gameObject);

function getComposer(gameObject: GameObject): InstancedMeshComposer | undefined
{
    return gameObject.components.instancedMeshComposer as InstancedMeshComposer | undefined;
}

// The live params object, so edits apply directly.
function getParams(gameObject: GameObject): PlayerCompositionParams | undefined
{
    return getComposer(gameObject)?.getParams() as PlayerCompositionParams | undefined;
}

interface Props
{
    gameObject: GameObject;
    // Whether shapes past the free ones have to be bought, as for the user's own character. An NPC's look is an admin's.
    shapesLocked?: boolean;
    // Absent means it has no close button (see ScrollPanel).
    onClose?: () => void;
}
