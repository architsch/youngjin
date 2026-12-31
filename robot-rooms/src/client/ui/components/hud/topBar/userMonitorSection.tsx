import List from "../../basic/list";
import UserMonitorRow from "./userMonitorRow";
import UserMonitorEntry from "../../../../../shared/user/types/userMonitorEntry";

// One of the user monitor's three lists, which scrolls under its title once it is longer than its share of the screen:
// a third of what the top bar, the chat bar and the monitor's own margins leave.
export default function UserMonitorSection({ id, title, titleColorClassName, entries, thisRoom, showsStay = false,
    selectedUserID, now }: Props)
{
    return <div id={id} className="flex flex-col max-h-[calc((100vh-11rem)/3)] supports-[height:100dvh]:max-h-[calc((100dvh-11rem)/3)]">
        <div className={`shrink-0 text-sm font-bold ${titleColorClassName}`}>{title}</div>
        <List<UserMonitorEntry>
            items={entries}
            getItemKey={({userID}) => userID}
            renderItem={entry => <UserMonitorRow sectionId={id} entry={entry} inThisRoom={thisRoom.includes(entry)}
                showsStay={showsStay} selected={entry.userID === selectedUserID} now={now}/>}
            additionalClassNames="min-h-0"
        />
    </div>;
}

interface Props
{
    id: string;
    title: string;
    titleColorClassName: string;
    entries: UserMonitorEntry[];
    // Those in the admin's own room.
    thisRoom: UserMonitorEntry[];
    // Whether each is listed with how long they have been in their room.
    showsStay?: boolean;
    // Whose character is selected, if anyone's.
    selectedUserID?: string;
    // By the server's clock.
    now: number;
}
