import crypto from "crypto";
import { TUTORIAL_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import { FunnelMilestoneEnumMap } from "../../analytics/types/funnelMilestone";
import UserContext from "../../sockets/types/userContext";
import { NEWCOMER_HUB_SHARE } from "../../system/serverConstants";
import { NewcomerStart } from "../types/newcomerStart";

// Another test of newcomers takes another name, or it would split them just as this one did.
const TEST_NAME = "tutorial-or-hub";

// The A/B test of where newcomers start: in the tutorial, or in a hub, whose screen shows them how to play as they go
// (see FTUEHintUtil). The user's id alone tells which, so it is the same whenever they connect, and nothing is stored.
const NewcomerSplitUtil =
{
    // Undefined for whoever is not in the test: anyone but a guest on their first login who owes the tutorial and has
    // been neither through it nor in a room (a browser that finished it once owes it no more, as any guest).
    getStart: ({user, funnel, loginCount}: UserContext): NewcomerStart | undefined =>
    {
        if (user.userType != UserTypeEnumMap.Guest || user.singlePlayerMode != TUTORIAL_SINGLE_PLAYER_MODE
            || loginCount > 0 || user.lastRoomID != "" || funnel.includes(FunnelMilestoneEnumMap.TutorialDone))
        {
            return undefined;
        }
        const draw = crypto.createHash("sha256").update(`${TEST_NAME}:${user.id}`).digest().readUInt32BE(0) / 2 ** 32;
        return (draw < NEWCOMER_HUB_SHARE) ? "hub" : "tutorial";
    },
}

export default NewcomerSplitUtil;
