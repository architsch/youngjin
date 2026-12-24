import { tryStartClientProcess } from "../types/clientProcess";

// How long after the game sends the page elsewhere the browser asks nothing about it: until that leaving has begun.
export const UNASKED_LEAVE_MS = 2000;

let unaskedLeaveUntil = -Infinity;

// The game leaving its own page for another, in the tab it is in.
const PageLeaveUtil =
{
    // For a caller that has asked what there was to ask (see RoomEditorUtil.askBeforeLeaving): the browser's own
    // question stays down for it (see usePageLeaveWarning). The page is done with, as on signing in (see SocketsClient).
    leaveFor: (url: string): void =>
    {
        unaskedLeaveUntil = performance.now() + UNASKED_LEAVE_MS;
        tryStartClientProcess("pageTerminated", 1, 0);
        window.location.href = url;
    },
    // For wherever the server sends the page. With noReturn, the game's page leads there again when it is gone back to or
    // reloaded, until the game is opened anew (see mypage.ejs, which reads what is kept here).
    followRedirect: (url: string, noReturn: boolean): void =>
    {
        if (noReturn)
        {
            try { window.sessionStorage.setItem("sentAwayTo", url); } catch (err) {}
        }
        window.location.href = url;
    },
    isLeavingUnasked: (): boolean =>
    {
        return performance.now() < unaskedLeaveUntil;
    },
}

export default PageLeaveUtil;
