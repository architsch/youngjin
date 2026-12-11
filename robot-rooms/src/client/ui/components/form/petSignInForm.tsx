import Spacer from "../basic/spacer";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import PetGenerationUtil from "../../util/petGenerationUtil";

export default function PetSignInForm()
{
    return <Form>
        <Text content="You must sign-in to get your own pet" size="lg"/>
        <Spacer size="sm"/>
        <Button id="petSignInButton" name="Sign In" size="md" color="green" shortcutKey="Enter"
            onClick={PetGenerationUtil.signIn}/>
    </Form>
}
