// How long after the game sends the page elsewhere the browser asks nothing about it: until that leaving has begun.
export const UNASKED_LEAVE_MS = 2000;

let unaskedLeaveUntil = -Infinity;

// The game leaving its own page for another, in the tab it is in.
const PageLeaveUtil =
{
    // For a caller that has asked what there was to ask (see RoomEditorUtil.askBeforeLeaving): the browser's own
    // question stays down for it (see usePageLeaveWarning).
    leaveFor: (url: string): void =>
    {
        unaskedLeaveUntil = performance.now() + UNASKED_LEAVE_MS;
        window.location.href = url;
    },
    isLeavingUnasked: (): boolean =>
    {
        return performance.now() < unaskedLeaveUntil;
    },
}

export default PageLeaveUtil;
