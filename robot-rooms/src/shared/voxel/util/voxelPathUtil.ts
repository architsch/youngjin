import Vec3 from "../../math/types/vec3";
import Vector3DUtil from "../../math/util/vector3DUtil";
import Voxel from "../types/voxel";
import VoxelReach from "../types/voxelReach";
import VoxelVertex from "../types/voxelVertex";
import VoxelWalker from "../types/voxelWalker";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, COLLISION_LAYER_MIN, MAX_NPC_DROP_LAYERS, NUM_COLLISION_LAYERS,
    NUM_VOXEL_COLS, NUM_VOXEL_ROWS, VOXEL_CELL_SIZE } from "../../system/sharedConstants";
import { PLAYER_HEIGHT, PLAYER_RADIUS_XZ } from "../../object/types/objectTypeConfig/playerObjectTypeConfig";

// Walking paths for a body over the voxel grid, by A* to one place, or by Dijkstra to everywhere near at once (see
// findReach): a player's, unless told of another walker (NPC_WALKER, or a pet's, PET_WALKER). A path runs between
// grid vertices: a body narrower than two voxels, standing on one, covers exactly the four voxels around it, so it
// passes wherever a person could, through a corridor two voxels wide. Only blocks count, and what else a caller's
// `isOpen` keeps a body off (objects as solid as blocks, see ObjectObstacleUtil); other objects on the way are left to
// the physics.

if (PLAYER_RADIUS_XZ >= VOXEL_CELL_SIZE)
    throw new Error("VoxelPathUtil assumes a player narrower than two voxels");

export const BODY_LAYERS = Math.ceil(PLAYER_HEIGHT / COLLISION_LAYER_HEIGHT);
// One layer is the most a walking player climbs (see ColliderConfig.maxClimbableHeight); a fall can be deeper.
export const PLAYER_WALKER: VoxelWalker = {bodyLayers: BODY_LAYERS, climbLayers: 1, dropLayers: 8};
// An NPC, built as a player is, but going down no farther than one may.
export const NPC_WALKER: VoxelWalker = {...PLAYER_WALKER, dropLayers: MAX_NPC_DROP_LAYERS};
// Bounds a search in a room with no way through, which would otherwise visit every vertex.
const MAX_EXPANSIONS = 40_000;
const NUM_VERTEX_ROWS = NUM_VOXEL_ROWS + 1;
const NUM_VERTEX_COLS = NUM_VOXEL_COLS + 1;
// Enough shells to reach every vertex of the room from any other (see findNearestStandable).
const MAX_SEARCH_RADIUS = Math.max(NUM_VOXEL_ROWS, NUM_VOXEL_COLS, NUM_COLLISION_LAYERS);
// How far a world point may be off a vertex and still be on it.
const ON_VERTEX = 1e-6;
// How finely a straight walk is looked along (see canWalkStraight): a vertex whose square the line crosses for less than
// this may go unseen.
const STRAIGHT_WALK_STEP = VOXEL_CELL_SIZE / 8;

// Every layer, and the open air over them too: what stands all round the grid.
const ALL_LAYERS = ~0;
const DIRECTIONS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const ANYWHERE = (): boolean => true;

const VoxelPathUtil =
{
    // Whether a body can stand on the vertex: the four voxels around it clear for its whole height, and a block
    // (or the room's floor) under at least one of them.
    isStandable: (voxels: Voxel[], vertex: VoxelVertex, walker: VoxelWalker = PLAYER_WALKER): boolean =>
    {
        return isClear(voxels, vertex.row, vertex.col, vertex.layer, vertex.layer + walker.bodyLayers - 1)
            && isSupported(voxels, vertex.row, vertex.col, vertex.layer);
    },
    // Where a body stands on the vertex, its feet on the layer's bottom.
    toWorld: (vertex: VoxelVertex): Vec3 =>
    {
        return {x: vertex.col * VOXEL_CELL_SIZE, y: vertex.layer * COLLISION_LAYER_HEIGHT, z: vertex.row * VOXEL_CELL_SIZE};
    },
    // The vertex a body's feet are exactly on there, if they are on one (see toWorld).
    toVertex: (feet: Vec3): VoxelVertex | undefined =>
    {
        const col = feet.x / VOXEL_CELL_SIZE;
        const row = feet.z / VOXEL_CELL_SIZE;
        const layer = feet.y / COLLISION_LAYER_HEIGHT;
        const onLine = (n: number) => Math.abs(n - Math.round(n)) < ON_VERTEX;
        return (onLine(col) && onLine(row) && onLine(layer))
            ? {row: Math.round(row), col: Math.round(col), layer: Math.round(layer)} : undefined;
    },
    // A standing player's feet, from its position, which is at its middle (see SpawnHotspotUtil).
    feetOf: (playerPos: Vec3): Vec3 =>
    {
        return {x: playerPos.x, y: playerPos.y - 0.5 * PLAYER_HEIGHT, z: playerPos.z};
    },
    // The standable, open vertex nearest a body's feet, searched out to maxRadius vertices and layers; undefined if none.
    findStandingVertexNear: (voxels: Voxel[], feet: Vec3, maxRadius: number = 3,
        isOpen: (vertex: VoxelVertex) => boolean = ANYWHERE, walker: VoxelWalker = PLAYER_WALKER): VoxelVertex | undefined =>
    {
        const row = Math.round(feet.z / VOXEL_CELL_SIZE);
        const col = Math.round(feet.x / VOXEL_CELL_SIZE);
        const layer = Math.round(feet.y / COLLISION_LAYER_HEIGHT);
        let best: VoxelVertex | undefined = undefined;
        let bestDistance = Infinity;
        for (let dl = -maxRadius; dl <= maxRadius; ++dl)
        {
            for (let dr = -maxRadius; dr <= maxRadius; ++dr)
            {
                for (let dc = -maxRadius; dc <= maxRadius; ++dc)
                {
                    const vertex = {row: row + dr, col: col + dc, layer: layer + dl};
                    const distance = dr * dr + dc * dc + dl * dl;
                    if (distance < bestDistance && VoxelPathUtil.isStandable(voxels, vertex, walker) && isOpen(vertex))
                    {
                        best = vertex;
                        bestDistance = distance;
                    }
                }
            }
        }
        return best;
    },
    // The standable, open vertex nearest a point, however far: searched shell by shell outward from the vertex nearest
    // the point, until no shell left could hold a nearer one. None over highestLayer, which leaves out the roof unless
    // told otherwise, since nobody is put down there. Undefined in a room with none at all.
    findNearestStandable: (voxels: Voxel[], point: Vec3, isOpen: (vertex: VoxelVertex) => boolean = ANYWHERE,
        walker: VoxelWalker = PLAYER_WALKER, highestLayer: number = COLLISION_LAYER_MAX): VoxelVertex | undefined =>
    {
        const from: VoxelVertex = {row: Math.round(point.z / VOXEL_CELL_SIZE), col: Math.round(point.x / VOXEL_CELL_SIZE),
            layer: Math.round(point.y / COLLISION_LAYER_HEIGHT)};
        const step = Math.min(VOXEL_CELL_SIZE, COLLISION_LAYER_HEIGHT);
        let best: VoxelVertex | undefined = undefined;
        let bestDistanceSqr = Infinity;
        const consider = (row: number, col: number, layer: number) => {
            const vertex = {row, col, layer};
            const distanceSqr = Vector3DUtil.distSqr(VoxelPathUtil.toWorld(vertex), point);
            if (distanceSqr < bestDistanceSqr && VoxelPathUtil.isStandable(voxels, vertex, walker) && isOpen(vertex))
            {
                best = vertex;
                bestDistanceSqr = distanceSqr;
            }
        };

        for (let radius = 0; radius <= MAX_SEARCH_RADIUS; ++radius)
        {
            // The point lies within half a step of the shells' middle along each axis.
            const nearest = (radius - 0.5) * step;
            if (nearest > 0 && nearest * nearest > bestDistanceSqr)
                break;
            // Vertices on the room's outer edge have a voxel outside it under them, and never stand clear.
            const firstCol = Math.max(1, from.col - radius);
            const lastCol = Math.min(NUM_VOXEL_COLS - 1, from.col + radius);
            for (let layer = Math.max(0, from.layer - radius); layer <= Math.min(highestLayer, from.layer + radius); ++layer)
            {
                const onCap = Math.abs(layer - from.layer) == radius;
                for (let row = Math.max(1, from.row - radius); row <= Math.min(NUM_VOXEL_ROWS - 1, from.row + radius); ++row)
                {
                    if (onCap || Math.abs(row - from.row) == radius)
                    {
                        for (let col = firstCol; col <= lastCol; ++col)
                            consider(row, col, layer);
                    }
                    else
                    {
                        if (from.col - radius >= firstCol)
                            consider(row, from.col - radius, layer);
                        if (from.col + radius <= lastCol)
                            consider(row, from.col + radius, layer);
                    }
                }
            }
        }
        return best;
    },
    // Whether a body walks straight from one point to another across a layer's floor, neither climbing nor dropping:
    // the vertex nearest each point of the line is standable and open on that layer.
    canWalkStraight: (voxels: Voxel[], from: Vec3, to: Vec3, layer: number,
        isOpen: (vertex: VoxelVertex) => boolean = ANYWHERE, walker: VoxelWalker = PLAYER_WALKER): boolean =>
    {
        const numSteps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / STRAIGHT_WALK_STEP);
        let last: VoxelVertex | undefined = undefined;
        for (let i = 0; i <= numSteps; ++i)
        {
            const share = (numSteps == 0) ? 0 : i / numSteps;
            const vertex = {row: Math.round((from.z + (to.z - from.z) * share) / VOXEL_CELL_SIZE),
                col: Math.round((from.x + (to.x - from.x) * share) / VOXEL_CELL_SIZE), layer};
            if (vertex.row == last?.row && vertex.col == last.col)
                continue;
            last = vertex;
            if (!VoxelPathUtil.isStandable(voxels, vertex, walker) || !isOpen(vertex))
                return false;
        }
        return true;
    },
    // The vertices from start to goal, both included, with straight runs reduced to their ends, over open vertices
    // (start aside); undefined if the goal can't be reached (or not within the search's bound).
    findPath: (voxels: Voxel[], start: VoxelVertex, goal: VoxelVertex,
        isOpen: (vertex: VoxelVertex) => boolean = ANYWHERE, walker: VoxelWalker = PLAYER_WALKER): VoxelVertex[] | undefined =>
    {
        if (!VoxelPathUtil.isStandable(voxels, start, walker) || !VoxelPathUtil.isStandable(voxels, goal, walker)
            || !isOpen(goal))
        {
            return undefined;
        }

        const startKey = toKey(start);
        const goalKey = toKey(goal);
        const costSoFar = new Map<number, number>([[startKey, 0]]);
        const cameFrom = new Map<number, number>();
        const open: {key: number, priority: number}[] = [];
        heapPush(open, {key: startKey, priority: heuristic(start, goal)});

        let expansions = 0;
        while (open.length > 0 && expansions++ < MAX_EXPANSIONS)
        {
            const currentKey = heapPop(open).key;
            if (currentKey == goalKey)
                return simplify(rebuildPath(cameFrom, goalKey));

            const current = fromKey(currentKey);
            const currentCost = costSoFar.get(currentKey)!;
            for (const [dr, dc] of DIRECTIONS)
            {
                const next = findStep(voxels, current, dr, dc, isOpen, walker);
                if (next == undefined)
                    continue;

                const nextKey = toKey(next);
                const nextCost = currentCost + getStepCost(current, next, dr, dc);
                if (nextCost < (costSoFar.get(nextKey) ?? Infinity))
                {
                    costSoFar.set(nextKey, nextCost);
                    cameFrom.set(nextKey, currentKey);
                    heapPush(open, {key: nextKey, priority: nextCost + heuristic(next, goal)});
                }
            }
        }
        return undefined;
    },
    // Every vertex a body can walk to from the one it stands on, nearest first, by Dijkstra over the steps findPath
    // takes: onto vertices `passes` lets it (start aside), out to a walk of about maxDistance world units. One search
    // finds the way to each of them (see getPathWithin), so a walker picking where to go picks only where it can get to.
    findReach: (voxels: Voxel[], start: VoxelVertex, maxDistance: number,
        passes: (vertex: VoxelVertex) => boolean = ANYWHERE,
        isOpen: (vertex: VoxelVertex) => boolean = ANYWHERE, walker: VoxelWalker = PLAYER_WALKER): VoxelReach =>
    {
        const maxCost = maxDistance / VOXEL_CELL_SIZE;
        const startKey = toKey(start);
        const costSoFar = new Map<number, number>([[startKey, 0]]);
        const cameFrom = new Map<number, number>();
        const vertices: VoxelVertex[] = [];
        const open: {key: number, priority: number}[] = [{key: startKey, priority: 0}];

        let expansions = 0;
        while (open.length > 0 && expansions++ < MAX_EXPANSIONS)
        {
            const {key: currentKey, priority: currentCost} = heapPop(open);
            // Reached more cheaply since it was queued.
            if (currentCost > costSoFar.get(currentKey)!)
                continue;

            const current = fromKey(currentKey);
            vertices.push(current);
            for (const [dr, dc] of DIRECTIONS)
            {
                const next = findStep(voxels, current, dr, dc, isOpen, walker);
                if (next == undefined || !passes(next))
                    continue;

                const nextKey = toKey(next);
                const nextCost = currentCost + getStepCost(current, next, dr, dc);
                if (nextCost <= maxCost && nextCost < (costSoFar.get(nextKey) ?? Infinity))
                {
                    costSoFar.set(nextKey, nextCost);
                    cameFrom.set(nextKey, currentKey);
                    heapPush(open, {key: nextKey, priority: nextCost});
                }
            }
        }
        return {start, vertices, cameFrom};
    },
    // The vertices from a reach's start to one it reached, both included, every step of the way; undefined for one it
    // didn't reach.
    getPathWithin: (reach: VoxelReach, vertex: VoxelVertex): VoxelVertex[] | undefined =>
    {
        const key = toKey(vertex);
        if (key != toKey(reach.start) && !reach.cameFrom.has(key))
            return undefined;
        return rebuildPath(reach.cameFrom, key);
    },
}

// A step's share of a path's cost: a diagonal its length, and a climb or a fall a little more than walking on.
function getStepCost(from: VoxelVertex, to: VoxelVertex, dr: number, dc: number): number
{
    return ((dr != 0 && dc != 0) ? Math.SQRT2 : 1) + (to.layer > from.layer ? 0.5 : 0.25 * (from.layer - to.layer));
}

// Where a step from the vertex in a direction lands: on the same layer, else as few layers up as the walker climbs,
// else the highest below, as far as the walker drops, if that is open. A diagonal step also needs both vertices beside
// it clear and open, so no corner is cut.
function findStep(voxels: Voxel[], from: VoxelVertex, dr: number, dc: number,
    isOpen: (vertex: VoxelVertex) => boolean, walker: VoxelWalker): VoxelVertex | undefined
{
    const row = from.row + dr;
    const col = from.col + dc;
    if (row < 1 || row >= NUM_VERTEX_ROWS - 1 || col < 1 || col >= NUM_VERTEX_COLS - 1)
        return undefined;

    const {bodyLayers, climbLayers, dropLayers} = walker;
    let layer: number | undefined = undefined;
    if (VoxelPathUtil.isStandable(voxels, {row, col, layer: from.layer}, walker))
        layer = from.layer;
    for (let up = 1; layer == undefined && up <= climbLayers; ++up)
    {
        // Climbing needs the head room above where the body is.
        if (VoxelPathUtil.isStandable(voxels, {row, col, layer: from.layer + up}, walker)
            && isClear(voxels, from.row, from.col, from.layer + bodyLayers, from.layer + bodyLayers + up - 1))
        {
            layer = from.layer + up;
        }
    }
    if (layer == undefined)
    {
        for (let below = from.layer - 1; below >= Math.max(0, from.layer - dropLayers); --below)
        {
            // The body passes down through everything over where it lands.
            if (!isClear(voxels, row, col, below, from.layer + bodyLayers - 1))
                break;
            if (isSupported(voxels, row, col, below))
            {
                layer = below;
                break;
            }
        }
    }
    if (layer == undefined || !isOpen({row, col, layer}))
        return undefined;

    if (dr != 0 && dc != 0)
    {
        const low = Math.min(from.layer, layer);
        const high = Math.max(from.layer, layer) + bodyLayers - 1;
        if (!isClear(voxels, from.row + dr, from.col, low, high) || !isClear(voxels, from.row, from.col + dc, low, high))
            return undefined;
        for (const beside of [{row: from.row + dr, col: from.col}, {row: from.row, col: from.col + dc}])
        {
            if (!isOpen({...beside, layer: from.layer}) || !isOpen({...beside, layer}))
                return undefined;
        }
    }
    return {row, col, layer};
}

// Whether the four voxels around the vertex hold no block from one layer to another, both included. Under the layers,
// and outside the grid, counts as solid, and over the layers is open air (see VoxelQueryUtil), all of which one bit of
// the mask stands for.
function isClear(voxels: Voxel[], row: number, col: number, fromLayer: number, toLayer: number): boolean
{
    const from = Math.min(fromLayer, COLLISION_LAYER_MAX + 1);
    const to = Math.min(toLayer, COLLISION_LAYER_MAX + 1);
    return from >= COLLISION_LAYER_MIN && (getBlocksAround(voxels, row, col) & ((1 << (to + 1)) - (1 << from))) == 0;
}

// Whether something is under any of the four voxels around the vertex: a block, or the room's floor (the layer below
// the lowest counts as solid).
function isSupported(voxels: Voxel[], row: number, col: number, layer: number): boolean
{
    const below = layer - 1;
    return below < COLLISION_LAYER_MIN
        || (below <= COLLISION_LAYER_MAX && (getBlocksAround(voxels, row, col) & (1 << below)) != 0);
}

// The layers that hold a block in any of the four voxels around the vertex, as a mask (see Voxel.blockLayerMask), which
// answers for a whole body at once: a search asks tens of thousands of times. (An unloaded room has no voxels at all.)
function getBlocksAround(voxels: Voxel[], row: number, col: number): number
{
    if (row < 1 || row >= NUM_VOXEL_ROWS || col < 1 || col >= NUM_VOXEL_COLS || voxels.length == 0)
        return ALL_LAYERS;
    const first = (row - 1) * NUM_VOXEL_COLS + col - 1;
    return voxels[first].blockLayerMask | voxels[first + 1].blockLayerMask
        | voxels[first + NUM_VOXEL_COLS].blockLayerMask | voxels[first + NUM_VOXEL_COLS + 1].blockLayerMask;
}

// The octile distance over the floor plan, which no path can beat.
function heuristic(a: VoxelVertex, b: VoxelVertex): number
{
    const dr = Math.abs(a.row - b.row);
    const dc = Math.abs(a.col - b.col);
    return Math.max(dr, dc) + (Math.SQRT2 - 1) * Math.min(dr, dc);
}

function toKey(vertex: VoxelVertex): number
{
    return (vertex.layer * NUM_VERTEX_ROWS + vertex.row) * NUM_VERTEX_COLS + vertex.col;
}

function fromKey(key: number): VoxelVertex
{
    return {
        col: key % NUM_VERTEX_COLS,
        row: Math.floor(key / NUM_VERTEX_COLS) % NUM_VERTEX_ROWS,
        layer: Math.floor(key / (NUM_VERTEX_COLS * NUM_VERTEX_ROWS)),
    };
}

function rebuildPath(cameFrom: Map<number, number>, goalKey: number): VoxelVertex[]
{
    const keys = [goalKey];
    while (cameFrom.has(keys[keys.length - 1]))
        keys.push(cameFrom.get(keys[keys.length - 1])!);
    return keys.reverse().map(fromKey);
}

// Keeps the ends of each straight run on one layer, which is all a walker steering between them needs.
function simplify(path: VoxelVertex[]): VoxelVertex[]
{
    if (path.length <= 2)
        return path;
    const kept = [path[0]];
    for (let i = 1; i < path.length - 1; ++i)
    {
        const prev = path[i - 1], here = path[i], next = path[i + 1];
        const straight = here.row - prev.row == next.row - here.row && here.col - prev.col == next.col - here.col
            && prev.layer == here.layer && here.layer == next.layer;
        if (!straight)
            kept.push(here);
    }
    kept.push(path[path.length - 1]);
    return kept;
}

// A binary min-heap on priority, as plain functions over an array.
function heapPush(heap: {key: number, priority: number}[], item: {key: number, priority: number}): void
{
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0)
    {
        const parent = (i - 1) >> 1;
        if (heap[parent].priority <= heap[i].priority)
            break;
        [heap[parent], heap[i]] = [heap[i], heap[parent]];
        i = parent;
    }
}

function heapPop(heap: {key: number, priority: number}[]): {key: number, priority: number}
{
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0)
    {
        heap[0] = last;
        let i = 0;
        while (true)
        {
            const left = 2 * i + 1, right = left + 1;
            let smallest = i;
            if (left < heap.length && heap[left].priority < heap[smallest].priority)
                smallest = left;
            if (right < heap.length && heap[right].priority < heap[smallest].priority)
                smallest = right;
            if (smallest == i)
                break;
            [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
            i = smallest;
        }
    }
    return top;
}

export default VoxelPathUtil;
