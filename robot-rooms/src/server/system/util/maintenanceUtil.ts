import { Request, Response } from "express";
import User from "../../../shared/user/types/user";
import RoomIdUtil from "../../../shared/room/util/roomIdUtil";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import LogUtil from "../../../shared/system/util/logUtil";
import DBServerStateUtil from "../../db/util/dbServerStateUtil";
import AddressUtil from "../../networking/util/addressUtil";
import EJSUtil from "../../ssg/util/ejsUtil";
import { MAINTENANCE_HOLD_MS, MAINTENANCE_ROUTE_PATH, MAINTENANCE_WAIT_ROUTE_PATH } from "../serverConstants";
import ServerLifecycleUtil from "./serverLifecycleUtil";

export const RESTORE_RETRY_MS = 2000;

let underMaintenance = false;

// Written one after another, so that what was asked for last is what is kept.
let lastWrite: Promise<boolean> = Promise.resolve(true);

// Each waiting page's question whether it is over, held until it can be answered.
const waitingPages = new Set<(over: boolean) => void>();

// The "shutdown" an admin starts and ends with the debug commands "shutdown on" and "shutdown off" (see DebugCommandUtil):
// while it lasts, only admins are let in, and everyone else waits on a page that takes them back the moment it is over
// (see @docs/networking/user_state_management.md). The server runs on through it; its own stopping is
// ServerLifecycleUtil's.
const MaintenanceUtil =
{
    isOn: (): boolean => underMaintenance,
    admits: (user: User | undefined): boolean =>
    {
        return !underMaintenance || (user != undefined && RoomValidationUtil.userIsAdmin(user));
    },
    // Takes effect at once. Whether it was also stored, and so outlasts this run of the server.
    set: (on: boolean): Promise<boolean> =>
    {
        underMaintenance = on;
        if (!on)
            answerWaitingPages(true);
        lastWrite = lastWrite.then(() => DBServerStateUtil.setUnderMaintenance(on));
        return lastWrite;
    },
    // Picks up where the last run left off, for as long as it takes to read that: nobody could be told apart without the
    // database anyway.
    restore: async (): Promise<void> =>
    {
        let stored = await DBServerStateUtil.isUnderMaintenance();
        while (stored == undefined)
        {
            await new Promise(resolve => setTimeout(resolve, RESTORE_RETRY_MS));
            stored = await DBServerStateUtil.isUnderMaintenance();
        }
        underMaintenance = stored;
        if (stored)
            LogUtil.logRaw("The game is still shut to all but admins (until \"shutdown off\").", "high", "warn");
    },

    // The waiting page's address, keeping the room someone came for, if any.
    getPageURL: (roomID?: unknown): string =>
    {
        return AddressUtil.getEnvDynamicURL() + getPagePath(roomID);
    },
    // Answers a request from someone who isn't let in.
    turnAway: (req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        // A call by the client would take the page it was redirected to for its answer.
        if (req.method == "POST")
            res.status(503).send("Robot Rooms is under maintenance.");
        else
            res.redirect(getPagePath(req.params.roomID) + getQueryString(req));
    },
    servePage: (req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        const returnPath = `/${req.params.roomID ?? ""}${getQueryString(req)}`;
        if (!underMaintenance)
        {
            res.redirect(returnPath);
            return;
        }
        EJSUtil.render(req, res, "page/dynamic/maintenance", {returnPath, waitPath: MAINTENANCE_WAIT_ROUTE_PATH,
            holdMs: MAINTENANCE_HOLD_MS});
    },
    // Answers a waiting page's question: that it is over, the moment it is, or after a while that it isn't yet.
    serveWait: (_req: Request, res: Response): void =>
    {
        res.set("Cache-Control", "no-store");
        if (ServerLifecycleUtil.isShuttingDown())
        {
            res.status(503).send("Server is shutting down");
            return;
        }
        if (!underMaintenance)
        {
            res.json({over: true});
            return;
        }

        const answer = (over: boolean): void => {
            letGo();
            res.json({over});
        };
        const letGo = (): void => {
            clearTimeout(timeout);
            waitingPages.delete(answer);
        };
        const timeout = setTimeout(() => answer(false), MAINTENANCE_HOLD_MS);
        waitingPages.add(answer);
        res.on("close", letGo);
    },
    // For the server's stopping, which the questions held would put off.
    releaseWaitingPages: (): void => answerWaitingPages(false),
}

function answerWaitingPages(over: boolean): void
{
    for (const answer of [...waitingPages])
        answer(over);
}

function getPagePath(roomID: unknown): string
{
    return `/${MAINTENANCE_ROUTE_PATH}${RoomIdUtil.isRoomAddress(roomID) ? `/${roomID}` : ""}`;
}

function getQueryString(req: Request): string
{
    const start = req.originalUrl.indexOf("?");
    return (start < 0) ? "" : req.originalUrl.slice(start);
}

export default MaintenanceUtil;
