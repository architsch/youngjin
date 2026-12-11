// A place with no thing of its own that a helper or a pet could go to (see ChatSceneUtil), by what the blocks about it
// make of it: closed in by walls on most sides, in a corner of them, out in the open, on another floor, or as far off
// as it can walk.
export const CHAT_PLACE_KINDS = ["nook", "corner", "open", "floor", "far"] as const;

export type ChatPlaceKind = typeof CHAT_PLACE_KINDS[number];
