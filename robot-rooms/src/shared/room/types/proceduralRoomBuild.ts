import RandomNumberGenerator from "../../math/types/randomNumberGenerator";
import { DEFAULT_TEXTURE_PACK_PATH } from "../../system/sharedConstants";
import RoomPaletteMap from "../maps/roomPaletteMap";
import ProceduralRoomParams from "./proceduralRoomParams";
import ProceduralRoomPlan from "./proceduralRoomPlan";
import Room from "./room";
import RoomPalette from "./roomPalette";

// What a space is finished in where its pack has no curated palettes: the pack's first texture, as an empty room is.
const PLAIN_PALETTE = new RoomPalette(0, 0, 0, 0);

// A procedural room in the making (see ProceduralRoomUtil): the room, what it is made by, the plan it is carved from,
// and the one source of every draw, so that a seed decides all of it.
export default class ProceduralRoomBuild
{
    readonly room: Room;
    readonly params: ProceduralRoomParams;
    readonly rand: RandomNumberGenerator;
    readonly plan: ProceduralRoomPlan = {areas: [], rooms: [], openings: [], windows: [], steps: [], column: [],
        skylights: [], reserved: []};

    private readonly palettes: RoomPalette[];
    private numPalettesGiven = 0;
    private readonly workedOut = new Map<string, unknown>();

    // Draws the room's texture pack, and the order its palettes are given out in.
    constructor(room: Room, params: ProceduralRoomParams)
    {
        this.room = room;
        this.params = params;
        this.rand = new RandomNumberGenerator(params.seed);

        const packs = params.texturePackPaths.filter(path => RoomPaletteMap.getPalettes(path).length > 0);
        room.texturePackPath = (packs.length > 0) ? this.rand.pick(packs) : DEFAULT_TEXTURE_PACK_PATH;
        this.palettes = this.rand.shuffle([...RoomPaletteMap.getPalettes(room.texturePackPath)]);
    }

    // The next of the pack's palettes, round and round, so that spaces made one after another rarely look alike.
    nextPalette(): RoomPalette
    {
        return (this.palettes.length > 0) ? this.palettes[this.numPalettesGiven++ % this.palettes.length]
            : PLAIN_PALETTE;
    }

    // What is worked out once for the room and gone by after (the faces things go on, which area is the home): made
    // the first time it is asked for.
    once<T>(key: string, make: () => T): T
    {
        if (!this.workedOut.has(key))
            this.workedOut.set(key, make());
        return this.workedOut.get(key) as T;
    }
}
