import { ReactNode } from "react";
import Text from "../../basic/text";
import IconButton from "../../input/iconButton";
import MagnifierIcon from "../../../svg/icons/magnifierIcon";

// A settings row entry: name over a toggle that raises or lowers its panel (see ScrollPanel); lit
// while open. The name takes a line per word, keeping the row narrow, centered in the row's height.
export default function SubPanelSection({ title, buttonId, open, onToggle, icon = <MagnifierIcon/> }: Props)
{
    return <div className="flex flex-col items-center gap-1 shrink-0">
        <Text content={title} size="sm" align="center" additionalClassNames="w-min p-0 my-auto"/>
        <IconButton id={buttonId} icon={icon} size="sm" highlight={open} onClick={onToggle}/>
    </div>;
}

interface Props
{
    title: string; // the setting's name
    buttonId: string; // DOM element id of the toggle — what the panel it raises hangs from
    open: boolean; // whether the panel this raises is up
    onToggle: () => void;
    icon?: ReactNode; // the toggle's drawing (a magnifier unless given)
}
