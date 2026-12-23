import { useState } from "react";
import Spacer from "../basic/spacer";
import Text from "../basic/text";
import Button from "../input/button";
import Checkbox from "../input/checkbox";
import Form from "./form";
import KickOutProps from "../../types/kickOutProps";
import useConfirmArming from "../../util/confirmArming";
import PopupUtil from "../../util/popupUtil";
import UserModerationUtil from "../../util/userModerationUtil";
import { KICK_OUT_ARMING_DELAY_MS } from "../../../system/clientConstants";

// What pressing another player's Kick Out asks an admin. Closes once they are out.
export default function KickOutForm({ userID, userName }: KickOutProps)
{
    const [blacklisting, setBlacklisting] = useState<boolean>(false);
    const armed = useConfirmArming(KICK_OUT_ARMING_DELAY_MS);

    const kickOut = async () => {
        if (armed() && await UserModerationUtil.kickOut(userID, userName, blacklisting))
            PopupUtil.closePopup();
    };

    return <Form id="kickOutForm">
        <Text size="lg" align="center" content={`Do you really want to kick out ${userName}?`}
            additionalClassNames="wrap-anywhere"/>
        <Spacer size="sm"/>
        <Checkbox id="addToBlacklistCheckbox" label="Add to the blacklist" labelPosition="left"
            checked={blacklisting} onChange={setBlacklisting} additionalClassNames="self-center"/>
        <Spacer size="sm"/>
        <Button id="confirmKickOutButton" name="Kick Out" size="md" color="red" onClick={kickOut}/>
    </Form>;
}
