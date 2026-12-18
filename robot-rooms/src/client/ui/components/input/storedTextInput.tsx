import { useState } from "react";
import TextInput from "./textInput";

// A field of a text kept elsewhere, where it may be tidied (a name trimmed, a number kept within its range). While it is
// typed in, the field shows what is typed, so that a space typed at the end stays; once left, it shows what is kept.
// Whoever shows it keys it by what the text is of, so that it starts afresh on each.
export default function StoredTextInput({ id, inputMode, placeholder, getStoredText, saveText, savesOnLeaving = false,
    filterTextInput, maxVisibleLines, additionalClassNames }: Props)
{
    // What is typed is held beside the kept text it was last in step with: once that changes from under the field, the
    // field follows it.
    const storedText = getStoredText();
    const [field, setField] = useState({text: storedText, storedText});
    if (field.storedText != storedText)
        setField({text: storedText, storedText});

    return <TextInput
        id={id}
        inputMode={inputMode}
        size="sm"
        placeholder={placeholder}
        currValue={field.text}
        filterTextInput={filterTextInput}
        setTextInput={text => {
            if (!savesOnLeaving)
                saveText(text);
            setField({text, storedText: getStoredText()});
        }}
        onLeave={() => {
            if (savesOnLeaving && field.text != field.storedText)
                saveText(field.text);
            setField({text: getStoredText(), storedText: getStoredText()});
        }}
        maxVisibleLines={maxVisibleLines}
        additionalClassNames={additionalClassNames}
    />;
}

interface Props
{
    // Lets automation address the field.
    id?: string;
    inputMode?: "text" | "numeric"; // (See TextInput.)
    placeholder?: string;
    // The text as it is kept now, asked again after each save.
    getStoredText: () => string;
    saveText: (text: string) => void;
    // Saves it once the field is left, rather than as it is typed: for a text that means something else half typed (a
    // price).
    savesOnLeaving?: boolean;
    filterTextInput?: (rawTextInput: string) => string;
    maxVisibleLines?: number; // (See TextInput.)
    additionalClassNames?: string;
}
