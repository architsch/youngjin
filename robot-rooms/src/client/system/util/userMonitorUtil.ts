import App from "../../app";
import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { HOUR_IN_MS, MAX_VISITORS_KEPT, MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import UserMonitorEntry from "../../../shared/user/types/userMonitorEntry";
import UserMonitorSignal from "../../../shared/user/types/userMonitorSignal";
import MonitoredUser from "../../ui/types/monitoredUser";
import { roomVisitorsObservable, userMonitorObservable } from "../clientObservables";

// How long someone who has just come in stands out in the list (in milliseconds).
export const NEWCOMER_MS = 5000;
// The longest stay the list tells, and so the width of all of them.
const LONGEST_STAY_MINUTES = 999;
const LONGEST_STAY = `${LONGEST_STAY_MINUTES}m 59s`;

// What an admin's page makes of the server's word of who is in the game, or was of late: the lists the user monitor shows,
// and news of those who come into the admin's room, and leave it, while the admin is there.
const UserMonitorUtil =
{
    onUserMonitorSignalReceived: ({entries}: UserMonitorSignal): void =>
    {
        const {thisRoom: before, recentVisitors: listedBefore} = userMonitorObservable.peek();
        const told = entries.map(entry => ({...entry,
            forgottenMs: listedBefore.find(({userID}) => userID == entry.userID)?.forgottenMs ?? 0}));
        const own = findOwn(told);
        const isHere = (entry: UserMonitorEntry) =>
            entry === own || (entry.roomID == own?.roomID && UserMonitorUtil.isShared(entry.roomID));
        // Whoever the server tells of no longer stays listed, as gone, while the page is open and nobody takes their place.
        const toldIDs = new Set(entries.map(({userID}) => userID));
        const untold = listedBefore.filter(({userID}) => !toldIDs.has(userID)).map(user => ({...user, present: false,
            roomID: "", roomDesc: "", spentMs: 0, forgottenMs: user.forgottenMs + user.spentMs}));
        const recentVisitors = [...told, ...untold].sort((a, b) => b.lastActivityAt - a.lastActivityAt)
            .slice(0, MAX_VISITORS_KEPT);
        const present = told.filter(entry => entry.present).sort((a, b) => b.enteredAt - a.enteredAt);
        const thisRoom = present.filter(isHere);
        userMonitorObservable.set({thisRoom, otherRooms: present.filter(entry => !isHere(entry)), recentVisitors});

        // Those the admin found in the room are no news, nor are those in the room the admin has left, nor other admins.
        const joined = thisRoom.filter(entry => !entry.isAdmin && isLaterThan(entry, own) &&
            !before.some(seen => isSameVisit(seen, entry)));
        const left = isSameVisit(findOwn(before), own)
            ? before.filter(({userID, isAdmin}) => !isAdmin && !thisRoom.some(entry => entry.userID == userID)) : [];
        if (joined.length > 0 || left.length > 0)
            roomVisitorsObservable.set({joined: joined.map(getName), left: left.map(getName)});
    },
    // Whether several can be in a room together: a single-player room is each user's own.
    isShared: (roomID: string): boolean =>
    {
        return roomID != "" && SinglePlayerModeConfigMap[roomID] == undefined;
    },
    // Whether they came into the admin's room a moment ago, the admin there already. Never another admin.
    isNewcomer: (entry: UserMonitorEntry, now: number): boolean =>
    {
        return !entry.isAdmin && now - entry.enteredAt < NEWCOMER_MS &&
            isLaterThan(entry, findOwn(userMonitorObservable.peek().thisRoom));
    },
    // How long someone has been in the game since they were listed, in milliseconds, all their visits together.
    getTimeSpent: ({present, lastActivityAt, spentMs, forgottenMs}: MonitoredUser, now: number): number =>
    {
        return forgottenMs + spentMs + (present ? now - lastActivityAt : 0);
    },
    // As "3m 9s", with a blank for each digit it is short of the longest, so that what stands after it keeps its place.
    formatStay: (stayMs: number): string =>
    {
        const seconds = Math.max(0, Math.floor(stayMs / 1000));
        const minutes = Math.floor(seconds / 60);
        const stay = (minutes > LONGEST_STAY_MINUTES) ? LONGEST_STAY : `${minutes}m ${seconds % 60}s`;
        return stay.padEnd(LONGEST_STAY.length);
    },
    // As wide as a stay and told as one is, but from an hour on as "3h 9m".
    formatTimeSpent: (spentMs: number): string =>
    {
        if (spentMs < HOUR_IN_MS)
            return UserMonitorUtil.formatStay(spentMs);
        const minutes = Math.floor(spentMs / MINUTE_IN_MS);
        return `${Math.floor(minutes / 60)}h ${minutes % 60}m`.padEnd(LONGEST_STAY.length);
    },
}

function findOwn(entries: UserMonitorEntry[]): UserMonitorEntry | undefined
{
    return entries.find(({userID}) => userID == App.getUser().id);
}

function isLaterThan(entry: UserMonitorEntry, own: UserMonitorEntry | undefined): boolean
{
    return own != undefined && entry.enteredAt > own.enteredAt;
}

// One person's one stay in a room.
function isSameVisit(a: UserMonitorEntry | undefined, b: UserMonitorEntry | undefined): boolean
{
    return a != undefined && b != undefined &&
        a.userID == b.userID && a.roomID == b.roomID && a.enteredAt == b.enteredAt;
}

function getName({userName}: UserMonitorEntry): string
{
    return userName;
}

export default UserMonitorUtil;
