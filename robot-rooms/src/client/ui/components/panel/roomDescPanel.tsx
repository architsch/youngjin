import { useState } from "react";
import StringUtil from "../../../../shared/math/util/stringUtil";
import { RoomMark } from "../../../../shared/room/types/roomMark";
import RoomDescUtil, { ROOM_MARK_WORDS } from "../../../../shared/room/util/roomDescUtil";
import { ROOM_DESC_MAX_LENGTH } from "../../../../shared/system/sharedConstants";
import RoomDescEditUtil from "../../util/roomDescEditUtil";
import Text from "../basic/text";
import TextInput from "../input/textInput";
import TooltipButton from "../input/tooltipButton";
import ScrollPanel from "./scrollPanel";

// What the room is, in an admin's words (see CustomizeRoomPanel, RoomDescUtil), with what those words mark it as. Each
// change is saved as it is made.
export default function RoomDescPanel({ anchorElementId, onClose }: Props)
{
    // The field's own text, as the stored one is trimmed.
    const [text, setText] = useState(RoomDescEditUtil.getRoomDesc);
    const mark = RoomDescUtil.getMark(text);

    return <ScrollPanel id="roomDescOptions" anchorElementId={anchorElementId} onClose={onClose} size="lg">
        <TooltipButton id="roomDescTooltipButton" additionalClassNames="self-center"
            text={`This tells the NPCs and pets what this room is. Include the words "${ROOM_MARK_WORDS.mainHub}", "${ROOM_MARK_WORDS.guestRoom}" or "${ROOM_MARK_WORDS.apartmentRoom}" to mark the room as one.`}/>
        <div className="flex flex-col gap-1 shrink-0 self-center">
            <TextInput
                id="roomDescInput"
                size="sm"
                placeholder="Room description"
                currValue={text}
                filterTextInput={(rawText: string) => StringUtil.truncateByCodePoints(rawText, ROOM_DESC_MAX_LENGTH)}
                setTextInput={(newText: string) => {
                    RoomDescEditUtil.setRoomDesc(newText);
                    setText(newText);
                }}
                maxVisibleLines={4}
                additionalClassNames="w-56"
            />
            <Text content={`Marked as: ${(mark != undefined) ? MARK_LABELS[mark] : "Other"}`} size="sm"/>
        </div>
    </ScrollPanel>;
}

const MARK_LABELS: {[mark in RoomMark]: string} = {mainHub: "Main Hub", guestRoom: "Guest Room",
    apartmentRoom: "Apartment Room"};

interface Props
{
    anchorElementId: string; // DOM element id of the toggle the panel hangs from (see ScrollPanel)
    onClose: () => void;
}
