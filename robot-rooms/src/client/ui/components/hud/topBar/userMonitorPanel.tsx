import { useEffect, useState } from "react";
import UserMonitorSection from "./userMonitorSection";
import UserMonitorTooltip from "./userMonitorTooltip";
import UserMonitorState from "../../../types/userMonitorState";
import ServerClockUtil from "../../../../system/util/serverClockUtil";
import UserMonitorSelectionUtil from "../../../../system/util/userMonitorSelectionUtil";
import UserMonitorUtil from "../../../../system/util/userMonitorUtil";
import { objectSelectionObservable, roomVisitorsObservable,
    userMonitorObservable } from "../../../../system/clientObservables";
import { HOUR_IN_MS, MAX_VISITORS_KEPT, VISITOR_KEPT_MS } from "../../../../../shared/system/sharedConstants";

// Often enough that no second of a stay is seen skipped.
const REFRESH_MS = 250;

const HOURS_KEPT = VISITOR_KEPT_MS / HOUR_IN_MS;
const THIS_ROOM_EXPLANATION = [
    "Who is in your room now.",
    "Time: since they came in.",
    "Sorted: newest on top.",
    "Kept: until they leave.",
].join("\n");
const OTHER_ROOMS_EXPLANATION = [
    "Who is in the game now, but not in your room.",
    "Sorted: newest in their room on top.",
    "Kept: until they exit or come to your room.",
].join("\n");
const RECENT_VISITORS_EXPLANATION = [
    `Who was in the game in the last ${HOURS_KEPT} hours (longer while this page is open).`,
    "Time: total in the game since they were added.",
    "Sorted: by last activity.",
    `Kept: ${MAX_VISITORS_KEPT} at most, until the server restarts.`,
].join("\n");

// Who is in the admin's room, over who is anywhere else in the game (see UserMonitorUtil), where the mouse has the room
// of each told, over all of them together with who has left the game of late. Its outline pulses as someone who is no
// admin comes into the admin's room.
export default function UserMonitorPanel()
{
    const [{thisRoom, otherRooms, recentVisitors}, setState] = useState<UserMonitorState>(userMonitorObservable.peek());
    const [selectedUserID, setSelectedUserID] = useState<string | undefined>(UserMonitorSelectionUtil.getSelectedUserID());
    const [now, setNow] = useState<number>(ServerClockUtil.now());
    // Which alarm the outline is pulsing for, counted from 1; 0 while it is still.
    const [alarm, setAlarm] = useState<number>(0);

    useEffect(() => {
        userMonitorObservable.addListener("ui.userMonitorPanel", setState);
        roomVisitorsObservable.addListener("ui.userMonitorPanel", ({joined}) => {
            if (joined.length > 0)
                setAlarm(prev => prev + 1);
        });
        objectSelectionObservable.addListener("ui.userMonitorPanel",
            () => setSelectedUserID(UserMonitorSelectionUtil.getSelectedUserID()));
        const interval = setInterval(() => setNow(ServerClockUtil.now()), REFRESH_MS);
        return () => {
            userMonitorObservable.removeListener("ui.userMonitorPanel");
            roomVisitorsObservable.removeListener("ui.userMonitorPanel");
            objectSelectionObservable.removeListener("ui.userMonitorPanel");
            clearInterval(interval);
        };
    }, []);

    const shared = {thisRoom, selectedUserID, now};
    return <div id="userMonitor" className="absolute top-full left-0 w-max max-w-[calc(100vw-1rem)] px-2 py-1.5 rounded-md bg-black/50 text-shadow-2xs text-shadow-black pointer-events-auto">
        <UserMonitorSection id="usersInThisRoom" title={`This Room (${thisRoom.length})`}
            titleColorClassName="text-fuchsia-400" explanation={THIS_ROOM_EXPLANATION} entries={thisRoom}
            describeTime={({enteredAt}) => UserMonitorUtil.formatStay(now - enteredAt)} {...shared}/>
        <hr className="my-1.5 border-gray-400"/>
        <UserMonitorSection id="usersInOtherRooms" title={`Other Rooms (${otherRooms.length})`}
            titleColorClassName="text-cyan-400" explanation={OTHER_ROOMS_EXPLANATION} entries={otherRooms} {...shared}/>
        <hr className="my-1.5 border-gray-400"/>
        <UserMonitorSection id="recentVisitors" title="Recent Visitors:"
            titleColorClassName="text-[#c9833f]" explanation={RECENT_VISITORS_EXPLANATION} entries={recentVisitors}
            describeTime={user => UserMonitorUtil.formatTimeSpent(UserMonitorUtil.getTimeSpent(user, now))}
            {...shared}/>
        <UserMonitorTooltip listElementId="usersInOtherRooms" entries={otherRooms}/>
        {alarm > 0 && <div key={alarm} onAnimationEnd={() => setAlarm(0)}
            className="absolute inset-0 rounded-md border-2 border-red-500 shadow-[0_0_14px_4px_rgba(255,40,40,0.9),inset_0_0_10px_1px_rgba(255,40,40,0.6)] opacity-0 animate-alarm-outline pointer-events-none"/>}
    </div>;
}
