import BehaviorPrefs from "../../../shared/object/types/behaviorPrefs";
import { VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";

// What a helper is told of itself as the game has it, from its NPC (see HelperChatUtil): what an admin says it is, who
// put it there, how it looks and how it gets about, beside its name, where it stands and its character.
const HelperSelfWordsUtil =
{
    // placedBy: the name its NPC was put there under ("" if unknown); look: how it looks, in words (see PlayerLookUtil),
    // "" if unknown; prefs: how it is played, undefined if unknown. "" for nothing known.
    describe: (placedBy: string, look: string, prefs: BehaviorPrefs | undefined): string =>
    {
        const lines = [
            ...(placedBy.length > 0 ? [`- Who put you here: ${placedBy}, an admin of the game.`] : []),
            ...(look.length > 0 ? [`- How you look: ${look}.`] : []),
            ...(prefs != undefined ? [`- How you get about: ${describeHabits(prefs)}`] : []),
        ];
        return [describeRole(prefs?.description ?? ""),
            (lines.length == 0) ? "" : `What the game has of you, yours to tell when asked:\n${lines.join("\n")}`]
            .filter(part => part.length > 0).join("\n\n");
    },
}

// Who it is there, in an admin's words, which every reply goes by.
function describeRole(description: string): string
{
    return (description.length == 0) ? "" : `Who you are here, as an admin of the game describes you: "${description}". `
        + "It is true of you, and anything it puts you at or by is right where you stand, in this room. Speak as that in "
        + "every reply, and asked who you are or what your job is, answer as that, in everyday words; your character below "
        + "is only the manner you do it in.";
}

function describeHabits(prefs: BehaviorPrefs): string
{
    if (prefs.wanderRadius <= 0)
        return "you keep to your spot, and never wander from it.";
    const blocks = Math.max(1, Math.round(prefs.wanderRadius / VOXEL_CELL_SIZE));
    const idle = (prefs.minIdleTime == prefs.maxIdleTime) ? `${prefs.minIdleTime}`
        : `${prefs.minIdleTime} to ${prefs.maxIdleTime}`;
    return `you wander now and then, up to ${blocks} block${blocks == 1 ? "" : "s"} from your spot, `
        + (prefs.canClimb ? "climbing to other floors too, " : "keeping to your own floor, ")
        + (prefs.anchoredToHome ? "and go back to your spot after each wander" : "and wander on from one place to the next")
        + `; between wanders you stand still for ${idle} second${idle == "1" ? "" : "s"}.`;
}

export default HelperSelfWordsUtil;
