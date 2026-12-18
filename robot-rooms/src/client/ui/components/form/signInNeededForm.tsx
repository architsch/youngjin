import Spacer from "../basic/spacer";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import SignInNeededProps from "../../types/signInNeededProps";
import PopupUtil from "../../util/popupUtil";

// Told to a guest who asks for what only a signed-in user can have (a pet, a home), with the way to sign in.
export default function SignInNeededForm({message}: SignInNeededProps)
{
    return <Form>
        <Text content={message} size="lg"/>
        <Spacer size="sm"/>
        <Button id="signInNeededButton" name="Sign In" size="md" color="green" shortcutKey="Enter"
            onClick={() => PopupUtil.replacePopup({popupType: "authPrompt"})}/>
    </Form>
}
