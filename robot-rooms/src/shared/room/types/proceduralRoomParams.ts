// What a procedural room is made by (see ProceduralRoomUtil, whose getDefaultParams makes a furnished room with a bit
// of everything). Spans are in walls' thicknesses (see GENERATED_WALL_THICKNESS), which the whole layout is set out in.
export default interface ProceduralRoomParams
{
    // Every draw comes from it: the same seed makes the same room.
    seed: number;
    // The texture packs the room may be finished in, of those with curated palettes (see RoomPaletteMap).
    texturePackPaths: string[];
    // How far the rooms round the plaza reach back from their fronts: drawn between the two for each side of it.
    minRoomDepth: number;
    maxRoomDepth: number;
    // How far a room spans along its side, where the side has room for more than one.
    minRoomSpan: number;
    maxRoomSpan: number;
    // How far the balconies reach out from the rooms' fronts, over a walk as deep on the plaza's floor.
    balconyDepth: number;
    // How wide the opening in a room's front is at the least. At the most it is the room's whole front.
    minOpeningSpan: number;
    // How many flights of steps lead up from the plaza. With none, the room has no storey above.
    numStaircases: number;
    // How wide the basin of the centrepiece in the plaza's middle is, at the most: less where the plaza leaves less
    // floor to walk round it. With none, the plaza has no centrepiece.
    centerpieceSpan: number;
    // How many windows are opened in the boundary wall, and how wide each is at the most.
    numWindows: number;
    maxWindowSpan: number;
    // How many holes are opened in the ceiling, and how far each spans, each way: less where what it is over is narrower.
    numSkylights: number;
    minSkylightSpan: number;
    maxSkylightSpan: number;
    // Block work on the rooms' floors: a spot's chance of a stack, and how many layers high one may be.
    blockStackChance: number;
    maxBlockStackHeight: number;
    // Whether the room comes with objects in it: those of every type ProceduralRoomObjectMap places.
    furnished: boolean;
}
