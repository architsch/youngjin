// Graceful-shutdown flag, so /health reports not-ready until the process exits. Not the "shutdown" an admin closes the
// game with, through which the process runs on (see MaintenanceUtil).

let shuttingDown = false;

const ServerLifecycleUtil =
{
    isShuttingDown: (): boolean => shuttingDown,

    // Returns false if already shutting down (process managers may send several signals).
    beginShutdown: (): boolean =>
    {
        if (shuttingDown)
            return false;
        shuttingDown = true;
        return true;
    },
}

export default ServerLifecycleUtil;
