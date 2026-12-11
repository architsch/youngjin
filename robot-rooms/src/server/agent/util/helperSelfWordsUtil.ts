import BehaviorPrefs from "../../../shared/object/types/behaviorPrefs";
import { VOXEL_CELL_SIZE } from "../../../shared/system/sharedConstants";

// What a helper is told of itself as the game has it, from its NPC (see HelperChatUtil): who put it there, how it
// looks and how it gets about, beside its name, where it stands and its character.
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
        return (lines.length == 0) ? "" : `What the game has of you, yours to tell when asked:\n${lines.join("\n")}`;
    },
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
