import DollarSignIcon from "../../svg/icons/dollarSignIcon";

// What something costs, in dollars: the count's own sign, and the number beside it. gain: what it pays instead, with a
// plus before it, and in yellow to tell it from a price. inButton: beside a button's own words, as large as they are
// (a speech bubble's too, whose words grow and shrink with its distance), and outlined, as the button may be as green as
// the price is.
export default function PriceTag({dollars, gain = false, inButton = false, additionalClassNames = ""}: Props)
{
    // Not the UI's monospace, whose zero is slashed.
    const textClassNames = `font-sans font-bold leading-none ${gain ? "text-yellow-300" : "text-green-300"} ${inButton ? "text-[1em] yj-text-outline" : "text-xs"}`;
    return <div className={`flex flex-row items-center ${inButton ? "gap-[0.25em]" : "gap-0.5"} pointer-events-none select-none ${additionalClassNames}`}>
        {gain && <span className={textClassNames}>+</span>}
        <div className={`shrink-0 ${inButton ? "size-[1.125em] rounded-full ring-1 ring-black" : "size-3.5"}`}><DollarSignIcon color={gain ? "yellow" : "green"}/></div>
        <span className={textClassNames}>{dollars}</span>
    </div>;
}

interface Props
{
    dollars: number;
    gain?: boolean;
    inButton?: boolean;
    additionalClassNames?: string;
}
