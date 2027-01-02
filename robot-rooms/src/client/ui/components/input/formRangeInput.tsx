import RangeInput from "./rangeInput";
import Text from "../basic/text";

export default function FormRangeInput({ label, currValue, setValue, min, max, step }: Props)
{
    // The track shrinks rather than wrapping the row (see RangeInput), and on a narrow screen a long label takes two lines.
    return <div className="flex flex-row items-center gap-1 min-w-0">
        <Text content={label} size="sm" additionalClassNames="shrink-0 max-sm:max-w-36"/>
        <RangeInput
            currValue={currValue}
            setValue={setValue}
            min={min}
            max={max}
            step={step}
            additionalClassNames="w-32"
        />
    </div>
}

interface Props
{
    label: string;
    currValue: string;
    setValue: (value: string) => void;
    min: string;
    max: string;
    step: string;
}
