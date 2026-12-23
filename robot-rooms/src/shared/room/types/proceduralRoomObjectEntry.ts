import ProceduralRoomBuild from "./proceduralRoomBuild";

// What a procedural room does about one type of object (see ProceduralRoomObjectMap): leaves it out, for the reason
// given, or comes with up to so many. add puts one more into the room being made, and says whether it did; index
// counts the type's own, from 0.
type ProceduralRoomObjectEntry =
    {absent: string}
    | {count: number, add: (build: ProceduralRoomBuild, index: number) => boolean};

export default ProceduralRoomObjectEntry;
