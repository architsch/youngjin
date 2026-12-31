import { PetFrightCause } from "../../../shared/object/types/petFrightCause";
import PetMention from "./petMention";

// A fright or a fight a pet had lately (see PetIncidentUtil), which no user did or asked for, so that only its own last
// few minutes hold it.
type PetIncidentLog = {at: number} & (
    // What frightened it, and what it did: it panicked, ran from it, or stayed with whoever it was talking with. Of a
    // fight between two others: which pet was attacking which.
    | {kind: "fright", cause: PetFrightCause, did: "panicked" | "ran" | "stayed", fight?: {by: PetMention, on: PetMention}}
    // Another pet set on it, and what it did, once it did anything.
    | {kind: "attacked", by: PetMention, did?: "foughtBack" | "ran"}
    // It set on another pet, which had not attacked it, unasked.
    | {kind: "attack", on: PetMention}
);

export default PetIncidentLog;
