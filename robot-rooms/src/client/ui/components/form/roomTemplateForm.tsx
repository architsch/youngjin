import { useEffect, useRef, useState } from "react";
import RoomGenerationParams from "../../../../shared/room/types/roomGenerationParams";
import RoomVolume from "../../../../shared/room/types/roomVolume";
import RoomGenerationUtil from "../../../../shared/room/util/roomGenerationUtil";
import RoomTemplateUtil from "../../../singlePlayer/util/roomTemplateUtil";
import PlusIcon from "../../svg/icons/plusIcon";
import TrashIcon from "../../svg/icons/trashIcon";
import ZoneGridItem from "../../types/zoneGridItem";
import ZonePlanUtil from "../../util/zonePlanUtil";
import ImageDataCanvas from "../basic/imageDataCanvas";
import Text from "../basic/text";
import Button from "../input/button";
import Checkbox from "../input/checkbox";
import IconButton from "../input/iconButton";
import ZoneGrid from "../input/zoneGrid";
import Form from "./form";

// Keeps the picture off the shaded edge of the well it is shown in.
const PICTURE_MARGIN_PX = 4;

// What a new room for the room editor is generated from, set over a picture of the room it makes (see RoomTemplateUtil).
export default function RoomTemplateForm()
{
    const viewportRef = useRef<HTMLDivElement>(null);
    const [params, setParams] = useState<RoomGenerationParams>(RoomGenerationUtil.getDefaultParams);
    // Undefined until the first picture is drawn, null where it can't be.
    const [picture, setPicture] = useState<ImageData | null>();
    // A filled zone goes by its place among them.
    const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

    useEffect(() => {
        // A picture still being drawn as the params change again shows a room that is no longer the one asked for.
        let outdated = false;
        const {clientWidth, clientHeight} = viewportRef.current!;
        const margins = 2 * PICTURE_MARGIN_PX;
        void RoomTemplateUtil.drawPreview(params, clientWidth - margins, clientHeight - margins).then(drawn => {
            if (!outdated)
                setPicture(drawn);
        });
        return () => { outdated = true; };
    }, [params]);

    const {filledZones, hasStoreyFloor, hasCeiling} = params;
    const zones = filledZones.map((blocks, i): ZoneGridItem => ({id: String(i), blocks, name: "", color: "gray"}));
    const setFilledZones = (filledZones: RoomVolume[]) => setParams({...params, filledZones});

    const addZone = () => {
        setFilledZones([...filledZones, ZonePlanUtil.makeNewZoneBlocks()]);
        setSelectedZoneId(String(filledZones.length));
    };

    const removeZone = () => {
        setFilledZones(zones.filter(zone => zone.id != selectedZoneId).map(zone => zone.blocks));
        setSelectedZoneId(null);
    };

    const setZoneBlocks = (zoneId: string, blocks: RoomVolume) =>
        setFilledZones(zones.map(zone => (zone.id == zoneId) ? blocks : zone.blocks));

    return <Form id="roomTemplateForm">
        <div className="flex flex-col md:flex-row gap-4">
            {/* The picture is made to fit its frame, so it is laid out of the flow, where it can't stretch it. */}
            <div ref={viewportRef} id="roomTemplatePreview" className="relative w-full aspect-square rounded-md bg-gray-800
                yj-surface-concave md:w-[min(40vw,560px)] md:aspect-auto">
                {picture && <ImageDataCanvas image={picture} additionalClassNames="absolute inset-0 m-auto max-w-full max-h-full"/>}
                {picture === null && <Text content="The preview can't be drawn." size="sm"/>}
            </div>
            <div className="flex flex-col gap-2 md:shrink-0">
                <div className="flex flex-row items-center gap-1">
                    <Text content="Filled Zones" size="sm" additionalClassNames="mr-auto"/>
                    <IconButton id="addFilledZoneButton" icon={<PlusIcon/>} size="sm" color="green" onClick={addZone}/>
                    <IconButton id="removeFilledZoneButton" icon={<TrashIcon/>} size="sm" color="red"
                        disabled={selectedZoneId == null} onClick={removeZone}/>
                </div>
                <ZoneGrid
                    zones={zones}
                    selectedZoneId={selectedZoneId}
                    fitted={true}
                    onSelect={setSelectedZoneId}
                    onCommit={setZoneBlocks}
                />
                <Checkbox id="storeyFloorCheckbox" label="Floor between 1st and 2nd storeys" size="sm" labelPosition="left"
                    checked={hasStoreyFloor} onChange={hasStoreyFloor => setParams({...params, hasStoreyFloor})}
                    additionalClassNames="justify-between"/>
                <Checkbox id="topmostCeilingCheckbox" label="Topmost ceiling" size="sm" labelPosition="left"
                    checked={hasCeiling} onChange={hasCeiling => setParams({...params, hasCeiling})}
                    additionalClassNames="justify-between"/>
                <Button id="generateRoomTemplateButton" name="Generate" color="green"
                    onClick={() => RoomTemplateUtil.generate(params)}/>
            </div>
        </div>
    </Form>;
}
