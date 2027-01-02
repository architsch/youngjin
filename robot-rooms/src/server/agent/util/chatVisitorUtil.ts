import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";
import PetRecordUtil from "../../../shared/object/util/petRecordUtil";
import { MAX_HOMES_PER_USER } from "../../../shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../shared/user/types/userType";
import HomeRent from "../../object/types/homeRent";
import { HELPER_TOLD_EMAIL } from "../../system/serverConstants";
import ServerUserManager from "../../user/serverUserManager";
import ChatAsker from "../types/chatAsker";
import ChatDoing from "../types/chatDoing";
import PlayerLookUtil from "./playerLookUtil";

const ACCOUNTS: {[userType: number]: string} = {
    [UserTypeEnumMap.Member]: "a member, signed in",
    [UserTypeEnumMap.Guest]: "a guest, who has not signed in",
    [UserTypeEnumMap.Agent]: "an AI agent, not a person",
};
// Only never to send them to sign in is not enough: a reply needs something else to answer.
const KEPT_NOTE = "so never tell them to sign in, nor ask whether they have. Their look, their dollars and their pets are kept "
    + "with their account: told that something of theirs is gone, say so in your own words, and ask what is missing";
// What ACCOUNTS goes on with for a helper, whose guide says how to sign in. What that is for is told here, of a guest
// alone: in the guide, which goes with every reply, it had members and agents sent to sign in.
const ACCOUNT_NOTES: {[userType: number]: string} = {
    [UserTypeEnumMap.Member]: ` already, ${KEPT_NOTE}`,
    [UserTypeEnumMap.Guest]: ", and so can't get a pet yet: asked how to, say that they must sign in first. Signing in also "
        + "keeps their look and their dollars",
    [UserTypeEnumMap.Agent]: `, with no need to sign in, ${KEPT_NOTE}. They can't rent a home, as only people can: asked what `
        + "to spend dollars on, name only looks, cannons, pets and what pets need",
};
// Of one with no pet: a guest's may be in an account (see SIGN_IN_NOTE).
const NO_PETS: {[userType: number]: string | undefined} = {
    [UserTypeEnumMap.Member]: "none yet",
    [UserTypeEnumMap.Agent]: "none yet",
};
// What a name is told with, which a model told a name would else put in every line; a guest's, which the game made up,
// is never one to call them by.
const NAME_NOTE = " (their account's name: never call them by it in this reply; if they ask what their name is, tell them "
    + "plainly)";
const GIVEN_NAME_NOTE = " (given by the game, not a name of their own: never call them by it)";
// Of one who rents a home (see HomeUtil), by whether they may rent another. Told here, not with how to have one (see
// ChatSceneWordsUtil), where a reply overlooks it, and in the very words to say, since a reply may repeat a "they".
const HOME_NOTES = {
    another: "- Their home: one they rent already, and they may rent another. Asked how to have a room, a house or a home "
        + "of their own, begin with: \"You already have one: the home you rent. You can rent another, too.\"",
    noMore: "- Their home: they rent one already, and may not rent another. Asked how to have a room, a house or a home of "
        + "their own, or another one, the whole answer is: \"You already have one: the home you rent. You can't rent "
        + "another one.\"",
};
// Of one who may have an account (see mayHaveAccount). Told last and kept short: sooner, or longer, it has a reply
// overlook what is remembered of them.
const SIGN_IN_NOTE = "- Asked where their pet or their money is, why they no longer look as they did, or told that a "
    + "thing of theirs has disappeared or is locked again, or that you have known them for longer than you remember: say "
    + "that they must sign in to see it (\"You must sign in to see your pets.\", \"You must sign in to see what you had "
    + "before.\"), never that they have none: an account of theirs, last used in another browser, may keep it.";

// Who a helper or a pet answers, as the game knows them: the first part of what is remembered of them for every helper
// and pet (see ChatMemoryUtil). Read as each reply is asked for, from the user as they are connected and their player
// as it now is, and kept nowhere else: so a guest who has just signed in, or a look just changed, is told as it is.
const ChatVisitorUtil =
{
    // toHelper: with what a pet is never told. Their name and their email address: it says a name it is told in every
    // line, whatever it is told about saying it, and an address often holds one. Their account, which it told whoever
    // asked it who they are ("You are a member, signed in"). And NO_PETS: it has no guide for that to go with, and the
    // longer this is, the less it recalls of them. "" for a user who is no longer connected.
    describe: (userID: string, toHelper: boolean): string =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx == undefined)
            return "";
        const {user} = ctx;
        // An admin as a member: replies are not fitted to the few who run the game.
        const userType = (user.userType == UserTypeEnumMap.Admin) ? UserTypeEnumMap.Member
            : (user.userType in ACCOUNTS) ? user.userType : UserTypeEnumMap.Guest;
        const isGuest = userType == UserTypeEnumMap.Guest;
        const player = ServerUserManager.getPlayerObject(userID);
        const pets = PetRecordUtil.getPlayerRecords(player).map(record => record.identity.name);
        // Not known to be none where what their row keeps of their player wasn't read, or they are in no room.
        const petsTold = (pets.length > 0) ? pets.join(", ")
            : (toHelper && ServerUserManager.hasReadPlayerMetadata(userID)) ? NO_PETS[userType] : undefined;
        const numHomes = getRentsUnderWay(userID).length;
        return [
            `Who you now answer${toHelper ? ", as the game knows them" : ""} (for you alone):`,
            ...(toHelper ? [`- Name: ${user.userName}${isGuest ? GIVEN_NAME_NOTE : NAME_NOTE}`,
                `- Account: ${ACCOUNTS[userType]}${ACCOUNT_NOTES[userType]}`] : []),
            ...((toHelper && HELPER_TOLD_EMAIL && user.email.length > 0) ? [`- Email: ${user.email}`] : []),
            `- Visits to the game so far: ${Math.max(1, ctx.loginCount)}`,
            ...((player != undefined) ? [`- Their robot: ${PlayerLookUtil.describeInWords(player)}`] : []),
            ...((petsTold != undefined) ? [`- Their pets: ${petsTold}`] : []),
            ...((numHomes > 0) ? [HOME_NOTES[(numHomes < MAX_HOMES_PER_USER) ? "another" : "noMore"]] : []),
            ...(ChatVisitorUtil.mayHaveAccount(userID) ? [SIGN_IN_NOTE] : []),
        ].join("\n");
    },
    // Whether what they miss may be in an account they haven't signed in to: for a guest with no pet, since one with a pet
    // is in the browser they got it in. False for a user who is no longer connected.
    mayHaveAccount: (userID: string): boolean =>
    {
        return ServerUserManager.getSocketUserContext(userID)?.user.userType == UserTypeEnumMap.Guest
            && PetRecordUtil.getPlayerRecords(ServerUserManager.getPlayerObject(userID)).length == 0;
    },
    // As what they are told of a home of their own goes by. roomID: the room they ask in.
    getAsker: (userID: string, roomID: string): ChatAsker =>
    {
        const rents = getRentsUnderWay(userID);
        const userType = ServerUserManager.getSocketUserContext(userID)?.user.userType;
        return {isGuest: userType == UserTypeEnumMap.Guest, isAgent: userType == UserTypeEnumMap.Agent,
            numHomes: rents.length,
            otherHomeRoomIDs: [...new Set(rents.map(rent => rent.roomID))].filter(other => other != roomID)};
    },
    // Their account's name; "" for a user who is no longer connected.
    getName: (userID: string): string =>
    {
        return ServerUserManager.getSocketUserContext(userID)?.user.userName ?? "";
    },
    // What an answer of its own has a helper or a pet doing (the kind of task, whose line it came of, and what it goes
    // to, by its object's id), as whoever it now answers is told it (see ChatDoing).
    getDoing: (task: {kind: ChatTaskKind, userID: string, targetId: string} | undefined, answeredUserID: string):
        ChatDoing | undefined =>
    {
        return (task == undefined) ? undefined : {kind: task.kind, hasTarget: task.targetId.length > 0,
            ...(task.userID == answeredUserID) ? {} : {otherAsker: ChatVisitorUtil.getName(task.userID)}};
    },
}

function getRentsUnderWay(userID: string): HomeRent[]
{
    const now = Date.now();
    return (ServerUserManager.getSocketUserContext(userID)?.homeRents ?? []).filter(({rentEndTime}) => rentEndTime > now);
}

export default ChatVisitorUtil;
