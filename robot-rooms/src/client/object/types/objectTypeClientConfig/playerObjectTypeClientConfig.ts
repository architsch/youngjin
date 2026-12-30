import AddObjectSignal from "../../../../shared/object/types/addObjectSignal";
import AdminPrefsUtil from "../../../../shared/object/util/adminPrefsUtil";
import PlayerEditOptions from "../../../ui/components/hud/selection/playerEditOptions";
import ObjectTypeClientConfigMap from "../../maps/objectTypeClientConfigMap";
import PlayerGameObject from "../gameObject/playerGameObject";
import ObjectTypeClientConfig from "./objectTypeClientConfig";

// Anyone selects anyone's character, to see who they are and have the orbit follow them; its tools change only the
// user's own (see PlayerEditOptions). A ghost, whom nobody sees, is selected by its own user alone, but for an admin's
// picking it from the user monitor (see UserMonitorUtil).
const PlayerObjectTypeClientConfig: ObjectTypeClientConfig =
{
    construct: (params: AddObjectSignal) => new PlayerGameObject(params),
    selection: {
        canBeSelectedByUserInEditMode: (gameObject) => gameObject.isMine() || !AdminPrefsUtil.isGhost(gameObject.params),
        editOptions: PlayerEditOptions,
    },
};

ObjectTypeClientConfigMap.setConfig("Player", PlayerObjectTypeClientConfig);

export default PlayerObjectTypeClientConfig;
