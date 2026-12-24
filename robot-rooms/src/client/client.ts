// Must be imported first, to capture console output for the "log" debug command from the start.
import "./system/util/consoleLogCaptureUtil";

import SocketsClient from "./networking/client/socketsClient";
import App from "./app";
import AutomationBridgeUtil from "./system/util/automationBridgeUtil";
import AutomationSetupUtil from "./system/util/automationSetupUtil";
import UIManager from "./ui/uiManager";
import VersionSyncUtil from "./system/util/versionSyncUtil";
import AwayDisconnectUtil from "./system/util/awayDisconnectUtil";
import FirstRoomPreparationUtil from "./system/util/firstRoomPreparationUtil";
import PlayerActivityUtil from "./object/util/playerActivityUtil";
import UserInputReportUtil from "./system/util/userInputReportUtil";
import UserViewReportUtil from "./system/util/userViewReportUtil";
import FrameRateReportUtil from "./system/util/frameRateReportUtil";
import EscapeKeyDebounceUtil from "./ui/util/escapeKeyDebounceUtil";
import ScreenInputBlockUtil from "./ui/util/screenInputBlockUtil";
import { ongoingClientProcessExists } from "./system/types/clientProcess";

import "../shared/graphics/image/imageMapDependencies.ts";
import "../shared/room/roomMapDependencies.ts";
import "../shared/graphics/mesh/composition/instancedMeshCompositionBuilderMapDependencies.ts";

// Store the client-side env variables that were injected by the server via the game page route.
const env = (window as any).thingspool_env;
App.setEnv(env);

// A page of the website shown over the game (see WebPageForm) may link to the game, which would start again, as the
// same user, inside itself: one game to a tab.
if (isFramedByThisGame())
{
    const indicator = document.getElementById("bootLoadingIndicator");
    if (indicator)
        indicator.textContent = "Robot Rooms is already open in this tab.";
}
else
    start();

function start(): void
{
    // First, so that these come before every other listener: an Escape pressed during a hold of the screen counts too.
    EscapeKeyDebounceUtil.install();
    ScreenInputBlockUtil.install();

    // Automation surfaces for playtests and screen capture: one only reports, the other only arranges.
    // Installed before the first room, and not on the public site (see AutomationBridgeUtil).
    AutomationBridgeUtil.install(env);
    AutomationSetupUtil.install();

    SocketsClient.init(env); // Starting establishing a socket connection.
    AwayDisconnectUtil.install();
    PlayerActivityUtil.install();
    UserInputReportUtil.install();
    UserViewReportUtil.install();
    FrameRateReportUtil.install();
    UIManager.load(env, App.getUser()); // Initialize the UI system.
    FirstRoomPreparationUtil.start();

    // A backgrounded page may have missed a deployment; check the build on return (also checked on
    // socket reconnect, see SocketsClient).
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible")
            void VersionSyncUtil.reloadIfOutdated(env.gitCommit);
    });

    // A bfcache-restored page after an auth redirect, a sign-out or a door to a web page is stale (no socket, no
    // context, maybe a different account), so reload it.
    window.addEventListener("pageshow", (ev: PageTransitionEvent) => {
        if (ev.persisted && ongoingClientProcessExists("pageTerminated"))
            window.location.reload();
    });
}

// Framed by a page of this game's own origin, which only it can see into.
function isFramedByThisGame(): boolean
{
    if (window.self === window.top)
        return false;
    try
    {
        return window.top?.location.origin === window.location.origin;
    }
    catch
    {
        return false;
    }
}