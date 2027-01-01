import { useEffect, useState } from "react";
import List from "../basic/list";
import Button from "../input/button";
import IconButton from "../input/iconButton";
import MagnifierIcon from "../../svg/icons/magnifierIcon";
import Form from "./form";
import BlacklistedUser from "../../../../shared/user/types/blacklistedUser";
import UserAPIClient from "../../../networking/client/userAPIClient";
import PopupUtil from "../../util/popupUtil";
import UserModerationUtil from "../../util/userModerationUtil";

// The users barred from the game, for an admin to add to and take from (see BlacklistUtil on the server).
export default function BlacklistForm()
{
    const [users, setUsers] = useState<BlacklistedUser[]>([]);
    const [selectedUserID, setSelectedUserID] = useState<string | null>(null);
    const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

    useEffect(() => {
        void UserAPIClient.getBlacklist().then(({status, data}) => {
            const loaded = status >= 200 && status < 300;
            if (loaded)
                setUsers(data.users);
            setStatus(loaded ? "loaded" : "failed");
        });
    }, []);

    const selectedUser = users.find(({userID}) => userID == selectedUserID);

    const removeSelectedUser = async () => {
        const remaining = await UserModerationUtil.removeFromBlacklist(selectedUser!);
        if (remaining != undefined)
            setUsers(remaining);
    };

    return <Form id="blacklistForm">
        <List<BlacklistedUser>
            items={users}
            getItemKey={({userID}) => userID}
            renderItem={({userID, userName}) => <div className="flex flex-row items-center gap-1.5 mb-1">
                <Button name="" size="sm" highlight={userID == selectedUserID}
                    additionalClassNames="grow min-w-0" onClick={() => setSelectedUserID(userID)}>
                    <span className="truncate">{userName}</span>
                </Button>
                <IconButton id={`blacklist.details.${userID}`} icon={<MagnifierIcon/>} size="xs"
                    onClick={() => PopupUtil.openPopup({popupType: "userDetails", params: {userID}})}/>
            </div>}
            loading={status == "loading"}
            emptyMessage={status == "failed" ? "The blacklist couldn't be loaded." : "Nobody is blacklisted."}
            additionalClassNames="max-h-64 min-h-10 w-full"
        />
        <div className="flex flex-row justify-center gap-2">
            <Button id="addBlacklistedUserButton" name="Add User" size="sm" color="green"
                onClick={() => PopupUtil.openPopup({popupType: "addToBlacklist", params: {onAdd: setUsers}})}/>
            <Button id="removeBlacklistedUserButton" name="Remove User" size="sm" color="red"
                disabled={selectedUser == undefined} onClick={removeSelectedUser}/>
        </div>
    </Form>;
}
