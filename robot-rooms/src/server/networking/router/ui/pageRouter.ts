import EJSUtil from "../../../ssg/util/ejsUtil";
import express from "express";
import { Request, Response } from "express";
import UserIdentificationUtil from "../../../user/util/userIdentificationUtil";
import { AGENT_CAMERA_ROUTE_PATH, GIT_COMMIT, IDLE_DEPARTURE_ROUTE_PATH, KICKED_OUT_ROUTE_PATH,
    MAINTENANCE_ROUTE_PATH } from "../../../system/serverConstants";
import MaintenanceUtil from "../../../system/util/maintenanceUtil";
import IdleDepartureUtil from "../../../user/util/idleDepartureUtil";
import KickOutUtil from "../../../user/util/kickOutUtil";
import AgentCameraUtil from "../../../agent/util/agentCameraUtil";
import RoomIdUtil from "../../../../shared/room/util/roomIdUtil";
import SignInProviderMap from "../../../user/maps/signInProviderMap";
import FramedCoverUtil from "../../util/framedCoverUtil";

const PageRouter = express.Router();

// Named routes come before the "/:roomID" catch-all.
if (process.env.MODE == "dev")
{
    PageRouter.get("/console", (req: Request, res: Response): void => {
        EJSUtil.render(req, res, "page/development/console", {});
    });

    PageRouter.get("/tailwind_test", (req: Request, res: Response): void => {
        EJSUtil.render(req, res, "page/development/tailwind_test", {});
    });
}
else
{
    PageRouter.get("/console", UserIdentificationUtil.identifyAdmin, (req: Request, res: Response): void => {
        EJSUtil.render(req, res, "page/development/console", {});
    });
}

// An agent's camera, which no session goes with (see AgentCameraUtil).
PageRouter.get(`/${AGENT_CAMERA_ROUTE_PATH}/:token`, AgentCameraUtil.servePage);

// Where everyone but admins waits while the game is shut, whoever they are (see MaintenanceUtil).
PageRouter.get(`/${MAINTENANCE_ROUTE_PATH}`, MaintenanceUtil.servePage);
PageRouter.get(`/${MAINTENANCE_ROUTE_PATH}/:roomID`, rejectMalformedRoomID, MaintenanceUtil.servePage);

// Where a player who did nothing for too long is sent, which leads back to their room (see IdleDepartureUtil).
PageRouter.get(`/${IDLE_DEPARTURE_ROUTE_PATH}`, IdleDepartureUtil.servePage);
PageRouter.get(`/${IDLE_DEPARTURE_ROUTE_PATH}/:roomID`, rejectMalformedRoomID, IdleDepartureUtil.servePage);

// Where someone an admin kicked out is sent, and whoever is on the blacklist (see KickOutUtil).
PageRouter.get(`/${KICKED_OUT_ROUTE_PATH}`, KickOutUtil.servePage);

PageRouter.get("/", FramedCoverUtil.serveIfFramedElsewhere, UserIdentificationUtil.identifyAnyUserUnlessBot,
    (req: Request, res: Response): void => {
        EJSUtil.render(req, res, "page/dynamic/mypage", { gitCommit: GIT_COMMIT, targetRoomID: "",
            signInProviders: SignInProviderMap.getOfferedIDs() });
    });

PageRouter.get("/:roomID", rejectMalformedRoomID, FramedCoverUtil.serveIfFramedElsewhere,
    UserIdentificationUtil.identifyAnyUserUnlessBot, (req: Request, res: Response): void => {
        EJSUtil.render(req, res, "page/dynamic/mypage", { gitCommit: GIT_COMMIT, targetRoomID: req.params.roomID,
            signInProviders: SignInProviderMap.getOfferedIDs() });
    });

// Rejects paths that name neither a room nor a hub by its keyword (favicon, scanner probes) before identification,
// which would otherwise create a guest and a Firestore write each. Also makes the ID safe to embed in the page URL.
function rejectMalformedRoomID(req: Request, res: Response, next: () => void): void
{
    if (!RoomIdUtil.isRoomAddress(req.params.roomID))
    {
        res.status(404).send("Page not found");
        return;
    }
    next();
}

export default PageRouter;