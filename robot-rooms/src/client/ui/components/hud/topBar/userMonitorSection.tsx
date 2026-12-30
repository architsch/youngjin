import List from "../../basic/list";
import UserMonitorRow from "./userMonitorRow";
import UserMonitorEntry from "../../../../../shared/user/types/userMonitorEntry";

// One of the user monitor's lists, which scrolls under its title once it is too long.
export default function UserMonitorSection({ id, title, titleColorClassName, entries, inThisRoom, selectedUserID,
    now }: Props)
{
    return <div id={id} className="flex flex-col max-h-[30vh] supports-[height:100dvh]:max-h-[30dvh]">
        <div className={`shrink-0 text-sm font-bold ${titleColorClassName}`}>{title} ({entries.length})</div>
        <List<UserMonitorEntry>
            items={entries}
            getItemKey={({userID}) => userID}
            renderItem={entry => <UserMonitorRow entry={entry} inThisRoom={inThisRoom}
                selected={entry.userID === selectedUserID} now={now}/>}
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
    // Whether the list is of the admin's own room.
    inThisRoom: boolean;
    // Whose character is selected there, if anyone's.
    selectedUserID?: string;
    // By the server's clock.
    now: number;
}
