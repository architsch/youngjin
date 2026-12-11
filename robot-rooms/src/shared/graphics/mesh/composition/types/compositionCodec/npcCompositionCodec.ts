import Vec3 from "../../../../../math/types/vec3";
import InstancedMeshCompositionPart from "../instancedMeshCompositionPart";
import InstancedMeshCompositionCodec from "./instancedMeshCompositionCodec";
import { InstancedMeshCompositionParams } from "../compositionParams/instancedMeshCompositionParams";
import PlayerCompositionParams from "../compositionParams/playerCompositionParams";
import { InstancedMeshCompositionBuilderMap } from "../../maps/instancedMeshCompositionBuilderMap";
import PlayerCompositionConstants from "../compositionConstants/playerCompositionConstants";
import { constructSlot, decodeCharacterParams, drawCharacterParams, getCharacterStructuralVariants,
    PlayerCompositionCodec } from "./playerCompositionCodec";

// The parts whose shapes a helper takes as a player does; its head and torso are its own (see NpcHead and NpcTorso).
export const HELPER_SHAPED_SLOTS: (keyof PlayerCompositionParams["types"])[] = ["ear", "hat", "arm", "bottom"];

// A helper's body (see NpcObjectTypeConfig): a player's, its look stored as a player's is (see PlayerCompositionCodec),
// but for its head, a box with a screen for a face, lit in the eyes' color, and its torso, a short box on a long waist.
// The head and torso shapes a look stores are read as the first, since nothing shows them.
export const NpcCompositionCodec: InstancedMeshCompositionCodec = {
    encode: (params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]): string =>
    {
        return PlayerCompositionCodec.encode(params, parts);
    },
    decode: (strToDecode: string, objectSize: Vec3,
        decodedParams: InstancedMeshCompositionParams,
        decodedParts: InstancedMeshCompositionPart[]): void =>
    {
        decodeCharacterParams(strToDecode, decodedParams);
        clearOwnShapes(decodedParams);
        constructParts(decodedParams, decodedParts);
    },
    getRandomComposition: (seed: number, objectSize: Vec3):
        {params: InstancedMeshCompositionParams, parts: InstancedMeshCompositionPart[]} =>
    {
        // Drawn as a player's look is, so that a seed gives a helper the colors and shapes it gave it as a player's body.
        const params = drawCharacterParams(seed, partName => PlayerCompositionConstants.numTypes[partName]);
        clearOwnShapes(params);
        const parts: InstancedMeshCompositionPart[] = [];
        constructParts(params, parts);
        return {params, parts};
    },
    getStructuralVariants: (): string[] =>
    {
        return getCharacterStructuralVariants(HELPER_SHAPED_SLOTS, NpcCompositionCodec.encode);
    },
}

function clearOwnShapes(params: PlayerCompositionParams): void
{
    params.types.head = 0;
    params.types.torso = 0;
}

// Where a player's body has them (see PlayerCompositionCodec), but for the torso, placed about the body's middle.
function constructParts(params: PlayerCompositionParams, parts: InstancedMeshCompositionPart[]): void
{
    const map = InstancedMeshCompositionBuilderMap;
    map["NpcHead"](params, parts).offset(0, 6, 0).run();
    constructSlot("ear", params, parts);
    constructSlot("hat", params, parts);
    map["PlayerNeckAndWaist"](params, parts).offset(0, 3.5, 0).run();
    map["NpcTorso"](params, parts).run();
    constructSlot("arm", params, parts);
    constructSlot("bottom", params, parts);
}
