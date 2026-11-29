import { useState } from "react";
import Text from "../basic/text";
import Form from "./form";
import PetZodiacDiagram from "../../svg/diagrams/petZodiacDiagram";
import PetZodiacProps from "../../types/petZodiacProps";
import PetZodiacUtil, { NUM_ZODIAC_SIGNS } from "../../../../shared/object/util/petZodiacUtil";

// The chart an admin reads a pet's sign by (see GeneratePetForm): how the signs take to one another, as arrows among
// them, with what the arrows mean and, in words, the pulls of whichever sign is in focus: at first the one the pet's
// form holds.
export default function PetZodiacForm({ sign }: PetZodiacProps)
{
    const [focus, setFocus] = useState<number | undefined>(sign);

    return <Form id="petZodiacForm">
        <PetZodiacDiagram focus={focus} setFocus={setFocus} additionalClassNames="w-[min(27rem,72vw)] shrink-0 self-center"/>
        <div className="flex flex-row flex-wrap justify-center gap-x-5 gap-y-1">
            {legend("stroke-green-300 fill-green-300", undefined, "is drawn to (tends to love)")}
            {legend("stroke-pink-300 fill-pink-300", "5 3.5", "is put off by (tends to hate)")}
        </div>
        <Text size="sm" content={getPullsInWords(focus)} additionalClassNames="w-0 min-w-full"/>
        <Text size="xs" additionalClassNames="w-0 min-w-full opacity-75"
            content="Signs weigh most in how one pet takes to another. Their traits and luck count too, so a pull is a leaning, not a rule; and it is mutual only where arrows run both ways."/>
    </Form>;
}

// An arrow as the chart draws one kind of them, with what it means.
function legend(colorClassNames: string, dashes: string | undefined, meaning: string)
{
    return <div className="flex flex-row items-center gap-1.5">
        <svg viewBox="0 0 30 10" className={`w-8 h-3 shrink-0 ${colorClassNames}`}>
            <path d="M2 5 L22 5" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeDasharray={dashes}/>
            <path d="M28 5 L21 2 L21 8 Z" stroke="none"/>
        </svg>
        <Text size="xs" content={meaning}/>
    </div>;
}

// A sign's pulls, both ways, or how to see one's.
function getPullsInWords(sign: number | undefined): string
{
    if (sign == undefined)
        return "Click a sign to see its own arrows.";
    const name = PetZodiacUtil.getName(sign);
    const others = Array.from({length: NUM_ZODIAC_SIGNS}, (_, other) => other);
    const list = (signs: number[]) => (signs.length == 0) ? "none"
        : signs.map(PetZodiacUtil.getName).join(", ").replace(/, ([^,]*)$/, " and $1");
    return `${name} is drawn to ${list(PetZodiacUtil.getSignsDrawnTo(sign))}, and put off by `
        + `${list(PetZodiacUtil.getSignsPutOffBy(sign))}. Drawn to ${name}: `
        + `${list(others.filter(other => PetZodiacUtil.getPull(other, sign) > 0))}. Put off by ${name}: `
        + `${list(others.filter(other => PetZodiacUtil.getPull(other, sign) < 0))}.`;
}
