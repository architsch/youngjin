import Vec3 from "../../math/types/vec3";
import ChatSceneSubject from "./chatSceneSubject";

// One of the things in the room of a helper or a pet that it is told of, and an answer of its own may send it to where
// it is within reach (see ChatSceneUtil): what it is, its object ("" for a place), where it is (a body's feet, a
// thing's own position, or the place), and whether it may move from there (a person, a pet, a helper).
type ChatSceneEntry = {
    subject: ChatSceneSubject,
    objectId: string,
    at: Vec3,
    moves: boolean,
    // One of more pets, helpers and people than a scene tells of (see ChatSceneUtil.observe): known by its name alone.
    untold?: boolean,
};

export default ChatSceneEntry;
