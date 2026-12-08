import * as THREE from "three";
import GameObjectComponent from "./gameObjectComponent";
import MaterialParams from "../../../shared/graphics/material/types/materialParams";
import InstancedMeshBinding from "../../graphics/types/mesh/instancedMeshBinding";
import MeshDataUtil from "../../../shared/graphics/mesh/util/meshDataUtil";
import EmissiveGlyph from "../../../shared/graphics/mesh/composition/types/emissiveGlyph";

// instancedMeshId = MeshDataUtil.getInstancedMeshId(geometryId, materialId)
const bindingMap: {[instancedMeshId: string]: InstancedMeshBinding } = {};

// Per-instance methods take the precomputed instancedMeshId, so per-frame paths build no strings.
export default class InstancedMeshGraphics extends GameObjectComponent
{
    // Swaps a texture pack binding's texture in place. No-op before the binding exists.
    static async swapTexturePackTexture(instancedMeshId: string, newTexturePath: string)
    {
        const binding = bindingMap[instancedMeshId];
        if (!binding)
            return;
        await binding.swapTexturePackTexture(newTexturePath);
    }

    // Hides/reveals one instance without disturbing its owner (see InstancedMeshBinding.setInstanceHidden).
    // Addressed by mesh, since callers find instances via raycasts. No-op before the binding exists.
    static setInstanceHidden(instancedMeshId: string, instanceId: number, hidden: boolean)
    {
        bindingMap[instancedMeshId]?.setInstanceHidden(instanceId, hidden);
    }

    // False if the binding doesn't exist yet.
    static instanceIsHidden(instancedMeshId: string, instanceId: number): boolean
    {
        return bindingMap[instancedMeshId]?.instanceIsHidden(instanceId) === true;
    }

    // See InstancedMeshBinding.instanceIsDrawnAt. Addressed by mesh, as a raycast's hit is. True if the binding
    // doesn't exist yet.
    static instanceIsDrawnAt(instancedMeshId: string, instanceId: number, uv: THREE.Vector2): boolean
    {
        return bindingMap[instancedMeshId]?.instanceIsDrawnAt(instanceId, uv) !== false;
    }

    // Addressed by mesh because room-wide sweeps set it (see RestrictedZoneOutlineUtil). No-op before
    // the binding exists.
    static setInstanceOutline(instancedMeshId: string, instanceId: number, strength: number)
    {
        bindingMap[instancedMeshId]?.updateInstanceOutline(instanceId, strength);
    }

    async loadInstancedMesh(geometryId: string, materialParams: MaterialParams,
        maxNumInstances: number, createInstanceIdPool: boolean)
    {
        await InstancedMeshGraphics.loadInstancedMesh(geometryId, materialParams, maxNumInstances, createInstanceIdPool);
    }

    // Ahead of any object that will use it, too (see DollarBillGameObject.preload).
    static async loadInstancedMesh(geometryId: string, materialParams: MaterialParams,
        maxNumInstances: number, createInstanceIdPool: boolean)
    {
        const instancedMeshId = MeshDataUtil.getInstancedMeshId(geometryId, materialParams.getMaterialId());
        if (bindingMap[instancedMeshId])
            return;
        const binding = new InstancedMeshBinding(materialParams, geometryId,
            maxNumInstances, createInstanceIdPool);
        await binding.loadInstancedMesh();
        bindingMap[instancedMeshId] = binding;
    }

    instancedMeshIsLoaded(instancedMeshId: string): boolean
    {
        return bindingMap[instancedMeshId] != undefined;
    }

    reserveInstance(instancedMeshId: string, instanceId: number)
    {
        bindingMap[instancedMeshId].reserveInstance(this.gameObject, instanceId);
    }
    unreserveInstance(instancedMeshId: string, instanceId: number)
    {
        bindingMap[instancedMeshId].unreserveInstance(this.gameObject, instanceId);
    }

    // Undefined when the pool is exhausted (see MeshFactory.rentInstanceId).
    rentInstanceFromPool(instancedMeshId: string): number | undefined
    {
        return bindingMap[instancedMeshId].rentInstanceFromPool(this.gameObject);
    }
    returnInstanceToPool(instancedMeshId: string, instanceId: number)
    {
        bindingMap[instancedMeshId].returnInstanceToPool(this.gameObject, instanceId);
    }

    updateInstanceTransform(instancedMeshId: string, instanceId: number,
        offsetX: number, offsetY: number, offsetZ: number,
        dirX: number, dirY: number, dirZ: number,
        xScale: number = 1, yScale: number = 1, zScale: number = 1)
    {
        bindingMap[instancedMeshId].updateInstanceTransform(
            this.gameObject, instanceId,
            offsetX, offsetY, offsetZ, dirX, dirY, dirZ, xScale, yScale, zScale);
    }

    // See InstancedMeshBinding.updateInstanceMatrix.
    updateInstanceMatrix(instancedMeshId: string, instanceId: number, matrix: THREE.Matrix4)
    {
        bindingMap[instancedMeshId].updateInstanceMatrix(this.gameObject, instanceId, matrix);
    }

    // See InstancedMeshBinding.updateInstanceTextureRect.
    updateInstanceTextureRect(instancedMeshId: string, instanceId: number,
        texelX: number, texelY: number, texelWidth: number, texelHeight: number)
    {
        bindingMap[instancedMeshId].updateInstanceTextureRect(
            this.gameObject, instanceId, texelX, texelY, texelWidth, texelHeight);
    }

    updateInstanceColor(instancedMeshId: string, instanceId: number,
        r: number, g: number, b: number)
    {
        bindingMap[instancedMeshId].updateInstanceColor(
            this.gameObject, instanceId, r, g, b);
    }

    updateInstanceMouldingParams(instancedMeshId: string, instanceId: number,
        r: number, g: number, b: number,
        thickness: number, convex: boolean)
    {
        bindingMap[instancedMeshId].updateInstanceMouldingParams(
            this.gameObject, instanceId, r, g, b, thickness, convex);
    }

    // See InstancedMeshBinding.updateInstanceTextureTurns.
    updateInstanceTextureTurns(instancedMeshId: string, instanceId: number, quarterTurns: number)
    {
        bindingMap[instancedMeshId].updateInstanceTextureTurns(this.gameObject, instanceId, quarterTurns);
    }

    // See InstancedMeshBinding.updateInstanceRust.
    updateInstanceRust(instancedMeshId: string, instanceId: number, rust: number)
    {
        bindingMap[instancedMeshId].updateInstanceRust(instanceId, rust);
    }

    // See InstancedMeshBinding.updateInstanceGlyph.
    updateInstanceGlyph(instancedMeshId: string, instanceId: number, glyph: EmissiveGlyph | undefined, dims: boolean,
        outlinedInGlare: boolean)
    {
        bindingMap[instancedMeshId].updateInstanceGlyph(instanceId, glyph, dims, outlinedInGlare);
    }

    // See InstancedMeshBinding.drawImageAtTexel. Addressed by mesh, since what is drawn may be shared by
    // several objects (see TextureAtlas). No-op before the binding exists.
    static async drawImageAtTexel(instancedMeshId: string, texelX: number, texelY: number,
        texelWidth: number, texelHeight: number, imageURL: string, shouldDraw?: () => boolean)
    {
        await bindingMap[instancedMeshId]?.drawImageAtTexel(texelX, texelY, texelWidth, texelHeight,
            imageURL, shouldDraw);
    }

    // See InstancedMeshBinding.drawCanvasAtTexel.
    drawCanvasAtTexel(instancedMeshId: string, texelX: number, texelY: number, canvas: HTMLCanvasElement)
    {
        bindingMap[instancedMeshId].drawCanvasAtTexel(texelX, texelY, canvas);
    }
}
