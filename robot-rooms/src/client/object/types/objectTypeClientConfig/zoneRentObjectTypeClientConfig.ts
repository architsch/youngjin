import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import RoomValidationUtil from "../../../../shared/room/util/roomValidationUtil";
import ZoneRentEditOptions from "../../../ui/components/hud/selection/zoneRentEditOptions";
import ObjectTypeClientConfigMap from "../../maps/objectTypeClientConfigMap";
import ZoneRentGameObject from "../gameObject/zoneRentGameObject";
import ObjectTypeClientConfig from "./objectTypeClientConfig";

const ZoneRentObjectTypeClientConfig: ObjectTypeClientConfig =
{
    construct: (params: AddObjectSignal) => new ZoneRentGameObject(params),
    selection: {
        canBeSelectedByUserInEditMode: (_gameObject, user, _room) => RoomValidationUtil.userIsAdmin(user),
        editOptions: ZoneRentEditOptions,
        editPanels: ["compositionThumbnail"],
    },
};

ObjectTypeClientConfigMap.setConfig("ZoneRent", ZoneRentObjectTypeClientConfig);

export default ZoneRentObjectTypeClientConfig;
