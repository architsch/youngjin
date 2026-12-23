// A moment a pet has a word for (see PetLineMap): pressing up against someone, setting on another pet, being set on,
// taking fright, being woken, being given a battery or a wrench, hurrying after someone, hearing its name, being spoken
// to with no answer of its own to be had (see PetChatUtil), romping about for joy, a game with another pet: giving
// chase, catching it, running from it, and dancing; about what an answer of its own set it on (see ChatTask): calling
// on whoever it leads, getting there with them, and leaving whoever it followed; in tears, each way it cries (see
// PetCryStyle), with what a pet says to one that confides in it; what it does about a thing its word was on: setting
// on one it can't stand, pressing up to one it loves, and running from one that frightens it; and its word for someone
// it is cross with.
export type PetCue = "hug" | "attack" | "attacked" | "panic" | "woken" | "charged" | "repaired" | "follow" | "called"
    | "wordless" | "romp" | "chase" | "tag" | "evade" | "dance" | "lead" | "arrived" | "leave"
    | "cryCling" | "cryConfide" | "cryCorner" | "cryAloud" | "comfort" | "strike" | "cuddle" | "shun" | "cross";
