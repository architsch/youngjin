import AddObjectSignal from "../types/addObjectSignal";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../types/speakerActivity";

const activities = Object.values(SpeakerActivityEnumMap);

const SpeakerActivityUtil =
{
    get: (obj: AddObjectSignal): SpeakerActivity =>
    {
        return obj.metadata[ObjectMetadataKeyEnumMap.Activity]?.str ?? SpeakerActivityEnumMap.None;
    },
    // Whether its speaker plays in first person: not in edit mode, nor with a page open over the game, nor away.
    isInPlay: (activity: SpeakerActivity): boolean =>
    {
        return activity == SpeakerActivityEnumMap.None || activity == SpeakerActivityEnumMap.Typing;
    },
    // Whether it shows in place of the speaker's words, rather than beside them.
    replacesWords: (activity: SpeakerActivity): boolean =>
    {
        return activity == SpeakerActivityEnumMap.Editing || activity == SpeakerActivityEnumMap.Reading
            || activity == SpeakerActivityEnumMap.Away;
    },
    canonicalize: (rawValue: string): SpeakerActivity =>
    {
        const activity = rawValue.trim();
        return activities.includes(activity) ? activity : SpeakerActivityEnumMap.None;
    },
}

export default SpeakerActivityUtil;
