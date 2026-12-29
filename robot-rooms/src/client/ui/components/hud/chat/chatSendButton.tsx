import { useEffect } from "react";
import Button from "../../input/button";
import FTUEUtil from "../../../util/ftueUtil";
import FTUEHintUtil from "../../../util/ftueHintUtil";
import { FTUEElementCodeEnumMap } from "../../../../../shared/user/types/ftueElementCode";

let cachedTextInput = "";

// sendMessage: tells whether it sent a line.
export default function ChatSendButton({textInput, sendMessage}
    : {textInput: string, sendMessage: (str: string) => boolean})
{
    cachedTextInput = textInput;

    const keyResponse = (ev: KeyboardEvent) => {
        // Ignore Enter during IME composition.
        if (ev.key == "Enter" && !ev.isComposing && cachedTextInput.trim().length > 0)
        {
            ev.preventDefault();
            if (sendMessage(cachedTextInput))
                FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.SendByEnterKey);
        }
    };

    useEffect(() => {
        addEventListener("keydown", keyResponse);
        return () => {
            removeEventListener("keydown", keyResponse);
        }
    }, []);

    const onClick = () => {
        if (sendMessage(textInput))
            FTUEHintUtil.noteSentByButton();
    };

    // Standard button; on narrow screens the text field (min-w-0) shrinks instead of the button. Pictured in messages by
    // a hand-made copy (see ScreenControlPicture): a new look goes there too.
    return <Button
        id="chatSendButton"
        name="Send"
        color="green"
        onClick={onClick}
        additionalClassNames="flex-1 m-1"
    />;
}
