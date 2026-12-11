import PetRecordUtil from "../../../shared/object/util/petRecordUtil";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import { HELPER_TOLD_EMAIL } from "../../system/serverConstants";
import ServerUserManager from "../../user/serverUserManager";
import PlayerLookUtil from "./playerLookUtil";

const ACCOUNTS: {[userType: number]: string} = {
    [UserTypeEnumMap.Admin]: "an admin of the game, signed in",
    [UserTypeEnumMap.Member]: "a member, signed in",
    [UserTypeEnumMap.Guest]: "a guest, who has not signed in",
    [UserTypeEnumMap.Agent]: "an AI agent, not a person",
};
// What a name is told with, which a model told a name would else put in every line; a guest's, which the game made up,
// is never one to call them by.
const NAME_NOTE = " (their account's name: never call them by it in this reply; if they ask what their name is, tell them "
    + "plainly)";
const GIVEN_NAME_NOTE = " (given by the game, not a name of their own: never call them by it)";

// Who a helper or a pet answers, as the game knows them: the first part of what is remembered of them for every helper
// and pet (see ChatMemoryUtil). Read as each reply is asked for, from the user as they are connected and their player
// as it now is, and kept nowhere else: so a guest who has just signed in, or a look just changed, is told as it is.
const ChatVisitorUtil =
{
    // named: whether with what names them, their name and their email address, which a pet is never told: it says a
    // name it is told in every line, whatever it is told about saying it, and an address often holds one. "" for a user
    // who is no longer connected.
    describe: (userID: string, named: boolean): string =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx == undefined)
            return "";
        const {user} = ctx;
        const player = ServerUserManager.getPlayerObject(userID);
        const pets = PetRecordUtil.getPlayerRecords(player).map(record => record.identity.name);
        return [
            "Who you now answer, as the game knows them (for you alone):",
            ...(named ? [`- Name: ${user.userName}${(user.userType == UserTypeEnumMap.Guest) ? GIVEN_NAME_NOTE
                : NAME_NOTE}`] : []),
            `- Account: ${ACCOUNTS[user.userType] ?? ACCOUNTS[UserTypeEnumMap.Guest]}`,
            ...((named && HELPER_TOLD_EMAIL && user.email.length > 0) ? [`- Email: ${user.email}`] : []),
            `- Visits to the game so far: ${Math.max(1, ctx.loginCount)}`,
            ...((player != undefined) ? [`- Their robot: ${PlayerLookUtil.describeInWords(player)}`] : []),
            ...((pets.length > 0) ? [`- Their pets: ${pets.join(", ")}`] : []),
        ].join("\n");
    },
    // Their account's name; "" for a user who is no longer connected.
    getName: (userID: string): string =>
    {
        return ServerUserManager.getSocketUserContext(userID)?.user.userName ?? "";
    },
}

export default ChatVisitorUtil;
