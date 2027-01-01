import Button from "../input/button";
import Text from "../basic/text";
import Form from "./form";
import DebugCommandMap from "../../../system/maps/debugCommandMap";
import DebugCommandsProps from "../../types/debugCommandsProps";
import PopupUtil from "../../util/popupUtil";

// The debug panel's commands, each of which can be put into its field (see DebugStats).
export default function DebugCommandsForm({onApply}: DebugCommandsProps)
{
    return <Form id="debugCommandsForm">
        {DebugCommandMap.getAvailable().map(({usage, explanation, getDefaultText}) =>
            <div key={usage} className="flex flex-row items-center gap-3">
                <div className="grow min-w-0">
                    <Text content={usage} size="sm" color="green" additionalClassNames="px-1.5 wrap-break-word"/>
                    <Text content={explanation} size="xs"/>
                </div>
                <Button name="Apply" size="sm" onClick={() => {
                    PopupUtil.closePopup();
                    onApply(getDefaultText?.() ?? usage);
                }}/>
            </div>)}
    </Form>;
}
