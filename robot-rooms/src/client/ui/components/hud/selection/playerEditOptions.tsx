import CustomizePlayerPanel from "../../panel/customizePlayerPanel";
import EditOptionsProps from "../../../types/editOptionsProps";
import UserIdentityRow from "./userIdentityRow";

// Tools for a player's character. The user's own: who they are, and its looks (an NPC's are NpcEditOptions). Anyone
// else's: only who they are.
export default function PlayerEditOptions(props: EditOptionsProps)
{
    const player = props.selection.gameObject;

    // Full width, so the row can scroll horizontally instead of growing.
    return <div className="flex flex-col gap-1 w-full">
        <UserIdentityRow player={player}/>
        {player.isMine() && <CustomizePlayerPanel gameObject={player} shapesLocked={true}/>}
    </div>;
}
