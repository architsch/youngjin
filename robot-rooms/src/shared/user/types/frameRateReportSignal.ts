import BufferState from "../../networking/types/bufferState";
import EncodableData from "../../networking/types/encodableData";
import EncodableByteString from "../../networking/types/encodableByteString";
import EncodableRawByteNumber from "../../networking/types/encodableRawByteNumber";
import EncodableRaw2ByteNumber from "../../networking/types/encodableRaw2ByteNumber";
import EncodableRaw4ByteNumber from "../../networking/types/encodableRaw4ByteNumber";
import NumUtil from "../../math/util/numUtil";

// A page's word that its frame rate has stayed too low (see FrameRateReportUtil), with what may tell why.
export default class FrameRateReportSignal extends EncodableData
{
    static readonly MAX_RENDERER_LENGTH = 128;

    // Frames per second through the window that was too slow, and the longest of its frames.
    fps: number;
    longestFrameMs: number;
    // The page's own work in a frame, on average: near a whole frame, the page is what holds frames back; far under it,
    // the GPU or the browser is.
    busyMs: number;
    slowSeconds: number;
    // The resolution drawn at, as a share of the most the page draws at (see GraphicsManager).
    resolutionPercent: number;
    // What the last frame drew.
    drawCalls: number;
    triangles: number;
    editing: boolean;
    // Whether a script drives the browser (a playtest's, say).
    automated: boolean;
    // Where the browser tells them.
    batteryPercent: number | undefined;
    charging: boolean | undefined;
    // The GPU, as the browser names it.
    renderer: string;

    constructor(report: {fps: number, longestFrameMs: number, busyMs: number, slowSeconds: number,
        resolutionPercent: number, drawCalls: number, triangles: number, editing: boolean, automated: boolean,
        batteryPercent: number | undefined, charging: boolean | undefined, renderer: string})
    {
        super();
        this.fps = report.fps;
        this.longestFrameMs = report.longestFrameMs;
        this.busyMs = report.busyMs;
        this.slowSeconds = report.slowSeconds;
        this.resolutionPercent = report.resolutionPercent;
        this.drawCalls = report.drawCalls;
        this.triangles = report.triangles;
        this.editing = report.editing;
        this.automated = report.automated;
        this.batteryPercent = report.batteryPercent;
        this.charging = report.charging;
        this.renderer = report.renderer;
    }

    encode(bufferState: BufferState)
    {
        new EncodableRawByteNumber(whole(this.fps, EncodableRawByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRaw2ByteNumber(whole(this.longestFrameMs, EncodableRaw2ByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRaw2ByteNumber(whole(this.busyMs, EncodableRaw2ByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRaw2ByteNumber(whole(this.slowSeconds, EncodableRaw2ByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRawByteNumber(whole(this.resolutionPercent, 100)).encode(bufferState);
        new EncodableRaw2ByteNumber(whole(this.drawCalls, EncodableRaw2ByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRaw4ByteNumber(whole(this.triangles, EncodableRaw4ByteNumber.MAX_VALUE)).encode(bufferState);
        new EncodableRawByteNumber(this.editing ? 1 : 0).encode(bufferState);
        new EncodableRawByteNumber(this.automated ? 1 : 0).encode(bufferState);
        new EncodableRawByteNumber((this.batteryPercent != undefined) ? whole(this.batteryPercent, 100) : UNKNOWN)
            .encode(bufferState);
        new EncodableRawByteNumber((this.charging != undefined) ? (this.charging ? 1 : 0) : UNKNOWN).encode(bufferState);
        new EncodableByteString(this.renderer.slice(0, FrameRateReportSignal.MAX_RENDERER_LENGTH)).encode(bufferState);
    }

    static decode(bufferState: BufferState): EncodableData
    {
        const byte = () => (EncodableRawByteNumber.decode(bufferState) as EncodableRawByteNumber).n;
        const twoBytes = () => (EncodableRaw2ByteNumber.decode(bufferState) as EncodableRaw2ByteNumber).n;
        const fps = byte();
        const longestFrameMs = twoBytes();
        const busyMs = twoBytes();
        const slowSeconds = twoBytes();
        const resolutionPercent = byte();
        const drawCalls = twoBytes();
        const triangles = (EncodableRaw4ByteNumber.decode(bufferState) as EncodableRaw4ByteNumber).n;
        const editing = byte() == 1;
        const automated = byte() == 1;
        const batteryPercent = byte();
        const charging = byte();
        const renderer = (EncodableByteString.decode(bufferState) as EncodableByteString).str
            .slice(0, FrameRateReportSignal.MAX_RENDERER_LENGTH);
        return new FrameRateReportSignal({fps, longestFrameMs, busyMs, slowSeconds, resolutionPercent, drawCalls,
            triangles, editing, automated, batteryPercent: (batteryPercent <= 100) ? batteryPercent : undefined,
            charging: (charging <= 1) ? charging == 1 : undefined, renderer});
    }
}

// A byte too large for a percent or a yes/no.
const UNKNOWN = EncodableRawByteNumber.MAX_VALUE;

function whole(n: number, max: number): number
{
    return Number.isFinite(n) ? NumUtil.clampInRange(Math.round(n), 0, max) : 0;
}
