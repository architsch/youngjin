import User from "../../../shared/user/types/user";
import BlacklistedUser from "../../../shared/user/types/blacklistedUser";
import { UserType, UserTypeEnumMap } from "../../../shared/user/types/userType";
import DBServerStateUtil from "../../db/util/dbServerStateUtil";
import { RESTORE_RETRY_MS } from "../../system/util/maintenanceUtil";

const userNamesByID = new Map<string, string>();

// Written one after another, so that the list as it was last is what is kept.
let lastWrite: Promise<boolean> = Promise.resolve(true);

// The users admins have barred from the game for good, by account, until they are taken off the list (see
// @docs/networking/user_state_management.md). KickOutUtil.admits is what every way in asks.
const BlacklistUtil =
{
    // By their id alone, since an inactive guest's row is deleted and the bar on them stays. An admin always comes in, even
    // one barred before they were made an admin.
    admits: (userID: string, userType: UserType | undefined): boolean =>
    {
        return !userNamesByID.has(userID) || userType == UserTypeEnumMap.Admin;
    },
    getUsers: (): BlacklistedUser[] =>
    {
        return [...userNamesByID].map(([userID, userName]) => ({userID, userName}));
    },
    // Takes effect at once, as removing does, on all of them but admins, who can never be on the list. Whether it was also
    // stored, and so outlasts this run of the server.
    add: (users: User[]): Promise<boolean> =>
    {
        for (const {id, userName, userType} of users)
        {
            if (userType != UserTypeEnumMap.Admin)
                userNamesByID.set(id, userName);
        }
        return store();
    },
    remove: (userID: string): Promise<boolean> =>
    {
        userNamesByID.delete(userID);
        return store();
    },
    // Picks up where the last run left off, for as long as it takes to read that (see MaintenanceUtil.restore).
    restore: async (): Promise<void> =>
    {
        let stored = await DBServerStateUtil.getBlacklist();
        while (stored == undefined)
        {
            await new Promise(resolve => setTimeout(resolve, RESTORE_RETRY_MS));
            stored = await DBServerStateUtil.getBlacklist();
        }
        userNamesByID.clear();
        for (const {userID, userName} of stored)
            userNamesByID.set(userID, userName);
    },
    // For tests: nobody is barred beyond the test that barred them.
    clear: (): void =>
    {
        userNamesByID.clear();
    },
}

function store(): Promise<boolean>
{
    const users = BlacklistUtil.getUsers();
    lastWrite = lastWrite.then(() => DBServerStateUtil.setBlacklist(users));
    return lastWrite;
}

export default BlacklistUtil;
