import { useCallback, useEffect, useState } from "react";
import App from "../../../app";
import StringUtil from "../../../../shared/math/util/stringUtil";
import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import VolumeObjectTypeConfig from "../../../../shared/object/types/objectTypeConfig/volumeObjectTypeConfig";
import RoomVolume from "../../../../shared/room/types/roomVolume";
import RestrictedZoneUtil from "../../../../shared/voxel/util/restrictedZoneUtil";
import { OBJECT_NAME_MAX_LENGTH } from "../../../../shared/system/sharedConstants";
import { restrictedZonesChangedObservable } from "../../../../shared/system/sharedObservables";
import { notificationMessageObservable } from "../../../system/clientObservables";
import ZoneGridItem from "../../types/zoneGridItem";
import RestrictedZonePlanUtil from "../../util/restrictedZonePlanUtil";
import IconButton from "../input/iconButton";
import StoredTextInput from "../input/storedTextInput";
import TooltipButton from "../input/tooltipButton";
import PlusIcon from "../../svg/icons/plusIcon";
import TrashIcon from "../../svg/icons/trashIcon";
import ZoneGrid from "../input/zoneGrid";
import ScrollPanel from "./scrollPanel";

// Restricted zone plan panel (see CustomizeRoomPanel, @docs/gameplay/restricted_zone.md).
export default function RestrictedZonesPanel({ anchorElementId, onClose }: Props)
{
    const room = App.getCurrentRoom();

    // By its object's id (see RestrictedZoneUtil), so a zone somebody else took away leaves nothing selected.
    const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);

    // The zones live in the room, so this counter forces a re-read when one changes.
    const [, setEditCount] = useState(0);
    useEffect(() => {
        restrictedZonesChangedObservable.addListener("restrictedZonesPanel",
            () => setEditCount(n => n + 1));
        return () => restrictedZonesChangedObservable.removeListener("restrictedZonesPanel");
    }, []);

    const zones = room ? RestrictedZoneUtil.getZones(room) : [];
    const selected = zones.find(zone => zone.objectId == selectedObjectId);

    const addZone = useCallback(async () => {
        if (!room)
            return;
        const objectId = await RestrictedZonePlanUtil.addZone(room);
        if (objectId == null)
            notificationMessageObservable.set(FAILURE_MESSAGE);
        else
            setSelectedObjectId(objectId);
    }, [room]);

    const removeZone = useCallback(async () => {
        if (!room || selectedObjectId == null)
            return;
        if (!await RestrictedZonePlanUtil.removeZone(room, selectedObjectId))
            notificationMessageObservable.set(FAILURE_MESSAGE);
    }, [room, selectedObjectId]);

    const setZoneBlocks = useCallback(async (objectId: string, blocks: RoomVolume) => {
        if (!room || !await RestrictedZonePlanUtil.setZoneBlocks(room, objectId, blocks))
            notificationMessageObservable.set(FAILURE_MESSAGE);
    }, [room]);

    return <ScrollPanel id="restrictedZonesOptions" anchorElementId={anchorElementId} onClose={onClose} size="lg">
        <div className="flex flex-col items-center gap-1 shrink-0">
            <TooltipButton id="restrictedZonesTooltipButton"
                text="Only you can edit things that are in the Restricted Zones. Zones with the same name make up a home, which whoever rents it can edit too."/>
            <IconButton id="addRestrictedZoneButton" icon={<PlusIcon/>} size="sm" color="green"
                disabled={!room || !RestrictedZonePlanUtil.canAddZone(room)} onClick={addZone}/>
            <IconButton id="removeRestrictedZoneButton" icon={<TrashIcon/>} size="sm" color="red"
                disabled={selected == undefined} onClick={removeZone}/>
        </div>
        <div className="flex flex-col gap-1 shrink-0 self-center">
            {/* The selected zone's name. Its place is kept while none is, so that the plan stays still under a press. */}
            <div className="h-7">
                {room && selected && <StoredTextInput
                    key={selected.objectId}
                    id="restrictedZoneNameInput"
                    placeholder="Zone name"
                    getStoredText={() => VolumeObjectTypeConfig.util.getName(selected)}
                    saveText={name => void RestrictedZonePlanUtil.setZoneName(room, selected.objectId, name)}
                    filterTextInput={rawText => StringUtil.truncateByCodePoints(rawText, OBJECT_NAME_MAX_LENGTH)}
                    additionalClassNames="w-full"
                />}
            </div>
            <ZoneGrid
                zones={zones.map(toGridItem)}
                selectedZoneId={selected?.objectId ?? null}
                onSelect={setSelectedObjectId}
                onCommit={setZoneBlocks}
            />
        </div>
    </ScrollPanel>;
}

const FAILURE_MESSAGE = "Failed to update the restricted zones.";

// A zone on the plan: red, or green with its name across it once it has one.
function toGridItem(zone: AddObjectSignal): ZoneGridItem
{
    const name = VolumeObjectTypeConfig.util.getName(zone);
    return {id: zone.objectId, blocks: VolumeObjectTypeConfig.util.getRoomVolume(zone.transform), name,
        color: (name.length > 0) ? "green" : "red"};
}

interface Props
{
    anchorElementId: string; // DOM element id of the toggle the panel hangs from (see ScrollPanel)
    onClose: () => void;
}
