import App from "../../../../app";
import Button from "../../input/button";
import PopupUtil from "../../../util/popupUtil";
import SelectionToolRow from "./selectionToolRow";
import GameObject from "../../../../object/types/gameObject/gameObject";
import { UserTypeEnumMap } from "../../../../../shared/user/types/userType";
import RoomValidationUtil from "../../../../../shared/room/util/roomValidationUtil";

// Who a player is: their name, and for the user's own, signing in (a guest) or into another account (a member). An admin
// can also look into anyone else, kick them out of the game, and see to the blacklist.
export default function UserIdentityRow({ player }: Props)
{
    const user = App.getUser();
    const own = player.isMine();
    const signedIn = user.userType != UserTypeEnumMap.Guest;
    const {sourceUserID, sourceUserName} = player.params;

    return <SelectionToolRow>
        <div id="playerName" className="shrink-0 whitespace-nowrap text-base text-gray-100 select-none">
            {own ? "Your Name" : "Name"}: <span className="font-bold text-amber-300 text-shadow-md text-shadow-black">
                {own ? user.userName : sourceUserName}
            </span>
        </div>
        {own && <Button id="signInButton" name={signedIn ? "Change Account" : "Sign In"} size="sm"
            additionalClassNames="shrink-0 font-semibold" onClick={() => PopupUtil.openPopup({popupType: "authPrompt"})}/>}
        {!own && RoomValidationUtil.userIsAdmin(user) && <>
            <Button id="userDetailsButton" name="Details" size="sm" additionalClassNames="shrink-0 font-semibold"
                onClick={() => PopupUtil.openPopup({popupType: "userDetails", params: {userID: sourceUserID}})}/>
            <Button id="kickOutButton" name="Kick Out" size="sm" color="red" additionalClassNames="shrink-0 font-semibold"
                onClick={() => PopupUtil.openPopup({popupType: "kickOut",
                    params: {userID: sourceUserID, userName: sourceUserName}})}/>
            <Button id="blacklistButton" name="Blacklist" size="sm" additionalClassNames="shrink-0 font-semibold"
                onClick={() => PopupUtil.openPopup({popupType: "blacklist"})}/>
        </>}
    </SelectionToolRow>;
}

interface Props
{
    player: GameObject;
}
