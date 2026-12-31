import { objectSelectionObservable, roofShownObservable, roomShapeChangedObservable, texturePackURLObservable,
    voxelBlockEditObservable, voxelQuadSelectionObservable } from "../system/clientObservables";
import MoveVoxelBlockSignal from "../../shared/voxel/types/update/moveVoxelBlockSignal";
import Room from "../../shared/room/types/room";
import VoxelGrid from "../../shared/voxel/types/voxelGrid";
import ClientObjectManager from "../object/clientObjectManager";
import App from "../app";
import VoxelUpdateUtil from "../../shared/voxel/util/voxelUpdateUtil";
import VoxelQueryUtil from "../../shared/voxel/util/voxelQueryUtil";
import AddVoxelBlockSignal from "../../shared/voxel/types/update/addVoxelBlockSignal";
import RemoveVoxelBlockSignal from "../../shared/voxel/types/update/removeVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../shared/voxel/types/update/setVoxelQuadTextureSignal";
import { COLLISION_LAYER_NULL } from "../../shared/system/sharedConstants";
import ObjectTypeConfigMap from "../../shared/object/maps/objectTypeConfigMap";
import VolumeObjectTypeConfig from "../../shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import { restrictedZonesChangedObservable, voxelQuadChangeObservable } from "../../shared/system/sharedObservables";
import VoxelQuadChange from "../../shared/voxel/types/voxelQuadChange";
import VoxelGameObject from "../object/types/gameObject/voxelGameObject";
import VoxelQuadSelection from "../graphics/types/gizmo/voxelQuadSelection";
import InstancedMeshGraphics from "../object/components/instancedMeshGraphics";
import TextureFactory from "../graphics/factories/textureFactory";
import ImageMapUtil from "../../shared/graphics/image/util/imageMapUtil";
import ClientVoxelQueryUtil from "./util/clientVoxelQueryUtil";
import GraphicsManager from "../graphics/graphicsManager";
import OpenAirUtil from "../graphics/util/openAirUtil";

const ClientVoxelManager =
{
    // Called before ClientObjectManager.load, which doesn't wait for it: what the room's objects need of it is there at
    // once, and only its texture pack's image, the one thing here to download, comes later.
    load: async (): Promise<void> =>
    {
        const room = App.getCurrentRoom()!;
        voxelQuadChangeObservable.addListener("clientVoxelManager", onVoxelQuadChange);

        // The block map outlives rooms; this also drops the previous room's lamps.
        GraphicsManager.getLightBlockMap().resetForRoom(room.voxelGrid.voxels);
        OpenAirUtil.setVoxels(room.voxelGrid.voxels);

        await ClientVoxelManager.applyVoxelTexturePack(room.texturePackPath);
    },
    // Done once the pack's image has come.
    applyVoxelTexturePack: async (texturePackPath: string): Promise<void> =>
    {
        const texturePackURL = ImageMapUtil.getImageMap("VoxelTexturePackImageMap")
            .getImageURLByPath(App.getEnv().assets_url, texturePackPath);
        if (texturePackURLObservable.peek() !== texturePackURL)
        {
            // Before any voxel is drawn, just publish the URL (VoxelGameObject.preload reads it);
            // afterwards swap the texture in place.
            if (VoxelGameObject.materialParams != undefined)
                await InstancedMeshGraphics.swapTexturePackTexture(
                    ClientVoxelQueryUtil.getVoxelInstancedMeshId(), texturePackURL);
            texturePackURLObservable.set(texturePackURL);
        }
        await TextureFactory.loadStaticImageTexture(texturePackURL);
    },
    unload: () =>
    {
        voxelQuadChangeObservable.removeListener("clientVoxelManager");
        GraphicsManager.getLightBlockMap().resetForRoom(undefined);
    },
    // Makes the room's blocks those of the grid given, where they differ (see RoomResumeUtil): copied into its own grid,
    // which everything that holds the room reads on. Whether any differed.
    takeGrid: (room: Room, grid: VoxelGrid): boolean =>
    {
        const voxels = room.voxelGrid.voxels;
        const quads = room.voxelGrid.quadsMem.quads;
        if (grid.voxels.length != voxels.length || grid.quadsMem.quads.length != quads.length)
            throw new Error(`The grid sent is not of the room's size (voxels: ${grid.voxels.length} vs ${voxels.length}).`);
        if (quads.every((quad, i) => quad == grid.quadsMem.quads[i])
            && voxels.every((voxel, i) => voxel.blockLayerMask == grid.voxels[i].blockLayerMask))
        {
            return false;
        }
        quads.set(grid.quadsMem.quads);
        for (let i = 0; i < voxels.length; ++i)
            voxels[i].blockLayerMask = grid.voxels[i].blockLayerMask;
        ClientObjectManager.redrawVoxels(room);
        onRoomShapeChanged(room);
        refreshSelections();
        return true;
    },
    // --- Edits to the current room's voxel grid ---
    // validate: true for the user's own edits; false for server-relayed or scripted ones.

    addVoxelBlock: (room: Room, quadIndex: number, quadTextureIndicesWithinLayer?: number[],
        validate: boolean = true): boolean =>
    {
        const success = VoxelUpdateUtil.addVoxelBlock(App.getUser(), room.voxelGrid.voxels,
            quadIndex, quadTextureIndicesWithinLayer, validate ? room : undefined);
        if (success)
        {
            onRoomShapeChanged(room);
            voxelBlockEditObservable.set({kind: "add", quadIndex, own: validate});
        }
        return success;
    },
    addVoxelBlocksByChunk: (room: Room, rowStart: number, colStart: number,
        numRows: number, numCols: number, collisionLayerMin: number, collisionLayerMax: number,
        quadTextureIndicesWithinLayer?: number[], validate: boolean = true): boolean =>
    {
        for (let row = rowStart; row < rowStart + numRows; ++row)
        {
            for (let col = colStart; col < colStart + numCols; ++col)
            {
                for (let collisionLayer = collisionLayerMin; collisionLayer <= collisionLayerMax; ++collisionLayer)
                {
                    const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(row, col, "x", "+", collisionLayer);
                    VoxelUpdateUtil.addVoxelBlock(App.getUser(), room.voxelGrid.voxels,
                        quadIndex, quadTextureIndicesWithinLayer, validate ? room : undefined);
                }
            }
        }
        onRoomShapeChanged(room);
        return true;
    },
    removeVoxelBlock: (room: Room, quadIndex: number,
        validate: boolean = true): boolean =>
    {
        const hadBlock = holdsBlock(room, quadIndex);
        const success = VoxelUpdateUtil.removeVoxelBlock(App.getUser(), room.voxelGrid.voxels,
            quadIndex, validate ? room : undefined);
        // A relayed removal may find nothing to remove (see ServerVoxelManager), which is no event.
        if (success && hadBlock)
        {
            onRoomShapeChanged(room);
            voxelBlockEditObservable.set({kind: "remove", quadIndex, own: validate});
        }
        return success;
    },
    removeVoxelBlocksByChunk: (room: Room, rowStart: number, colStart: number,
        numRows: number, numCols: number, collisionLayerMin: number, collisionLayerMax: number,
        validate: boolean = true): boolean =>
    {
        for (let row = rowStart; row < rowStart + numRows; ++row)
        {
            for (let col = colStart; col < colStart + numCols; ++col)
            {
                for (let collisionLayer = collisionLayerMin; collisionLayer <= collisionLayerMax; ++collisionLayer)
                {
                    const quadIndex = VoxelQueryUtil.getVoxelQuadIndex(row, col, "x", "+", collisionLayer);
                    VoxelUpdateUtil.removeVoxelBlock(App.getUser(), room.voxelGrid.voxels,
                        quadIndex, validate ? room : undefined);
                }
            }
        }
        onRoomShapeChanged(room);
        return true;
    },
    moveVoxelBlock: (room: Room, quadIndex: number,
        rowOffset: number, colOffset: number, collisionLayerOffset: number,
        validate: boolean = true): boolean =>
    {
        const success = VoxelUpdateUtil.moveVoxelBlock(App.getUser(), room.voxelGrid.voxels,
            quadIndex, rowOffset, colOffset, collisionLayerOffset, validate ? room : undefined);
        if (success)
        {
            onRoomShapeChanged(room);
            voxelBlockEditObservable.set({kind: "move", quadIndex, own: validate});
        }
        return success;
    },
    setVoxelQuadTexture: (room: Room, quadIndex: number, textureIndex: number,
        validate: boolean = true): boolean =>
    {
        const success = VoxelUpdateUtil.setVoxelQuadTexture(App.getUser(), room.voxelGrid.voxels,
            quadIndex, textureIndex, validate ? room : undefined);
        if (success)
            voxelBlockEditObservable.set({kind: "retexture", quadIndex, own: validate});
        return success;
    },
    // --- Signal reception handlers (for signals from other clients via server) ---

    onAddVoxelBlockSignalReceived: async (signal: AddVoxelBlockSignal) => {
        if (!await App.whenInRoom(signal.roomID))
            return;
        ClientVoxelManager.addVoxelBlock(App.getCurrentRoom()!, signal.quadIndex,
            signal.quadTextureIndicesWithinLayer, false);
        refreshSelections();
    },
    onMoveVoxelBlockSignalReceived: async (signal: MoveVoxelBlockSignal) => {
        if (!await App.whenInRoom(signal.roomID))
            return;
        ClientVoxelManager.moveVoxelBlock(App.getCurrentRoom()!, signal.quadIndex,
            signal.rowOffset, signal.colOffset, signal.collisionLayerOffset, false);
        refreshSelections();
    },
    onRemoveVoxelBlockSignalReceived: async (signal: RemoveVoxelBlockSignal) => {
        if (!await App.whenInRoom(signal.roomID))
            return;
        ClientVoxelManager.removeVoxelBlock(App.getCurrentRoom()!,
            signal.quadIndex, false);
        refreshSelections();
    },
    onSetVoxelQuadTextureSignalReceived: async (signal: SetVoxelQuadTextureSignal) => {
        if (!await App.whenInRoom(signal.roomID))
            return;
        ClientVoxelManager.setVoxelQuadTexture(App.getCurrentRoom()!,
            signal.quadIndex, signal.textureIndex, false);
        refreshSelections();
    },
}

// A restricted zone's change can change what the selection allows. A selected volume is left as it is: it is
// what is changing, by its own tools, which no zone holds against.
function onRestrictedZonesChanged(roomID: string)
{
    if (App.getCurrentRoom()?.id != roomID)
        return;
    const selected = objectSelectionObservable.peek()?.gameObject.params;
    if (selected && ObjectTypeConfigMap.getConfigByIndex(selected.objectTypeIndex) == VolumeObjectTypeConfig)
        return;
    refreshSelections();
}

// Re-announces both selection kinds after any external edit, since edits can change what a selection
// is, where it is, or whether it's still editable (e.g. a zone drawn over a picture's wall).
function refreshSelections()
{
    const existingSelection = voxelQuadSelectionObservable.peek();
    if (existingSelection != null)
    {
        const quadIndex = existingSelection.quadIndex;

        // If the quadIndex doesn't even make sense, just unselect.
        if (!VoxelQueryUtil.isValidVoxelQuadIndex(quadIndex))
        {
            VoxelQuadSelection.unselect();
            return;
        }

        // If the quad is hidden, select a nearby visible quad.
        const room = App.getCurrentRoom();
        if (!room || !ClientVoxelQueryUtil.isVoxelQuadDrawn(room.voxelGrid.voxels, quadIndex))
        {
            VoxelQuadSelection.unselect();
            VoxelQuadSelection.trySelectBestQuad(existingSelection.voxel, quadIndex);
            return;
        }

        // Force-refresh the current selection (in order to update the UI, in case of a minor modification such as a texture change).
        voxelQuadSelectionObservable.notify();
    }

    if (objectSelectionObservable.peek() != null)
        objectSelectionObservable.notify();
}

// Whether the cell layer a quad belongs to holds a block; never for a quad that is not of a block.
function holdsBlock(room: Room, quadIndex: number): boolean
{
    if (!VoxelQueryUtil.isValidVoxelQuadIndex(quadIndex))
        return false;
    const collisionLayer = VoxelQueryUtil.getVoxelQuadCollisionLayerFromQuadIndex(quadIndex);
    if (collisionLayer == COLLISION_LAYER_NULL)
        return false;
    return VoxelQueryUtil.isVoxelBlockPresentAt(room.voxelGrid.voxels, VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex),
        VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex), collisionLayer);
}

// Solid block changes invalidate lighting. Recomputation happens once on the next frame.
function onRoomShapeChanged(room: Room)
{
    GraphicsManager.getLightBlockMap().requestRecomputation();
    OpenAirUtil.requestUpdate();
    roomShapeChangedObservable.set(room.id);
}

async function onVoxelQuadChange(change: VoxelQuadChange): Promise<void>
{
    const room = App.getCurrentRoom();
    if (!room)
    {
        console.error("Tried to change a voxelQuad, but the room is not found.");
        return;
    }
    const quadIndex = change.quadIndex;
    const row = VoxelQueryUtil.getVoxelRowFromQuadIndex(quadIndex);
    const col = VoxelQueryUtil.getVoxelColFromQuadIndex(quadIndex);
    const voxelGameObject = getVoxelGameObject(room, row, col);

    if (voxelGameObject)
        await voxelGameObject.applyVoxelQuadChange(change);
    else
        console.error(`VoxelGameObject is missing (change = ${String(change)})`);
}

function getVoxelGameObject(room: Room, row: number, col: number): VoxelGameObject | null
{
    const voxel = VoxelQueryUtil.getVoxel(room.voxelGrid.voxels, row, col);
    if (!voxel)
    {
        console.error(`Voxel not found (row: ${row}, col: ${col})`);
        return null;
    }

    const obj = ClientObjectManager.getObjectById(voxel.gameObjectId);
    if (!obj)
    {
        console.error(`Voxel gameObject not found (row: ${row}, col: ${col})`);
        return null;
    }

    const voxelGameObject = obj as VoxelGameObject;
    if (!voxelGameObject)
    {
        console.error(`VoxelGameObject not found (row: ${row}, col: ${col})`);
        return null;
    }
    return voxelGameObject;
}

restrictedZonesChangedObservable.addListener("clientVoxelManager", onRestrictedZonesChanged);
roofShownObservable.addListener("clientVoxelManager", () => ClientObjectManager.redrawRoof());

export default ClientVoxelManager;
