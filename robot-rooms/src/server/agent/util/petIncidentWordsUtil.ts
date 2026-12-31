import { PetFrightCause, PetFrightCauseEnumMap } from "../../../shared/object/types/petFrightCause";
import PetIncidentLog from "../types/petIncidentLog";
import PetMention from "../types/petMention";

const C = PetFrightCauseEnumMap;
const FRIGHT_WORDS: {[cause: PetFrightCause]: string} = {
    [C.Burst]: "a cannon ball burst near you",
    [C.Bounce]: "a cannon ball bounced near you",
    [C.Gust]: "a fan's wind threw someone about near you",
    [C.Fight]: "two other pets fought near you",
    [C.Rain]: "the rain came down on you",
    [C.Snow]: "the snow came down on you",
};
const DID_WORDS = {
    panicked: "you panicked and ran all about",
    ran: "you got scared and ran away",
    stayed: "you got a fright, but stayed to talk",
};

// The words a pet is told its own frights and fights in (see PetIncidentUtil), beginning with whoever or whatever began
// it.
const PetIncidentWordsUtil =
{
    // userID: whoever the pet now answers, by their user's id.
    describe: (log: PetIncidentLog, userID: string): string =>
    {
        if (log.kind == "attack")
            return `you attacked ${nameOther(log.on, userID)}: nobody asked you to, you were angry`;
        if (log.kind == "attacked")
        {
            return `${nameOther(log.by, userID)} attacked you` + ((log.did == undefined) ? ""
                : (log.did == "ran") ? ", and you ran away" : ", and you fought back");
        }
        const {fight} = log;
        const what = (fight == undefined) ? FRIGHT_WORDS[log.cause] ?? "something frightened you"
            : `${nameOther(fight.by, userID)} attacked ${nameOther(fight.on, userID)} near you`;
        return `${what}, and ${DID_WORDS[log.did]}`;
    },
}

// By whose it is, as the room around the pet tells it (see ChatSceneWordsUtil).
function nameOther({name, owner}: PetMention, userID: string): string
{
    const whose = (owner == undefined) ? "a pet nobody owns" : (owner.userID == userID) ? "the pet of the one speaking to you"
        : `${(owner.name.length > 0) ? owner.name : "someone"}'s pet`;
    return (name.length > 0) ? `${name} (${whose})` : whose;
}

export default PetIncidentWordsUtil;
