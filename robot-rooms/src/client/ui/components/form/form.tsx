import { ReactNode } from "react";
import ScrollHints from "../basic/scrollHints";

export default function Form({ children, id }: Props)
{
    // The form owns the size caps so min-h-0 children can shrink. pointer-events-auto re-enables
    // interaction inside #uiRoot's pointer-events-none layer. A mouse dragging it moves its popup (see
    // usePopupDrag, which knows it by data-form).
    return <div id={id} data-form className="flex flex-col gap-2 p-5 max-w-[80vw] max-h-[75vh] overflow-y-auto overflow-x-hidden pointer-events-auto text-center">
        <ScrollHints/>
        {children}
    </div>
}

interface Props
{
    children: ReactNode;
    // Lets automation address a specific open form.
    id?: string;
}
