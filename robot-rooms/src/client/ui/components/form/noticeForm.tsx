import Spacer from "../basic/spacer";
import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import NoticeProps from "../../types/noticeProps";
import PopupUtil from "../../util/popupUtil";

// Tells the user something that asks for no answer (e.g. why what they pressed did nothing).
export default function NoticeForm({message}: NoticeProps)
{
    return <Form id="noticeForm">
        <Text content={message} size="lg" align="center" additionalClassNames="max-w-md"/>
        <Spacer size="sm"/>
        <Button name="OK" size="md" color="green" shortcutKey="Enter" onClick={PopupUtil.closePopup}/>
    </Form>
}
