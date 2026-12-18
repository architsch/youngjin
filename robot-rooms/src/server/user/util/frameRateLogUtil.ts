import LogUtil from "../../../shared/system/util/logUtil";
import UserContext from "../../sockets/types/userContext";
import SocketUserContext from "../../sockets/types/socketUserContext";
import FrameRateReportSignal from "../../../shared/user/types/frameRateReportSignal";
import ServerRoomManager from "../../room/serverRoomManager";
import UserAgentUtil from "./userAgentUtil";
import { GIT_COMMIT } from "../../system/serverConstants";

// A page's word that its frame rate has stayed too low (see FrameRateReportUtil), logged with when, where and on what
// (see serverMonitor.js frames): the multiplayer room it is in and how many are there, or its single-player mode.
const FrameRateLogUtil =
{
    // Whether it was logged: only a browser's page draws frames.
    noteReport: (ctx: UserContext, report: FrameRateReportSignal, now: number = Date.now()): boolean =>
    {
        if (!(ctx instanceof SocketUserContext))
            return false;
        const userAgent = ctx.socket.handshake.headers["user-agent"] ?? "";
        const roomID = ctx.isInSinglePlayerRoom ? undefined : ServerRoomManager.currentRoomIDByUserID[ctx.user.id];
        const room = (roomID != undefined) ? ServerRoomManager.roomRuntimeMemories[roomID] : undefined;
        LogUtil.log("Low frame rate", {at: new Date(now).toISOString(), build: GIT_COMMIT, userID: ctx.user.id,
            userType: ctx.user.userType, device: UserAgentUtil.getDevice(userAgent),
            browser: UserAgentUtil.getBrowser(userAgent), roomID, mode: ctx.singlePlayerMode || undefined,
            people: (room != undefined) ? Object.keys(room.participantUserNameByID).length : undefined,
            fps: report.fps, longestFrameMs: report.longestFrameMs, busyMs: report.busyMs,
            slowSeconds: report.slowSeconds, resolutionPercent: report.resolutionPercent, drawCalls: report.drawCalls,
            triangles: report.triangles, editing: report.editing, automated: report.automated,
            batteryPercent: report.batteryPercent, charging: report.charging, renderer: report.renderer},
            "medium", "info");
        return true;
    },
}

export default FrameRateLogUtil;
