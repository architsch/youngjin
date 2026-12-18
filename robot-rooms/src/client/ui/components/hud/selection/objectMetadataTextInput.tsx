import StoredTextInput from "../../input/storedTextInput";
import ObjectSelection from "../../../../graphics/types/gizmo/objectSelection";
import ObjectEditUtil from "../../../util/objectEditUtil";
import StringUtil from "../../../../../shared/math/util/stringUtil";
import { ObjectMetadataKey } from "../../../../../shared/object/types/objectMetadataKey";

// A one-line field holding one of the selected object's metadata values (its name, its tags), saved as it is
// typed, and tidied as it is stored (see StoredTextInput, ObjectMetadataEntryMap).
export default function ObjectMetadataTextInput({ selection, metadataKey, maxLength, filterText = (text => text), id,
    placeholder, additionalClassNames = "" }: Props)
{
    return <StoredTextInput
        id={id}
        placeholder={placeholder}
        getStoredText={() => selection.gameObject.params.metadata[metadataKey]?.str ?? ""}
        saveText={text => ObjectEditUtil.trySetObjectMetadata(selection, metadataKey, text)}
        filterTextInput={rawText => StringUtil.truncateByCodePoints(filterText(rawText), maxLength)}
        additionalClassNames={`shrink-0 ${additionalClassNames}`}
    />;
}

interface Props
{
    selection: ObjectSelection;
    metadataKey: ObjectMetadataKey;
    maxLength: number; // in code points
    // Takes out of what is typed whatever the value can't hold.
    filterText?: (text: string) => string;
    // Lets automation address the field.
    id?: string;
    placeholder?: string;
    additionalClassNames?: string;
}
