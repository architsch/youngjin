// A moment a pet has a word for (see PetLineMap): pressing up against someone, setting on another pet, being set on,
// taking fright, being woken, being given a battery or a wrench, being brought back to life, hurrying after someone,
// hearing its name, being spoken to with no answer of its own to be had (see PetChatUtil), romping about for joy, a game
// with another pet: giving chase, catching it, running from it, and dancing; and, about what an answer of its own set it
// on (see ChatTask): calling on whoever it leads, getting there with them, and leaving whoever it followed.
export type PetCue = "hug" | "attack" | "attacked" | "panic" | "woken" | "charged" | "repaired" | "revived" | "follow"
    | "called" | "wordless" | "romp" | "chase" | "tag" | "evade" | "dance" | "lead" | "arrived" | "leave";
