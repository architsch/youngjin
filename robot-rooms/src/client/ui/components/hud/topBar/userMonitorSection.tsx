import List from "../../basic/list";
import TooltipButton from "../../input/tooltipButton";
import UserMonitorRow from "./userMonitorRow";
import MonitoredUser from "../../../types/monitoredUser";

// One of the user monitor's three lists, which scrolls under its title once it is longer than its share of the screen:
// a third of what the top bar, the chat bar and the monitor's own margins leave.
export default function UserMonitorSection({ id, title, titleColorClassName, explanation, entries, thisRoom, describeTime,
    selectedUserID, now }: Props)
{
    return <div id={id} className="flex flex-col max-h-[calc((100vh-11rem)/3)] supports-[height:100dvh]:max-h-[calc((100dvh-11rem)/3)]">
        <div className="flex flex-row items-center gap-1.5 shrink-0">
            {/* Around it, a finger hits it too. */}
            <TooltipButton id={`${id}TooltipButton`} text={explanation} size="xs"
                additionalClassNames="relative pointer-coarse:before:absolute pointer-coarse:before:-inset-2"/>
            <div className={`text-sm font-bold ${titleColorClassName}`}>{title}</div>
        </div>
        <List<MonitoredUser>
            items={entries}
            getItemKey={({userID}) => userID}
            renderItem={entry => <UserMonitorRow sectionId={id} entry={entry} inThisRoom={thisRoom.includes(entry)}
                time={describeTime?.(entry)} selected={entry.userID === selectedUserID} now={now}/>}
            additionalClassNames="min-h-0"
        />
    </div>;
}

interface Props
{
    id: string;
    title: string;
    titleColorClassName: string;
    // What a "?" beside the title says of the list.
    explanation: string;
    entries: MonitoredUser[];
    // Those in the admin's own room.
    thisRoom: MonitoredUser[];
    // The time each is listed with, if any, in words of one width (see UserMonitorUtil).
    describeTime?: (entry: MonitoredUser) => string;
    // Whose character is selected, if anyone's.
    selectedUserID?: string;
    // By the server's clock.
    now: number;
}
