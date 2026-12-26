import Button from "../input/button";
import IconButton from "../input/iconButton";
import CopyIcon from "../../svg/icons/copyIcon";
import ClipboardUtil from "../../util/clipboardUtil";
import DoorDestinationUtil from "../../util/doorDestinationUtil";

// A room a door can lead to: its id, with the start of its description beside it, or under it on an upright screen.
export default function DestinationRoomRow({ roomID, roomDesc, selected, onSelect, onUnselect }: Props)
{
    // min-w-0 + wrap-break-word let long ids wrap instead of clipping or pushing the button out.
    return <div className="flex flex-row flex-wrap landscape:flex-nowrap items-center gap-1 portrait:gap-x-0.5 py-1 border-b border-gray-700 text-xs text-left">
        <IconButton icon={<CopyIcon/>} size="xs" onClick={() => void ClipboardUtil.copy(roomID, "room ID")}/>
        <div className="text-amber-300 min-w-0 wrap-break-word portrait:flex-1 landscape:w-44 landscape:shrink-0">
            {`ID: ${roomID}`}
        </div>
        <div className="text-gray-300 min-w-0 wrap-break-word portrait:order-last portrait:w-full portrait:pl-5.5 landscape:flex-1 landscape:ml-4">
            {roomDesc != undefined && `Desc: ${DoorDestinationUtil.shortenDesc(roomDesc)}`}
        </div>
        {/* As wide as each other, so that nothing moves as one takes the other's place. */}
        {selected
            ? <Button name="Unselect" size="xs" color="amber" additionalClassNames="shrink-0 min-w-18" onClick={onUnselect}/>
            : <Button name="Select" size="xs" color="green" additionalClassNames="shrink-0 min-w-18" onClick={onSelect}/>}
    </div>;
}

interface Props
{
    roomID: string;
    // Undefined where it isn't known, of which nothing is said.
    roomDesc: string | undefined;
    selected: boolean;
    onSelect: () => void;
    onUnselect: () => void;
}
