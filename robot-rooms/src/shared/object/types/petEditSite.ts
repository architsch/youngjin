import Vec3 from "../../math/types/vec3";
import { PetEditKind } from "./petEditKind";

// Where someone has lately been building, as a pet keeps it (see PetBehavior.editSites): where the last thing they built
// or changed is and what they did to it, where they built in the last few columns they built in, the latest last, where
// they watch it from if that is known, from when the pet has taken in that they are at it, and when they last did
// anything there.
type PetEditSite = {
    at: Vec3,
    kind: PetEditKind,
    work: Vec3[],
    viewFrom: Vec3 | undefined,
    noticedAt: number,
    lastAt: number,
};

export default PetEditSite;
