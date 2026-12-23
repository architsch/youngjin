// A row of rooms along one side of a procedural room's plaza (see ProceduralRoomWingUtil), in voxels: "along" runs with
// the side, and "across" from the room's boundary wall to the walk the rooms open onto.
export default interface ProceduralRoomWing
{
    // Whether "along" is the rows (a side to the west or the east) or the columns.
    alongRows: boolean;
    // How far its rooms reach along it: past the walk at an end where it takes a corner of the room.
    alongMin: number;
    alongMax: number;
    // The stretch of it the walk runs by, which every one of its rooms has part of its front on.
    frontageMin: number;
    frontageMax: number;
    // Its rooms across it, and the wall their fronts are in.
    acrossMin: number;
    acrossMax: number;
    frontMin: number;
    frontMax: number;
}
