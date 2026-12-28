import Vec3 from "../../math/types/vec3";
import { ChatTaskKind } from "./chatTaskKind";

// What an answer of its own makes a helper or a pet do for a while (see ChatSceneUtil, which finds what it is about,
// and HelperBehaviorUtil and PetBehaviorUtil, which play it), as whoever plays it is told.
type ChatTask = {
    kind: ChatTaskKind,
    // What it goes to or keeps to, by its object's id: a thing placed in the room, or one that may move (a person's
    // player, a pet, a helper's NPC); "" for none, or a place with no thing of its own.
    targetId: string,
    // Where to: the place itself, or where its target was when last looked for.
    at: Vec3 | undefined,
    // What it says there (going, leading, joining, telling), or as it stops (following); "" for nothing.
    remark: string,
    // Telling: what it calls whoever it tells, and what that one says back, if a helper or a pet ("" for fixed words).
    // With no target, nobody by that name is known to be in its room.
    told?: {name: string, answer: string},
};

export default ChatTask;
