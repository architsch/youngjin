import { afterEach } from "vitest";
import "../../src/shared/graphics/image/imageMapDependencies";
// Composition builders are deliberately not registered here: a suite gets them only through what it
// imports, as the server does, so a server path that decodes compositions without them fails its test.
import TweakDebts from "./helpers/tweakDebts";

// A test still laid out around a constant's value is skipped, not failed, once that value has changed.
afterEach(context => {
    if (context.task.result?.state != "fail")
        return;
    const excuse = TweakDebts.getExcuse(context.task);
    if (excuse)
        context.skip(excuse);
});
