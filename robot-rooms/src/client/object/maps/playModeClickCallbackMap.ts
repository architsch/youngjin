import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import PlayModeClickCallbackEntry from "../../graphics/types/playModeClickCallbackEntry";
// Type-only: GameObject imports this module, so a value import would be a cycle.
import type CannonGameObject from "../types/gameObject/cannonGameObject";

// What clicking an object does in play mode, by object type, when the click doesn't select it (see
// GameObject.onClick). A variant that stops existing (e.g. a deleted prop image) is caught by the tests.
const PlayModeClickCallbackMap: {[objectType: string]: PlayModeClickCallbackEntry} =
{
    Prop: {
        variantKey: ObjectMetadataKeyEnumMap.ImagePath,
        callbacks: {
        },
    },
    Cannon: {
        callbacks: {
            "": (gameObject) => (gameObject as CannonGameObject).throwSwitch(),
        },
    },
};

export default PlayModeClickCallbackMap;
