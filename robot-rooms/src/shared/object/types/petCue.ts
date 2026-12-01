// A moment a pet has a word for (see PetLineMap): pressing up against someone, setting on another pet, being set on,
// taking fright, being woken, being given a battery or a wrench, hurrying after someone, hearing its name, being spoken
// to with no answer of its own to be had (see PetChatUtil), romping about for joy, and a game with another pet: giving
// chase, catching it, running from it, and dancing.
export type PetCue = "hug" | "attack" | "attacked" | "panic" | "woken" | "charged" | "repaired" | "follow" | "called"
    | "wordless" | "romp" | "chase" | "tag" | "evade" | "dance";
