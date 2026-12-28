import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";

// Something a user did in the game lately besides talking, or that was done at their asking, told among their talk to
// whoever answers them next (see ActivityLogUtil): when, and what. A browser keeps these too, so a change here raises
// the FORMAT of RecentHistoryCookieUtil.
type ActivityLog = {at: number} & (
    // A run of edits in one room (its id), with nothing else of theirs noted between: how long they spent at it, and
    // in sum what it took: blocks, sides of blocks and things of each type (by its index), a new look of their own
    // character, and shapes unlocked for it. Its time is that of its end, and it is told by how long it took.
    | {
        kind: "edit",
        roomID: string,
        spentMs: number,
        blocks: {added: number, removed: number, repainted: number},
        objects: {[objectTypeIndex: number]: {added: number, removed: number, moved: number, changed: number}},
        lookChanged: boolean,
        shapesUnlocked: number,
    }
    // A pet they got, what they did for one or with it, or one of theirs that died: the pet by the key of its memory
    // (see ChatMemoryUtil) and by its name, and whether it is their own.
    | {
        kind: "pet",
        did: "got" | "charged" | "repaired" | "resurrected" | "sold" | "died",
        pet: {key: string, name: string, own: boolean},
    }
    | {kind: "home", did: "rented" | "extended" | "ended"}
    // Cannon balls that hit them, one after another.
    | {kind: "hit", count: number}
    // They came into a room (its id, or a single-player mode), or left it.
    | {kind: "enter" | "leave", roomID: string}
    // What a helper or a pet did at their asking, as an answer of its own set it about (see ChatTask): which kind of
    // task, who asked, who did it, by the key of its memory, and whom it went to, if anyone: a helper or a pet by that
    // key, a player by their user's id, or someone it knew by name alone (of no kind). Sent to tell them something: the
    // words it said and what a helper or a pet said back, each once it was said, or that it never got to. Its time is
    // that of its start. The helper or the pet has it among what it did, too, and so has whoever it told (see
    // OwnHistoryUtil).
    | {
        kind: "task",
        task: ChatTaskKind,
        asker: {userID: string, name: string},
        by: {key: string, name: string, isPet: boolean},
        to?: {key: string, name: string, kind: "guide" | "pet" | "player" | ""},
        said?: string,
        answer?: string,
        failed?: boolean,
    }
);

export default ActivityLog;
