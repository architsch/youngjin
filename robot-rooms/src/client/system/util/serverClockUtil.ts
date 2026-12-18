// How far the server's clock is ahead of the page's, in milliseconds.
let aheadMs = 0;

// The server's clock, by what the last room it sent says of it (see RoomChangedSignal): what ends at a time the server
// set (a rent; see HomeUtil) is counted down by it, as the page's own may be hours out.
const ServerClockUtil =
{
    sync: (serverTime: number): void =>
    {
        aheadMs = serverTime - Date.now();
    },
    // As Date.now() counts.
    now: (): number =>
    {
        return Date.now() + aheadMs;
    },
}

export default ServerClockUtil;
