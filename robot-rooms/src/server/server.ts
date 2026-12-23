import express from "express";
import http from "http";
import bodyParser from "body-parser";
import cookieParser from "cookie-parser";
import hpp from "hpp";
import Router from "./networking/router/router";
import ClientScriptUtil from "./networking/util/clientScriptUtil";
import SocketsServer from "./sockets/socketsServer";
import ServerRoomManager from "./room/serverRoomManager";
import ServerUserManager from "./user/serverUserManager";
import DBUserUtil from "./db/util/dbUserUtil";
import LogUtil from "../shared/system/util/logUtil";
import { HOUR_IN_MS, setIsServer } from "../shared/system/sharedConstants";
import { GUEST_TIER_NAME_BY_TIER_PHASE } from "./system/serverConstants";
import LatencySimUtil from "./system/util/latencySimUtil";
import BlacklistUtil from "./user/util/blacklistUtil";
import DevUserSeedUtil from "./user/util/devUserSeedUtil";
import DevRuntimeUtil from "./system/util/devRuntimeUtil";
import HubRoomUtil from "./room/util/hubRoomUtil";
import TestEnvUtil from "./room/util/testEnvUtil";
import ServerLifecycleUtil from "./system/util/serverLifecycleUtil";
import MaintenanceUtil from "./system/util/maintenanceUtil";
import EventLoopDelayUtil from "./system/util/eventLoopDelayUtil";
import HelperAgentUtil from "./agent/util/helperAgentUtil";
import DollarBillUtil from "./inventory/util/dollarBillUtil";
import CannonUtil from "./object/util/cannonUtil";
import CannonBallUtil from "./object/util/cannonBallUtil";
import PetPlayUtil from "./object/util/petPlayUtil";

require("../shared/graphics/image/imageMapDependencies.ts");

async function Server(): Promise<void>
{
    setIsServer();
    console.log(`========================================
Env Variables in Server:
========================================
    MODE: ${process.env.MODE}
    SKIP_SSG: ${process.env.SKIP_SSG}
    PORT: ${process.env.PORT}
    SKIP_CSS_COMPILE: ${process.env.SKIP_CSS_COMPILE}
    SKIP_CLIENT_COMPILE: ${process.env.SKIP_CLIENT_COMPILE}
    SKIP_SERVER_COMPILE: ${process.env.SKIP_SERVER_COMPILE}
    SKIP_TEST_ENV: ${process.env.SKIP_TEST_ENV}
${LatencySimUtil.getConfigSummary()}
========================================`);

    const dev = process.env.MODE == "dev";

    // SSG = "Static Site Generator"
    if (process.env.SKIP_SSG != "true")
    {
        // Loaded only here, so SSG (with sharp and Playwright) stays out of the production bundle's startup.
        const loadSSG = async () => (await import("./ssg/ssg")).default;
        if (dev) // If you are in dev mode, rebuild the static pages on restart.
        {
            await (await loadSSG())();
        }
        else if (process.env.MODE == "ssg") // If you are in ssg mode, just rebuild the static pages and quit immediately.
        {
            await (await loadSSG())();
            return;
        }
    }

    if (!process.env.JWT_SECRET_KEY)
    {
        console.error("[Premature Server Termination] :: Secret not found :: JWT_SECRET_KEY");
        return;
    }
    if (!process.env.GOOGLE_OAUTH_CLIENT_ID)
    {
        console.error("[Premature Server Termination] :: Secret not found :: GOOGLE_OAUTH_CLIENT_ID");
        return;
    }
    if (!process.env.GOOGLE_OAUTH_CLIENT_SECRET)
    {
        console.error("[Premature Server Termination] :: Secret not found :: GOOGLE_OAUTH_CLIENT_SECRET");
        return;
    }

    // Before anyone can reach the server, so that a game left shut stays so through a restart or a deployment, and nobody on
    // the blacklist comes in.
    await Promise.all([MaintenanceUtil.restore(), BlacklistUtil.restore()]);

    // A dev server's test room first, so that the hubs looked up hold it and no plain one is made (see TestEnvUtil).
    await TestEnvUtil.setUp();
    await HubRoomUtil.setupHubs();

    // Dev only: seed dev users and establish the boot id before listening.
    if (dev)
    {
        await DevUserSeedUtil.seed();
        await DevRuntimeUtil.init();
    }

    // express app
    const app = express();
    const server = http.createServer(app);

    // config
    app.set("view engine", "ejs");

    // Trust Nginx's proxy headers (req.ip, req.protocol, req.secure).
    app.set("trust proxy", 1); // Allow up to a single (i.e. 1) proxy hop.

    // middleware
    app.use(bodyParser.json());
    app.use(bodyParser.urlencoded({ extended: true }));
    app.use(cookieParser());
    app.use(hpp()); // for HTTP parameter pollution prevention

    // simulated network latency (dev only — controlled by SIMULATED_LATENCY_MS env var)
    if (LatencySimUtil.networkLatencyEnabled)
    {
        app.use(async (_req, _res, next) => {
            await LatencySimUtil.simulateNetworkLatency();
            next();
        });
    }

    // router
    Router(app);

    // server connection
    server.listen(process.env.PORT, () => {
        console.log("---------------------------------------------");
        console.log(`Listening to port ${process.env.PORT}.`);
    });
    
    // socket connection
    SocketsServer.init(server);

    EventLoopDelayUtil.start();

    if (!dev)
        void ClientScriptUtil.start();

    // The NPCs admins stand in multiplayer rooms, played as AI guides (see HelperAgentUtil).
    HelperAgentUtil.start();

    // Clean up stale guest accounts regularly (rotating through tiers to spread DB load), but for those playing now. Agents
    // are never deleted for being away.
    let cleanupPhase = 0;
    setInterval(() => {
        const phase = cleanupPhase;
        cleanupPhase = (cleanupPhase + 1) % 3;
        DBUserUtil.deleteStaleGuestsByTier(phase, ServerUserManager.hasUser)
            .then(count => { if (count > 0) LogUtil.logRaw(`Cleaned up ${count} stale ${GUEST_TIER_NAME_BY_TIER_PHASE[phase]} guest accounts`, "low", "info"); })
            .catch(err => LogUtil.log("Guest cleanup failed", { err, phase }, "high", "error"));
    }, HOUR_IN_MS);

    // graceful shutdown
    const gracefulShutdown = async (signal: string) =>
    {
        // Report not-ready first, so polling clients don't reload into this process.
        if (!ServerLifecycleUtil.beginShutdown())
        {
            console.log(`[${signal}] Shutdown already in progress. Ignoring.`);
            return;
        }

        console.log(`[${signal}] Graceful shutdown initiated...`);
        // Saves what it spent since it last did, so the next run pays from the day's budget where this one left off.
        await HelperAgentUtil.stop();
        console.log("Saving all multiplayer rooms and user gameplay states before shutdown...");

        // Their bills, cannons, cannon balls and pets with them, kept still since shutdown began; and how the pets the
        // server plays for agents are, which the save of the users below takes.
        DollarBillUtil.markRoomsToSave();
        CannonUtil.markRoomsToSave();
        CannonBallUtil.markRoomsToSave();
        PetPlayUtil.keepAll();
        await ServerRoomManager.saveMultiplayerRooms(true);
        console.log("All rooms saved.");

        await SocketsServer.saveAndDisconnectAllUsers();
        console.log("All users saved and disconnected.");

        // Requests still held would keep the HTTP server from closing.
        MaintenanceUtil.releaseWaitingPages();

        server.close(() =>
        {
            console.log("HTTP server closed.");
            process.exit(0);
        });

        // Force exit if server.close() hangs
        setTimeout(() => {
            console.error("Forced shutdown after timeout.");
            process.exit(1);
        }, 10000); // 10 seconds
    };

    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

Server();