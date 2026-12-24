// A body as it walks the voxel grid (see VoxelPathUtil): how many layers tall it stands, how many it climbs in one step
// (see ColliderConfig.maxClimbableHeight), and how many it goes down in one.
type VoxelWalker = {
    bodyLayers: number,
    climbLayers: number,
    dropLayers: number,
};

export default VoxelWalker;
