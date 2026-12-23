import BlacklistedUser from "../../../shared/user/types/blacklistedUser";
import { RestAPIResponse } from "../../networking/api/restAPI";
import UserAPIClient from "../../networking/client/userAPIClient";
import { notificationMessageObservable } from "../../system/clientObservables";
import { endClientProcess, tryStartClientProcess } from "../../system/types/clientProcess";

const NOT_STORED_MESSAGE = "It couldn't be stored, so a restart of the server would undo it.";

// What an admin does about other users (see KickOutUtil and BlacklistUtil on the server), telling them of whatever the
// popup it is done in doesn't show.
const UserModerationUtil =
{
    // Whether it was done.
    kickOut: async (userID: string, userName: string, blacklisting: boolean): Promise<boolean> =>
    {
        const answer = await request(() => UserAPIClient.kickOut(userID, blacklisting), `Failed to kick out ${userName}.`);
        if (answer == undefined)
            return false;
        const outcome = answer.wasPresent
            ? `${userName} was kicked out${blacklisting ? " and blacklisted" : ""}.`
            : `${userName} had already left${blacklisting ? ", and is blacklisted now" : ""}.`;
        notificationMessageObservable.set(answer.stored ? outcome : `${outcome} ${NOT_STORED_MESSAGE}`);
        return true;
    },
    // Each gives the blacklist as it is then, or undefined if it wasn't changed.
    addToBlacklist: (userName: string): Promise<BlacklistedUser[] | undefined> =>
    {
        return changeBlacklist(() => UserAPIClient.addToBlacklist(userName), `Failed to blacklist ${userName}.`);
    },
    removeFromBlacklist: ({userID, userName}: BlacklistedUser): Promise<BlacklistedUser[] | undefined> =>
    {
        return changeBlacklist(() => UserAPIClient.removeFromBlacklist(userID),
            `Failed to take ${userName} off the blacklist.`);
    },
}

async function changeBlacklist(send: () => Promise<RestAPIResponse>,
    failureMessage: string): Promise<BlacklistedUser[] | undefined>
{
    const answer = await request(send, failureMessage);
    if (answer?.stored === false)
        notificationMessageObservable.set(NOT_STORED_MESSAGE);
    return answer?.users;
}

// What the server answers, or undefined once the admin was told that it couldn't be done: why, where the server says so
// (see UserRouter). One request at a time.
async function request(send: () => Promise<RestAPIResponse>, failureMessage: string): Promise<any>
{
    if (!tryStartClientProcess("userModeration", 1, 0))
        return undefined;
    try
    {
        const {status, data} = await send();
        if (status >= 200 && status < 300)
            return data;
        notificationMessageObservable.set((status == 409) ? data : failureMessage);
        return undefined;
    }
    finally
    {
        endClientProcess("userModeration");
    }
}

export default UserModerationUtil;
