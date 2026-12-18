import App from "../../app";
import GraphicsManager from "../../graphics/graphicsManager";
import SocketsClient from "../../networking/client/socketsClient";
import FrameRateReportSignal from "../../../shared/user/types/frameRateReportSignal";
import { gameModeObservable, graphicsContextRestoredObservable } from "../clientObservables";
import { LOW_FRAME_RATE_FPS, LOW_FRAME_RATE_GRACE_MS, LOW_FRAME_RATE_WINDOW_MS } from "../clientConstants";
import { LOW_FRAME_RATE_REPORT_INTERVAL_MS } from "../../../shared/system/sharedConstants";

// Tells the server when the page's frame rate stays too low through a whole window, at most once an interval (see
// FrameRateLogUtil). Only the frames of a room being played count: none as one loads or settles, nor across a pause.
const FrameRateReportUtil =
{
    install: (): void =>
    {
        if (App.getWatchedUserID().length > 0)
            return;
        installed = true;
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible")
                FrameRateReportUtil.restart();
        });
        graphicsContextRestoredObservable.addListener("frameRateReport", () => FrameRateReportUtil.restart());
        watchBattery();
    },
    // As a room appears, or appears again: the frames it takes to settle say nothing yet.
    restart: (now: number = performance.now()): void =>
    {
        if (!installed)
            return;
        measuredFrom = now + LOW_FRAME_RATE_GRACE_MS;
        slowSince = undefined;
        clearWindow();
    },
    // Each frame the room is played and drawn, given when the page's work on it started and ended (in milliseconds).
    noteFrame: (startedAt: number, endedAt: number): void =>
    {
        const frameMs = (lastFrameAt != undefined) ? startedAt - lastFrameAt : undefined;
        lastFrameAt = startedAt;
        if (frameMs == undefined || startedAt < measuredFrom)
            return;
        // Frames stopped coming (a hidden page, a sleeping computer), and come again as after a room appears.
        if (frameMs >= LOW_FRAME_RATE_WINDOW_MS)
        {
            FrameRateReportUtil.restart(startedAt);
            return;
        }

        frameCount += 1;
        windowMs += frameMs;
        busyMsSum += endedAt - startedAt;
        longestFrameMs = Math.max(longestFrameMs, frameMs);
        if (windowMs < LOW_FRAME_RATE_WINDOW_MS)
            return;

        const fps = frameCount * 1000 / windowMs;
        if (fps >= LOW_FRAME_RATE_FPS)
            slowSince = undefined;
        else
        {
            slowSince = slowSince ?? startedAt - windowMs;
            if (startedAt - lastReportedAt >= LOW_FRAME_RATE_REPORT_INTERVAL_MS)
            {
                lastReportedAt = startedAt;
                report(fps, startedAt - slowSince);
            }
        }
        clearWindow();
    },
}

let installed = false;
let measuredFrom = Number.POSITIVE_INFINITY;
let lastFrameAt: number | undefined = undefined;
let slowSince: number | undefined = undefined;
let lastReportedAt = Number.NEGATIVE_INFINITY;
let frameCount = 0;
let windowMs = 0;
let busyMsSum = 0;
let longestFrameMs = 0;
// A Chromium browser's; the others tell nothing of it.
let battery: {level: number, charging: boolean} | undefined = undefined;
let renderer = "";

function clearWindow(): void
{
    frameCount = 0;
    windowMs = 0;
    busyMsSum = 0;
    longestFrameMs = 0;
}

function report(fps: number, slowMs: number): void
{
    const {calls, triangles} = GraphicsManager.getGameRenderer().info.render;
    SocketsClient.emitFrameRateReportSignal(new FrameRateReportSignal({fps, longestFrameMs,
        busyMs: busyMsSum / frameCount, slowSeconds: slowMs / 1000,
        resolutionPercent: GraphicsManager.getResolutionScale() * 100, drawCalls: calls, triangles,
        editing: gameModeObservable.peek() == "edit", automated: navigator.webdriver === true,
        batteryPercent: (battery != undefined) ? battery.level * 100 : undefined, charging: battery?.charging,
        renderer: getRenderer()}));
}

function watchBattery(): void
{
    const getBattery = (navigator as Navigator & {getBattery?: () => Promise<{level: number, charging: boolean}>})
        .getBattery;
    getBattery?.call(navigator).then(manager => { battery = manager; }, () => {});
}

function getRenderer(): string
{
    if (renderer.length > 0)
        return renderer;
    const gl = GraphicsManager.getGameRenderer().getContext();
    renderer = String(gl.getParameter(gl.RENDERER) ?? "");
    // Most browsers name the GPU only through this extension, which Firefox, naming it anyway, warns of.
    if (renderer.length == 0 || renderer == "WebKit WebGL")
    {
        const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
        if (debugInfo != null)
            renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? renderer);
    }
    return renderer;
}

export default FrameRateReportUtil;
