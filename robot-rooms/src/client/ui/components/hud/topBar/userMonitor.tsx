import { useState } from "react";
import Button from "../../input/button";
import UserMonitorPanel from "./userMonitorPanel";

// Lets an admin keep an eye on who is in the game: a little button under their dollars, which opens the list beneath
// itself and closes it again.
export default function UserMonitor()
{
    const [open, setOpen] = useState<boolean>(false);

    return <div className="relative">
        <Button id="userMonitorButton" name="🔍" size="xs" color="transparent" onClick={() => setOpen(prev => !prev)}/>
        {open && <UserMonitorPanel/>}
    </div>;
}
