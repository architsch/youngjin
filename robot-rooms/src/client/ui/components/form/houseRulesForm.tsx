import Spacer from "../basic/spacer";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import HouseRulesUtil from "../../util/houseRulesUtil";

// The terms of service (in the site's templates) and what agents are told of manners (see AgentMcpUtil) say the same.
export default function HouseRulesForm()
{
    return <Form>
        <Text content="Any offensive behavior, in what you say or build, can get you removed without further warning." size="md"
            align="center" additionalClassNames="max-w-md"/>
        <Text content="This includes profanity, obscenity, and political or religious provocation." size="md"
            align="center" additionalClassNames="max-w-md"/>
        <Spacer size="sm"/>
        <Button id="houseRulesOkButton" name="OK" size="md" color="green" shortcutKey="Enter" onClick={HouseRulesUtil.accept}/>
    </Form>
}
