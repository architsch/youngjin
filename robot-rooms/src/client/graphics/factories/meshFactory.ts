import * as THREE from "three";
import GeometryFactory from "./geometryFactory";
import MaterialFactory from "./materialFactory";
import Pool from "../../../shared/system/types/pool";
import MaterialParams from "../../../shared/graphics/material/types/materialParams";
import InstancedTexturePackMaterialParams from "../../../shared/graphics/material/types/instancedTexturePackMaterialParams";
import { INSTANCE_COLORED_MATERIAL_IDS } from "../../../shared/system/sharedConstants";
import GraphicsManager from "../graphicsManager";
import InstancedMeshRaycastUtil from "../util/instancedMeshRaycastUtil";
import { MIRRORED_LAYER } from "../../system/clientConstants";

// Over everything but the gizmos that are drawn over the room themselves.
const OVER_ROOM_RENDER_ORDER = 9000;

const loadedMeshes: { [meshId: string]: THREE.Mesh } = {};
const loadedLineSegments: { [id: string]: THREE.LineSegments } = {};
const loadedPoints: { [id: string]: THREE.Points } = {};
const instanceIdPools: { [meshId: string]: Pool<number> } = {};
const ongoingInstancedMeshLoads: { [meshId: string]: Promise<THREE.InstancedMesh> } = {};
// So pool exhaustion is logged once per mesh, not every frame callers retry.
const exhaustedMeshIds: Set<string> = new Set();

const MeshFactory =
{
    getMeshes: () =>
    {
        return Object.values(loadedMeshes);
    },
    // For raycasts that must skip the room's voxel mesh (three.js tests every instance). Fills the
    // caller's array to avoid per-frame allocation.
    getMeshesExcept: (excludedMeshId: string, out: THREE.Mesh[]): THREE.Mesh[] =>
    {
        out.length = 0;
        for (const meshId in loadedMeshes)
        {
            if (meshId !== excludedMeshId)
                out.push(loadedMeshes[meshId]);
        }
        return out;
    },
    getMesh: (meshId: string): THREE.Mesh | undefined =>
    {
        return loadedMeshes[meshId];
    },
    loadMesh: async (meshId: string, geometryId: string, materialParams: MaterialParams): Promise<THREE.Mesh> =>
    {
        const loadedMesh = loadedMeshes[meshId];
        if (loadedMesh != undefined)
            return loadedMesh;

        const geometry = await GeometryFactory.load(geometryId);
        const material = await MaterialFactory.load(materialParams);

        const newMesh = new THREE.Mesh(geometry, material);
        newMesh.name = meshId;
        loadedMeshes[meshId] = newMesh;
        return newMesh;
    },
    loadLineSegments: async (geometryId: string, colorHex: string, depthTest: boolean = false): Promise<THREE.LineSegments> =>
    {
        const id = `${geometryId}-LineSegments-${colorHex}`;
        const loaded = loadedLineSegments[id];
        if (loaded != undefined)
            return loaded;

        const edgesGeometry = await GeometryFactory.load(geometryId, "edges");
        // Not fogged: these lines are overlays, not part of the room.
        const material = new THREE.LineBasicMaterial({ color: colorHex, depthTest, fog: false });
        const lineSegments = new THREE.LineSegments(edgesGeometry, material);
        loadedLineSegments[id] = lineSegments;
        return lineSegments;
    },
    loadInstancedMesh: async (meshId: string, geometryId: string, materialParams: MaterialParams,
        maxNumInstances: number, createInstanceIdPool: boolean): Promise<THREE.InstancedMesh> =>
    {
        const loadedMesh = loadedMeshes[meshId];
        if (loadedMesh != undefined)
        {
            return loadedMesh as THREE.InstancedMesh;
        }

        // Concurrent callers must share the first load; a second creation would replace the
        // registered mesh and pool while earlier callers keep writing into the orphaned one.
        let ongoingLoad = ongoingInstancedMeshLoads[meshId];
        if (ongoingLoad == undefined)
        {
            ongoingLoad = createInstancedMesh(meshId, geometryId, materialParams,
                maxNumInstances, createInstanceIdPool);
            ongoingInstancedMeshLoads[meshId] = ongoingLoad;
            try
            {
                return await ongoingLoad;
            }
            finally
            {
                delete ongoingInstancedMeshLoads[meshId]; // On failure, this permits a retry.
            }
        }
        return ongoingLoad;
    },
    // Leaves a loaded mesh out of every raycast, for what is never clicked and never stands in the way of a view or a
    // click (see DollarBillGameObject).
    stopRaycasting: (meshId: string): void =>
    {
        loadedMeshes[meshId].raycast = () => {};
    },
    // A quad drawn once per instance of the given interleaved attributes (see ParticleBatch). Its instances
    // may be anywhere, so it is never frustum-culled, and it is never raycast: rays would only find its base
    // quad at the room's origin.
    loadParticleBatchMesh: async (meshId: string, materialParams: MaterialParams,
        instanceAttributes: {[name: string]: THREE.InterleavedBufferAttribute}): Promise<THREE.Mesh> =>
    {
        const loadedMesh = loadedMeshes[meshId];
        if (loadedMesh != undefined)
            return loadedMesh;

        // Shares the unit quad's own attributes.
        const quad = await GeometryFactory.load("Square");
        const geometry = new THREE.InstancedBufferGeometry();
        for (const name of ["position", "normal", "uv"])
            geometry.setAttribute(name, quad.getAttribute(name));
        for (const name in instanceAttributes)
            geometry.setAttribute(name, instanceAttributes[name]);
        geometry.instanceCount = 0;

        const newMesh = new THREE.Mesh(geometry, await MaterialFactory.load(materialParams));
        newMesh.name = meshId;
        newMesh.frustumCulled = false;
        newMesh.raycast = () => {};
        newMesh.layers.enable(MIRRORED_LAYER);
        GraphicsManager.addObjectToSceneIfNotAlreadyAdded(newMesh);
        loadedMeshes[meshId] = newMesh;
        return newMesh;
    },
    // Points whose places are worked out in their shader from the three numbers each is given here (see
    // PrecipitationSystem), so they are never frustum-culled or raycast: none is where its numbers say.
    loadPoints: async (id: string, materialParams: MaterialParams, numbers: THREE.BufferAttribute)
        : Promise<THREE.Points> =>
    {
        const loaded = loadedPoints[id];
        if (loaded != undefined)
            return loaded;

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", numbers);
        const points = new THREE.Points(geometry, await MaterialFactory.load(materialParams));
        points.name = id;
        points.frustumCulled = false;
        points.raycast = () => {};
        points.layers.enable(MIRRORED_LAYER);
        GraphicsManager.addObjectToSceneIfNotAlreadyAdded(points);
        loadedPoints[id] = points;
        return points;
    },
    // The two below make a mesh for its caller alone, as for a scene other than the game's (see RoomPreviewUtil). It is
    // never registered, so nothing reuses or raycasts it, and its geometry is its own: its caller places it and disposes
    // of that.

    // An instanced mesh set up as a registered one is (see loadInstancedMesh), every instance its caller's to fill in.
    createDetachedInstancedMesh: async (geometryId: string, materialParams: MaterialParams,
        numInstances: number): Promise<THREE.InstancedMesh> =>
    {
        return await buildInstancedMesh(geometryId, materialParams, numInstances);
    },
    // Another one of such a mesh's geometry, by a material that reads nothing the instances have besides their places.
    createDetachedInstancedMeshLike: (mesh: THREE.InstancedMesh, material: THREE.Material,
        numInstances: number): THREE.InstancedMesh =>
    {
        return new THREE.InstancedMesh(mesh.geometry, material, numInstances);
    },
    // A mesh of quads, given by their four corners each: counter-clockwise from the bottom left, as seen from in
    // front. uvs: none for one drawn without a texture.
    createDetachedQuadMesh: (positions: Float32Array, normals: Float32Array, uvs: Float32Array | undefined,
        material: THREE.Material): THREE.Mesh =>
    {
        const numQuads = positions.length / 12;
        const indices = new Uint32Array(numQuads * 6);
        for (let quad = 0; quad < numQuads; ++quad)
        {
            const corner = 4 * quad;
            indices.set([corner, corner + 1, corner + 2, corner + 2, corner + 3, corner], 6 * quad);
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
        if (uvs)
            geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        return new THREE.Mesh(geometry, material);
    },
    // Undefined when the pool is exhausted; the caller leaves the part undrawn and retries later.
    rentInstanceId: (meshId: string): number | undefined =>
    {
        const pool = instanceIdPools[meshId];
        if (pool == undefined)
        {
            console.error(`Instance ID pool not found (meshId = ${meshId})`);
            return undefined;
        }
        const instanceId = pool.rentItem();
        if (instanceId == undefined)
        {
            if (!exhaustedMeshIds.has(meshId))
            {
                exhaustedMeshIds.add(meshId);
                console.warn(`MeshFactory.rentInstanceId :: Instance pool exhausted, so some parts will go undrawn (meshId = ${meshId})`);
            }
            return undefined;
        }
        const mesh = loadedMeshes[meshId] as THREE.InstancedMesh;
        if (instanceId + 1 > mesh.count)
            mesh.count = instanceId + 1;
        return instanceId;
    },
    returnInstanceId: (meshId: string, instanceId: number): void =>
    {
        const pool = instanceIdPools[meshId];
        if (pool == undefined)
            throw new Error(`Instance ID pool not found (meshId = ${meshId})`);
        pool.returnItem(instanceId);
        exhaustedMeshIds.delete(meshId);
        if (pool.allItemsAreFree())
            (loadedMeshes[meshId] as THREE.InstancedMesh).count = 0;
    },
    unloadAll: (): void =>
    {
        const meshIds: string[] = [];
        for (const id of Object.keys(loadedMeshes))
            meshIds.push(id);
        for (const id of meshIds)
            MeshFactory.unload(id);

        const lineSegmentIds: string[] = [];
        for (const id of Object.keys(loadedLineSegments))
            lineSegmentIds.push(id);
        for (const id of lineSegmentIds)
            MeshFactory.unloadLineSegments(id);

        for (const id of Object.keys(loadedPoints))
        {
            loadedPoints[id].geometry.dispose();
            loadedPoints[id].removeFromParent();
            delete loadedPoints[id];
        }
    },
    unload: (meshId: string): void =>
    {
        const mesh = loadedMeshes[meshId];
        if (mesh == undefined)
        {
            console.error(`Mesh is already unloaded (meshId = ${meshId})`);
            return;
        }
        const pool = instanceIdPools[meshId];
        if (pool)
        {
            if (!pool.allItemsAreFree())
                throw new Error(`There are instances which haven't been returned to the pool (meshId = ${meshId})`);
            delete instanceIdPools[meshId];
        }
        mesh.removeFromParent();
        delete loadedMeshes[meshId];
    },
    unloadLineSegments: (id: string): void =>
    {
        const lineSegments = loadedLineSegments[id];
        if (lineSegments == undefined)
        {
            console.error(`LineSegments is already unloaded (id = ${id})`);
            return;
        }
        (lineSegments.material as THREE.LineBasicMaterial).dispose();
        lineSegments.removeFromParent();
        delete loadedLineSegments[id];
    },
}

// Must run only once per meshId (loadInstancedMesh shares the promise among concurrent callers).
async function createInstancedMesh(meshId: string, geometryId: string, materialParams: MaterialParams,
    maxNumInstances: number, createInstanceIdPool: boolean): Promise<THREE.InstancedMesh>
{
    const newMesh = await buildInstancedMesh(geometryId, materialParams, maxNumInstances);
    newMesh.name = meshId;
    // The same hits as three.js's own finds, far sooner: line-of-sight tests cast through these every frame.
    newMesh.raycast = (raycaster, intersects) => InstancedMeshRaycastUtil.raycast(newMesh, raycaster, intersects);
    if ((materialParams as InstancedTexturePackMaterialParams).overRoom)
        newMesh.renderOrder = OVER_ROOM_RENDER_ORDER;
    else // The room's own meshes, which a mirror shows (see MirrorReflectionUtil).
        newMesh.layers.enable(MIRRORED_LAYER);
    GraphicsManager.addObjectToSceneIfNotAlreadyAdded(newMesh);
    loadedMeshes[meshId] = newMesh;

    if (createInstanceIdPool)
    {
        if (instanceIdPools[meshId] != undefined)
            throw new Error(`InstanceId pool already exists (meshId = ${meshId})`);
        instanceIdPools[meshId] = new Pool<number>(maxNumInstances,
            (index: number) => maxNumInstances - index - 1);
        // The pool rents low ids first, so count only needs to track the high-water mark, keeping
        // uploads, draws and raycasts proportional to actual usage.
        newMesh.count = 0;
    }
    return newMesh;
}

// An instanced mesh of its own copy of the geometry, with the per-instance attributes the instanced materials
// read.
async function buildInstancedMesh(geometryId: string, materialParams: MaterialParams,
    maxNumInstances: number): Promise<THREE.InstancedMesh>
{
    const geometryClone = (await GeometryFactory.load(geometryId)).clone();
    const material = await MaterialFactory.load(materialParams);

    const uvStartArray = new Float32Array(maxNumInstances * 2);
    const uvStartBufferAttrib = new THREE.InstancedBufferAttribute(uvStartArray, 2);
    geometryClone.setAttribute("uvStart", uvStartBufferAttrib);

    const uvSampleSizeArray = new Float32Array(maxNumInstances * 2);
    const uvSampleSizeBufferAttrib = new THREE.InstancedBufferAttribute(uvSampleSizeArray, 2);
    geometryClone.setAttribute("uvSampleSize", uvSampleSizeBufferAttrib);

    // Created up front because the compiled shader reads it; adding it later wouldn't take effect.
    const outlineColorHex = (materialParams as InstancedTexturePackMaterialParams).outlineColorHex;
    if (outlineColorHex)
    {
        const outlineStrengthArray = new Float32Array(maxNumInstances);
        const outlineStrengthBufferAttrib = new THREE.InstancedBufferAttribute(outlineStrengthArray, 1);
        outlineStrengthBufferAttrib.setUsage(THREE.DynamicDrawUsage);
        geometryClone.setAttribute("outlineStrength", outlineStrengthBufferAttrib);
    }
    if ((materialParams as InstancedTexturePackMaterialParams).turnable)
    {
        const quarterTurnsBufferAttrib = new THREE.InstancedBufferAttribute(new Float32Array(maxNumInstances), 1);
        quarterTurnsBufferAttrib.setUsage(THREE.DynamicDrawUsage);
        geometryClone.setAttribute("uvQuarterTurns", quarterTurnsBufferAttrib);
    }

    const newMesh = new THREE.InstancedMesh(geometryClone, material, maxNumInstances);
    // Before any instance is colored, so a precompiled program already reads the instance color.
    if ((materialParams as InstancedTexturePackMaterialParams).coverageOnly
        || INSTANCE_COLORED_MATERIAL_IDS.includes(materialParams.getMaterialId()))
    {
        newMesh.instanceColor = new THREE.InstancedBufferAttribute(
            new Float32Array(maxNumInstances * 3), 3);
    }
    newMesh.frustumCulled = false;
    // Partial uploads per changed instance (see InstancedMeshBinding).
    newMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    uvStartBufferAttrib.setUsage(THREE.DynamicDrawUsage);
    uvSampleSizeBufferAttrib.setUsage(THREE.DynamicDrawUsage);
    return newMesh;
}

export default MeshFactory;