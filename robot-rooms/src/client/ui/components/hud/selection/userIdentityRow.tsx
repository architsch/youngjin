import App from "../../../../app";
import Button from "../../input/button";
import PopupUtil from "../../../util/popupUtil";
import SelectionToolRow from "./selectionToolRow";
import GameObject from "../../../../object/types/gameObject/gameObject";
import { UserTypeEnumMap } from "../../../../../shared/user/types/userType";

// Who a player is: their name, and for the user's own, signing in (a guest) or into another account (a member).
export default function UserIdentityRow({ player }: Props)
{
    const user = App.getUser();
    const own = player.isMine();
    const signedIn = user.userType != UserTypeEnumMap.Guest;

    return <SelectionToolRow>
        <div id="playerName" className="shrink-0 whitespace-nowrap text-base text-gray-100 select-none">
            {own ? "Your Name" : "Name"}: <span className="font-bold text-amber-300 text-shadow-md text-shadow-black">
                {own ? user.userName : player.params.sourceUserName}
            </span>
        </div>
        {own && <Button id="signInButton" name={signedIn ? "Change Account" : "Sign In"} size="md"
            additionalClassNames="shrink-0" onClick={() => PopupUtil.openPopup({popupType: "authPrompt"})}/>}
    </SelectionToolRow>;
}

interface Props
{
    player: GameObject;
}
