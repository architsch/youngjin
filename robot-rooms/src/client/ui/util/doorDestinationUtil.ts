import ObjectMetadataEntryMap from "../../../shared/object/maps/objectMetadataEntryMap";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";

// What the destination chooser makes of what an admin types as the web page a door leads to.
const DoorDestinationUtil =
{
    // The address as the door would keep it; "" for nothing typed, which gives the door back to its room; undefined
    // for anything else that is no web page's address.
    readUrl: (typed: string): string | undefined =>
    {
        if (typed.trim().length == 0)
            return "";
        const url = ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.DestinationUrl, typed);
        return (url.length > 0) ? url : undefined;
    },
}

export default DoorDestinationUtil;
