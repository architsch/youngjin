import CloseIcon from "../../svg/icons/closeIcon";
import MagnifierIcon from "../../svg/icons/magnifierIcon";
import CompactIconButton from "./compactIconButton";
import IconButton from "./iconButton";
import TextInput from "./textInput";

// For a search made when asked, by the button or Enter, rather than as its words are typed.
export default function SearchBar({ id, placeholder, currValue, setTextInput, clearable, onSearch, onClear }: Props)
{
    return <div className="flex flex-row items-center gap-1 w-full">
        <div className="relative flex-1 min-w-0">
            <TextInput id={`${id}Input`} size="sm" placeholder={placeholder} currValue={currValue}
                setTextInput={setTextInput} onEnter={onSearch} additionalClassNames="w-full pr-9"/>
            {clearable && <CompactIconButton id={`${id}ClearButton`} icon={<CloseIcon/>} size="sm" onClick={onClear}
                additionalClassNames="absolute right-1.5 top-1/2 -translate-y-1/2"/>}
        </div>
        <IconButton id={`${id}Button`} icon={<MagnifierIcon/>} size="sm" onClick={onSearch}/>
    </div>;
}

interface Props
{
    // What the ids of its field and buttons start with, which let automation address them.
    id: string;
    placeholder: string;
    currValue: string;
    setTextInput: (newTextInput: string) => void;
    // Whether the "X" in the field is there.
    clearable: boolean;
    onSearch: () => void;
    // What the "X" does. The owner empties the field.
    onClear: () => void;
}
