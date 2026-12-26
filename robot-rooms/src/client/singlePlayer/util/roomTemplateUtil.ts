import ClientRoomFileUtil from "../../system/util/clientRoomFileUtil";
import RoomPreviewUtil from "../../graphics/preview/util/roomPreviewUtil";
import PopupUtil from "../../ui/util/popupUtil";
import RoomEditorUtil from "./roomEditorUtil";
import RoomGenerationParams from "../../../shared/room/types/roomGenerationParams";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import RoomGenerationUtil from "../../../shared/room/util/roomGenerationUtil";
import { ROOM_EDITOR_SINGLE_PLAYER_MODE } from "../../../shared/system/sharedConstants";

// As for a room file's picture (see LocalRoomFileUtil): an overview needs no finer, and is cheaper for it.
const PREVIEW_PIXEL_RATIO = 1;

// The new room the room editor opens on: generated on this page, from what its user has set (see RoomTemplateForm).
// What is shown and what is opened are both read from the same bytes.
const RoomTemplateUtil =
{
    // The picture of the room the params make, as large as fits in the given size, in CSS pixels. Null if it can't be
    // drawn.
    drawPreview: async (params: RoomGenerationParams, maxWidth: number, maxHeight: number): Promise<ImageData | null> =>
    {
        try
        {
            const roomFile = ClientRoomFileUtil.decode(makeFileBytes(params), ROOM_EDITOR_SINGLE_PLAYER_MODE);
            return await RoomPreviewUtil.render(roomFile, maxWidth, maxHeight, PREVIEW_PIXEL_RATIO);
        }
        catch (err)
        {
            console.error("Failed to draw the room template's preview.", err);
            return null;
        }
    },
    // Enters the room editor on that room, and closes the popup it was asked for in, which stays where it can't be
    // entered now.
    generate: (params: RoomGenerationParams): void =>
    {
        RoomEditorUtil.askBeforeLeaving(() => {
            if (RoomEditorUtil.openRoomFile(makeFileBytes(params)))
                PopupUtil.closePopup();
        });
    },
}

function makeFileBytes(params: RoomGenerationParams): Uint8Array
{
    return new Uint8Array(ClientRoomFileUtil.encodePlain(RoomGenerationUtil.generateRoom(
        ROOM_EDITOR_SINGLE_PLAYER_MODE, RoomTypeEnumMap.SinglePlayer, "", "", params)));
}

export default RoomTemplateUtil;
