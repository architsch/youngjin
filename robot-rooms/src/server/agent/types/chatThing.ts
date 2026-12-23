import { ChatThingKind } from "./chatThingKind";

// A thing placed in a room as a helper or a pet is told of it (see ChatThingUtil): its sort, and its name as said in the
// middle of a sentence ("the lemon meringue tart", "'Ground Swell' by Edward Hopper").
type ChatThing = {
    kind: ChatThingKind,
    name: string,
};

export default ChatThing;
