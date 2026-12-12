import { useEffect, useState } from "react";
import { underMaintenanceObservable } from "../../../../system/clientObservables";

// Hangs under the top bar while the game is shut to all but admins, who would otherwise see no sign of it. Worded like
// the debug commands that switch it (see DebugCommandUtil).
export default function MaintenanceReminder()
{
    const [shown, setShown] = useState<boolean>(underMaintenanceObservable.peek());

    useEffect(() => {
        underMaintenanceObservable.addListener("ui.maintenanceReminder", setShown);
        return () => underMaintenanceObservable.removeListener("ui.maintenanceReminder");
    }, []);

    if (!shown)
        return null;

    return <div id="maintenanceReminder" className={className}>Shutdown is on</div>;
}

const className = "absolute top-full left-2 px-2 py-0.5 rounded-md bg-black/70 text-xs font-semibold text-amber-400 select-none";
