import { ChatPlaceKind } from "./chatPlaceKind";
import { ChatSceneTie } from "./chatSceneTie";
import ChatThingSubject from "./chatThingSubject";

// Something in the room of a helper or a pet as someone speaks to it (see ChatSceneUtil), as whoever plays it describes
// it to what finds its words (see ChatSceneWordsUtil): a thing placed in the room (see ChatThingSubject); a pet
// ("Pet"), a helper ("Npc"), a person ("Player") or an AI agent ("Agent"), by name; or a place with no thing of its own
// ("Place"), by its kind. With how far off it is, in world units, and how many of the room's floors up (down, if
// negative), its roof the last of them.
type ChatSceneSubject = ChatThingSubject & {
    name?: string,
    // A pet's, and its owner's name where it is someone else's; whoever is answered, or the answering pet's own human (who
    // both go unnamed); or a home's (a "ZoneRent", by the kiosk it is rented at), and its renter's name likewise, with none
    // for one for rent.
    tie?: ChatSceneTie,
    ownerName?: string,
    place?: ChatPlaceKind,
    // A door's: where it leads (see ChatSceneUtil.getDoorDestination).
    leadsTo?: string,
    distance: number,
    floors: number,
    // Up on the room's roof, told from within it.
    onRoof?: boolean,
    // On the floor it is told from, higher up (1) or lower down (-1) than a step or two (see ChatSceneUtil.observe).
    rise?: number,
    // Told of, but no answer may send it there (see ChatSceneUtil.observe).
    outOfReach?: boolean,
    // A pet within reach that the pet answering is hostile to: whether it attacks it, if asked to now. The server's
    // alone to say (see PetBiddenAttackUtil).
    wouldAttack?: boolean,
};

export default ChatSceneSubject;
