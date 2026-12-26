# Frame Rate

Reference: @src/client/app.ts , @src/client/system/util/frameRateCapUtil.ts , @src/client/graphics/graphicsManager.ts , @src/client/system/util/frameRateReportUtil.ts , @src/server/user/util/frameRateLogUtil.ts , @src/shared/user/types/frameRateReportSignal.ts

The page plays and draws its room in one loop, which starts once a room is loaded and its shaders are compiled (see [materials_and_shaders.md](materials_and_shaders.md#precompiling)) and stops as the room is left.

## The loop
- One tick a frame drawn: the room is played, then drawn, by the time since the last tick.
- **The rate is capped in whole frames of the screen** (`FrameRateCapUtil`, `MAX_FRAMES_PER_SECOND`): a tick at every Nth, N the most that still gives the cap's rate, so ticks stay evenly apart. A screen under twice the cap is played at its own rate.
- The screen's rate is measured from the gaps between its frames' times: the mean of the short ones, since a frame the page was too busy for only makes a gap longer. Until it is measured, every frame is a tick.
- A tick is due by the screen's frames gone by, not by the calls made: after a tick that overran, the frames skipped are not waited out again.
- A tick's step is capped too, so frames slower than that slow the room down rather than let things leap.
- The `:debug` chat line shows the frame rate, beside the screen's, and what a frame draws.

## Adaptive resolution
- `GraphicsManager` lowers the drawing buffer's resolution when frames come slowly and raises it again, slowly, when they come fast, steered by the smoothed frame time within a band so it settles instead of oscillating.
- It stays between the device's pixel ratio, capped, and a floor. At the floor it has nothing left to give, and other costs yield instead (particle density, how much rain or snow is drawn).
- Frames long enough to be a pause (a hidden page, a room load, a restored context) say nothing of what drawing costs, and are not measured.
- An agent's camera page holds full resolution: its frames are pictures.

## Low frame rate reports
- A page tells the server when its frame rate stays under a line through a whole window (`FrameRateReportUtil`), at most once an interval while it does. The server logs it (`FrameRateLogUtil`), and `serverMonitor.js frames` sums the log up (see [workflow.md](../testing/playtest/workflow.md#servermonitorjs)).
- **Only the cost of playing a room counts.** Nothing is measured before the first room appears, nor for a grace after a room appears or appears again (a connection taken up in place), the page comes back into view or its WebGL context is restored. A pause in frames starts the count over the same way. Camera pages never report.
- **A report carries what may tell why**: the frame rate and the longest frame, the page's own work in a frame (near a whole frame, the page is what holds frames back; far under it, the GPU or the browser is), how long the rate has been low, the resolution as a share of its most, what the last frame drew, edit mode, whether a script drives the browser, the battery where the browser tells of it, and the GPU's name (a software renderer, such as SwiftShader, means none was used). The server adds the time, build, user, device and browser, and the room with how many are in it, or the single-player mode.
- A report is no sign of the user doing anything (see [user_state_management.md](../networking/user_state_management.md#server-upkeep)), and one made while the connection is down is let go, not sent late.
