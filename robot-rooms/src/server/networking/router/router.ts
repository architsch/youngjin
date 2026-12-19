import { Express, Request, Response } from "express";
import PageRouter from "./ui/pageRouter";
import UserRouter from "./api/userRouter";
import RoomRouter from "./api/roomRouter";
import HelperRouter from "./api/helperRouter";
import FileUtil from "../../ssg/util/fileUtil";
import EJSUtil from "../../ssg/util/ejsUtil";
import { USER_API_ROUTE_PATH, ROOM_API_ROUTE_PATH, HELPER_API_ROUTE_PATH,
    HEALTH_ROUTE_PATH } from "../../../shared/system/sharedConstants";
import RateLimitUtil from "../util/rateLimitUtil";
import ServerLifecycleUtil from "../../system/util/serverLifecycleUtil";
import MaintenanceUtil from "../../system/util/maintenanceUtil";
import { AGENT_MCP_ROUTE_PATH, AGENT_OAUTH_ROUTE_PATH, GIT_COMMIT, INDEXNOW_KEY, IS_PUBLIC_SITE,
    MAINTENANCE_WAIT_ROUTE_PATH } from "../../system/serverConstants";
import AgentRouter from "./agentRouter";

export default function Router(app: Express): void
{
    // Dev mode emulates the static web server. "/" is left to PageRouter (the game page);
    // index.html remains at "/index.html". Files are found by path alone, as a static server finds them,
    // since some URLs carry a version query (e.g. the audio bundle's).
    if (process.env.MODE == "dev")
    {
        app.get(/.*\.html$/, async (req: Request, res: Response): Promise<void> => {
            const staticContent = await FileUtil.read(req.path);
            res.status(200).setHeader("content-type", "text/html")
                .send(EJSUtil.postProcessHTML(staticContent));
        });
        // Client bundles are built to dist/client/, not public/. In production these are served
        // straight off disk by Nginx (see nginx_default.txt); this route is what stands in for it.
        // The name pattern is what keeps a request from reaching outside dist/client.
        app.get(/^\/app\/(bundle\.js|vendor\.[a-z]+\.js)$/, (req: Request, res: Response): void => {
            res.status(200).setHeader("content-type", "text/javascript")
                .sendFile(FileUtil.getAbsoluteFilePath(req.params[0], "dist/client"));
        });
        // The dev source maps sit beside the chunks they belong to, so they need their own route.
        app.get(/^\/app\/(bundle\.js\.map|vendor\.[a-z]+\.js\.map)$/, (req: Request, res: Response): void => {
            res.sendFile(FileUtil.getAbsoluteFilePath(req.params[0], "dist/client"));
        });
        app.get("/app/style.css", (req: Request, res: Response): void => {
            res.sendFile(FileUtil.getAbsoluteFilePath("style.css", "dist/client"));
        });
        app.get(/.*\.js$/, async (req: Request, res: Response): Promise<void> => {
            res.status(200).setHeader("content-type", "text/javascript")
                .sendFile(FileUtil.getAbsoluteFilePath(req.path));
        });
        app.get(/(.*\.css)|(.*\.jpg)|(.*\.png)|(.*\.webp)|(.*\.svg)|(.*\.ico)|(.*\.atom)|(.*\.xml)|(.*\.txt)|(.*\.json)|(.*\.pdf)|(.*\.room)|(.*\.mp3)|(.*\.md)$/, async (req: Request, res: Response): Promise<void> => {
            res.sendFile(FileUtil.getAbsoluteFilePath(req.path));
        });
    }

    // Health check: not ready while shutting down (so waiting clients don't reload into a dying
    // process). A ready response includes the git commit, so stale pages can detect a newer build.
    app.get(`/${HEALTH_ROUTE_PATH}`, (req: Request, res: Response) => {
        if (ServerLifecycleUtil.isShuttingDown())
        {
            res.status(503).set("Cache-Control", "no-store").send("Server is shutting down");
            return;
        }
        res.status(200).set("Cache-Control", "no-store")
            .json({ status: "Server is running", gitCommit: GIT_COMMIT });
    });

    // Outside the limiters, as the health check is: a page waiting out a shutdown asks this for as long as it lasts.
    app.get(`/${MAINTENANCE_WAIT_ROUTE_PATH}`, MaintenanceUtil.serveWait);

    // Only the public site allows crawling (staging would duplicate it). The socket endpoint is never
    // crawlable.
    app.get("/robots.txt", (req: Request, res: Response) => {
        res.type("text/plain");
        res.send(IS_PUBLIC_SITE ? "User-agent: *\nDisallow: /socket.io/" : "User-agent: *\nDisallow: /");
    });

    // The public site alone tells search engines of its changes (see INDEXNOW_KEY).
    if (IS_PUBLIC_SITE)
    {
        app.get(`/${INDEXNOW_KEY}.txt`, (req: Request, res: Response) => {
            res.type("text/plain");
            res.send(INDEXNOW_KEY);
        });
    }

    // Debug endpoint to check server connectivity and headers
    app.get("/debug-connection", (req: Request, res: Response) => {
        res.json({
            status: "ok",
            headers: req.headers,
            secure: req.secure,
            protocol: req.protocol,
            hostname: req.hostname,
            ip: req.ip,
            ips: req.ips,
            timestamp: new Date().toISOString()
        });
    });

    app.use(`/${USER_API_ROUTE_PATH}`, RateLimitUtil.apiRateLimiter, UserRouter);
    app.use(`/${ROOM_API_ROUTE_PATH}`, RateLimitUtil.apiRateLimiter, RoomRouter);
    app.use(`/${HELPER_API_ROUTE_PATH}`, RateLimitUtil.apiRateLimiter, HelperRouter);
    // AI agents and the OAuth their hosts sign in by (see AgentRouter). Before PageRouter, which would refuse their paths as
    // room addresses.
    app.use([`/${AGENT_MCP_ROUTE_PATH}`, `/${AGENT_OAUTH_ROUTE_PATH}`, "/.well-known"], RateLimitUtil.agentRateLimiter);
    app.use(`/${AGENT_OAUTH_ROUTE_PATH}/register`, RateLimitUtil.clientRegistrationRateLimiter);
    app.use(AgentRouter);
    app.use("/", RateLimitUtil.pageRateLimiter, PageRouter);
}