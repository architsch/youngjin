import App from "../../app";
import ClientObjectManager from "../../object/clientObjectManager";
import ClientVoxelManager from "../../voxel/clientVoxelManager";
import RoomLightingUtil from "../../graphics/light/util/roomLightingUtil";
import Room from "../../../shared/room/types/room";
import RoomChangedSignal from "../../../shared/room/types/roomChangedSignal";
import RoomRuntimeMemory from "../../../shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import VoxelGrid from "../../../shared/voxel/types/voxelGrid";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import PetObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/petObjectTypeConfig";
import { roomPrefsChangedObservable } from "../../../shared/system/sharedObservables";
import { roomResumedObservable } from "../clientObservables";

const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);

// The room on screen, kept through a dropped connection while the server kept the user's player in it (see
// SeatHoldUtil), is brought up to date with the room as the server sends it, rather than loaded anew: nobody sees the
// player leave, the user stays where they were, and their pets go on as they were.
const RoomResumeUtil =
{
    // Only the same multiplayer room, sent as kept by a server of the page's own build, in the stored formats the page
    // reads as they are, and drawn from the same texture pack. A server running a build the page wasn't made from (a
    // deployment it slept through) sends a room to load anew, and the page reloads onto that build (see VersionSyncUtil).
    canResume: (shown: Room | undefined, signal: RoomChangedSignal, pageBuild: string): boolean =>
    {
        const sent = signal.roomRuntimeMemory.room;
        return signal.resumed && signal.build == pageBuild && shown != undefined && shown.id == sent.id
            && sent.roomType != RoomTypeEnumMap.SinglePlayer && shown.texturePackPath == sent.texturePackPath
            && sent.voxelGrid.sourceFormatVersion == VoxelGrid.latestFormatVersion;
    },
    resume: async (shown: Room, sent: RoomRuntimeMemory): Promise<void> =>
    {
        const room = sent.room;
        shown.roomName = room.roomName;
        shown.ownerUserID = room.ownerUserID;
        shown.ownerUserName = room.ownerUserName;
        shown.roomDesc = room.roomDesc;
        if (shown.prefs != room.prefs && RoomLightingUtil.applyIncoming(room.prefs))
            roomPrefsChangedObservable.set(shown.id);
        ClientVoxelManager.takeGrid(shown, room.voxelGrid);
        await ClientObjectManager.resync(shown, room.objectById, isPlayedHere);
        roomResumedObservable.set(shown.id);
    },
}

// The user's own pets, which their page plays (see PetDriverUtil), and tells the server of as it goes.
function isPlayedHere(obj: AddObjectSignal): boolean
{
    return obj.objectTypeIndex == PET_TYPE_INDEX && obj.sourceUserID == App.getUser().id;
}

export default RoomResumeUtil;
