import { useEffect, useRef, useState } from "react";
import Text from "../basic/text";
import Button from "../input/button";
import TextInput from "../input/textInput";
import Form from "./form";
import AddToBlacklistProps from "../../types/addToBlacklistProps";
import PopupUtil from "../../util/popupUtil";
import UserModerationUtil from "../../util/userModerationUtil";

// Asks an admin whom to blacklist, by name. Closes once they are.
export default function AddToBlacklistForm({ onAdd }: AddToBlacklistProps)
{
    const [userName, setUserName] = useState<string>("");
    const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
    useEffect(() => fieldRef.current?.focus(), []);

    const add = async () => {
        const name = userName.trim();
        const users = (name.length > 0) ? await UserModerationUtil.addToBlacklist(name) : undefined;
        if (users == undefined)
            return;
        onAdd(users);
        PopupUtil.closePopup();
    };

    return <Form id="addToBlacklistForm">
        <Text size="sm" content="Name of the user to blacklist:"/>
        <TextInput id="blacklistUserNameInput" size="sm" placeholder="User Name" currValue={userName}
            setTextInput={setUserName} onEnter={add} fieldRef={fieldRef} additionalClassNames="w-full"/>
        <Button id="confirmBlacklistButton" name="Add" size="sm" color="green" onClick={add}/>
    </Form>;
}
