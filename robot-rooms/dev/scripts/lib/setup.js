// Arranges the scene a run acts in: where the player stands and where the camera looks from. The other
// half of interact.js, and the split is deliberate: this never clicks, selects or edits (a run that could
// place a door by asking proves nothing about placing doors). It saves the time and variance of walking.

const BRIDGE = "__thingspool_setup";

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Placements and views apply on the next frame, so reads wait this long.
const SETTLE_MS = 250;

async function hasSetup(page)
{
    return page.evaluate((name) => typeof window[name] === "object" && window[name] !== null, BRIDGE);
}

// Absent while the page boots, or on public-site builds (like the read-only bridge).
async function waitForSetup(page, timeout = 30_000)
{
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeout)
    {
        if (await hasSetup(page)) return true;
        await sleep(250);
    }
    throw new Error(
        `The setup bridge (window.${BRIDGE}) never appeared. Either the page did not finish ` +
        `loading within ${timeout}ms, or this build was served by the public site, which does not ` +
        `install it.`);
}

// Unwraps the bridge's error sentence from Playwright's wrapper, since it's how callers learn why a call
// failed.
async function call(page, method, ...args)
{
    try
    {
        return await page.evaluate(({name, method, args}) => window[name][method](...args),
            {name: BRIDGE, method, args});
    }
    catch (err)
    {
        const message = String(err && err.message ? err.message : err);
        const inner = message.match(/Error: ([^\n]+)/);
        throw new Error(`setup.${method} failed: ${inner ? inner[1] : message}`);
    }
}

// ─── Where the player is ────────────────────────────────────────────────

const pose = (page) => call(page, "pose");

// Every standable spot, nearest first, read from the room's grid. Two storeys can return the same cell
// twice; `collisionLayer` distinguishes them and narrows the result.
const standingSpots = (page, options) => call(page, "standingSpots", options || {});

// ─── Putting it where the shot needs it ─────────────────────────────────

/**
 * Stands the player at a point, optionally turned to a heading (`faceX`, `faceZ`: a direction, not a point to
 * face, which `face` and `vantage` take). Returns the pose actually reached (assert on that).
 */
async function place(page, x, z, options = {})
{
    const {faceX, faceZ, collisionLayer} = options;
    const result = await call(page, "place", x, z, {faceX, faceZ, collisionLayer});
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

/** Turns the player to face a point in the room, without moving him. */
async function face(page, x, z, options = {})
{
    const result = await call(page, "face", x, z);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

/** The same turn as an absolute heading, in degrees clockwise from +Z. */
async function faceDeg(page, headingDeg, options = {})
{
    const result = await call(page, "faceDeg", headingDeg);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

// The layer between the two storeys (the game's STOREY_FLOOR_COLLISION_LAYER).
const STOREY_FLOOR_LAYER = 7;

const isUpstairs = (collisionLayer) => collisionLayer >= STOREY_FLOOR_LAYER;

/**
 * Stands the player on the standable spot nearest a ring `distance` from a point, facing it (the usual
 * shot setup: the subject is rarely standable, and a subject in a corner still gets a vantage). The distance
 * is measured on the plan, and the player keeps to the storey he is on unless given a `collisionLayer`.
 */
async function vantage(page, target, options = {})
{
    const distance = options.distance === undefined ? 4 : options.distance;
    // The whole room's: they come nearest first, so any limit could stop short of the ring.
    let spots = await standingSpots(page, {
        near: {x: target.x, z: target.z},
        collisionLayer: options.collisionLayer,
        limit: Infinity,
    });
    if (options.collisionLayer == undefined)
    {
        const upstairs = isUpstairs((await pose(page)).collisionLayer);
        spots = spots.filter(spot => isUpstairs(spot.collisionLayer) == upstairs);
    }
    if (spots.length == 0)
    {
        throw new Error(`Nowhere to stand for a view of (${target.x}, ${target.z}) on ` +
            (options.collisionLayer == undefined
                ? `the player's storey (give a collisionLayer for the other one).`
                : `layer ${options.collisionLayer}.`));
    }

    // Nearest to the ring, not the subject: standing on it isn't a view of it.
    let best = spots[0];
    let bestError = Infinity;
    for (const spot of spots)
    {
        const error = Math.abs(spot.distance - distance);
        if (error < bestError) { bestError = error; best = spot; }
    }

    return place(page, best.x, best.z, {
        collisionLayer: best.collisionLayer,
        faceX: target.x - best.x,
        faceZ: target.z - best.z,
        settleMs: options.settleMs,
    });
}

// ─── Where the camera looks from ────────────────────────────────────────

/**
 * Sets the orbit camera's view: `azimuthDeg` around the vertical, `polarDeg` from straight up, `zoom` from
 * 0 (farthest) to 1 (closest); omitted fields keep their values. The orbit belongs to edit mode; in play
 * mode the view applies when edit mode is next entered (call `Interact.ensureEditMode` first if needed).
 */
async function look(page, view, options = {})
{
    const result = await call(page, "look", view);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

/** Holds the orbit on a point of the room rather than on whatever is selected. */
async function lookAt(page, x, y, z, options = {})
{
    const result = await call(page, "lookAt", x, y, z);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

const clearLookAt = (page) => call(page, "clearLookAt");

/** The orbit's current view in `look`'s units, for swinging relative to where edit mode opened. */
const view = (page) => call(page, "view");

/** A swing relative to the view the mode opened at, which is the one a shot is usually composed as. */
async function swing(page, {azimuthDeg = 0, polarDeg, zoom} = {}, options = {})
{
    const current = await view(page);
    return look(page, {
        azimuthDeg: current.azimuthDeg + azimuthDeg,
        polarDeg: polarDeg === undefined ? current.polarDeg : polarDeg,
        zoom: zoom === undefined ? current.zoom : zoom,
    }, options);
}

// A cell of the room's grid is half a world unit wide (the game's VOXEL_CELL_SIZE), as a layer is high.
const CELL_SIZE = 0.5;

// ─── The sandbox: building the set instead of finding one ───────────────
// An empty single-player room with a free camera, where a local run builds what it needs instead of
// going and finding it (see playtest/sandboxRunner.js). Only the set is staged: everything standing in
// it is spawned, drawn and lit by the real game.

/** Whether this page is in the sandbox, so a script can branch instead of failing on its first build. */
const sandboxActive = (page) => callSandbox(page, "active");

/**
 * Where the free camera stands and what it aims at, in world coordinates. Either may be given alone
 * (moving without re-aiming dollies or lifts the shot).
 */
async function camera(page, view_, options = {})
{
    const result = await callSandbox(page, "camera", view_);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

/** Where the free camera is now, for composing off the view it already has. */
const cameraPose = (page) => callSandbox(page, "cameraPose");

/** "firstPerson" to look through the player's eyes and walk (keys steer), or "free" to go back. */
async function cameraMode(page, type, options = {})
{
    const result = await callSandbox(page, "cameraMode", type);
    await sleep(options.settleMs === undefined ? SETTLE_MS : options.settleMs);
    return result;
}

/**
 * Stands a box of blocks: a corner cell (`row`, `col`, `collisionLayer`) and a size (`rows`, `cols`,
 * `layers`, each defaulting to one), finished in `textureIndex` of the room's pack. A cell is half a world
 * unit wide and a layer as high, so a block is a cube of that size: two rows or columns to the world unit.
 */
const addBlocks = (page, region) => callSandbox(page, "addBlocks", region);

/** Takes the same kind of box away again. */
const removeBlocks = (page, region) => callSandbox(page, "removeBlocks", region);

/**
 * Sets the texture pack, re-dressing everything standing. With no argument, reports the current pack and
 * those available.
 */
const texturePack = (page, path) => callSandbox(page, "texturePack", path);

/** The game's own `{floor, ceiling, wall, prop}` texture sets; dress sets from these rather than freehand indices. */
const palettes = (page, texturePackPath) => callSandbox(page, "palettes", texturePackPath);

/** The paintings a canvas can carry, each with its title and painter. */
const pictures = (page) => callSandbox(page, "pictures");

/**
 * The set's atmosphere (ambient light, head lamp, fog):
 *
 *   roomLighting({headLightPowerStep: 0})            // the room lit only by its own lamps
 *   roomLighting({fogColorIndex: 6, fogFarStep: 30}) // air the far wall recedes into
 *
 * Colors are palette positions; everything else is a step in [0, maxStep]. With no argument, reports the
 * current lighting, both palettes and the maximum.
 */
const roomLighting = (page, prefs) => callSandbox(page, "roomLighting", prefs);

/**
 * The door finishes, in the order the finish list shows them, ready to pass as metadata (otherwise a door's
 * finish is random per id):
 *
 *   const styles = await setup.doorStyles();
 *   addObject({type: "Door", ...wall, col: 14, metadata: {Label: "Cellar", ...styles[3]}})
 */
const doorStyles = (page) => callSandbox(page, "doorStyles");

/**
 * The canvas frames, in the order the frame list shows them (the first is no frame at all), ready to pass as
 * metadata (otherwise a canvas's frame is random per id):
 *
 *   const frames = await setup.canvasFrameStyles();
 *   addObject({type: "Canvas", ...wall, col: 14, metadata: {ImagePath: "1/14", ...frames[2]}})
 */
const canvasFrameStyles = (page) => callSandbox(page, "canvasFrameStyles");

/**
 * Attaches a canvas, a prop, a door, a lamp, a fan, a label or a mirror to a cell's face:
 *
 *   addObject({type: "Canvas", row, col, face: "-z", collisionLayer: 2, metadata: {ImagePath: "1/14"}})
 *   addObject({type: "Prop", row, col, face: "-z", collisionLayer: 1, metadata: {ImagePath: "2/4"}})
 *   addObject({type: "Door", row, col, face: "+x", metadata: {Label: "Library"}})
 *   addObject({type: "Lamp", row, col, face: "+y", collisionLayer: -1})   // on the room's floor
 *   addObject({type: "Fan", row, col, face: "+x", collisionLayer: 3, metadata: {ForceProperties: "("}})   // three blades
 *   addObject({type: "Label", row, col, face: "-z", collisionLayer: 2, metadata: {Label: "Reading Room"}})
 *   addObject({type: "Mirror", row, col, face: "+x", collisionLayer: 4})   // in a frame of its own, seeded by its id
 *   addObject({type: "ZoneRent", row, col, face: "-z", collisionLayer: 4,   // a rent kiosk: its fee, then its home's name,
 *       metadata: {ZoneRent: "30\nHome 1"}})                                // then when a rent ends (ms) and who rents it
 *
 * `face` is `-x`, `+x`, `-z` or `+z` for a wall, where `collisionLayer` is the height on it, or `+y` / `-y`
 * for the top / underside of the block on `collisionLayer`; below the lowest layer is the room's floor, and the
 * highest layer's blocks are its ceiling. Doors and labels go on walls only. A door ignores the layer and stands
 * on the floor unless given a `y`. Each goes up at the size the game adds it at (a lamp a world unit wide and one layer
 * tall, or one block square where only that fits; a canvas a world unit square, then one layer tall, then one
 * block square, whichever first fits on the spot; a prop its image's size; a fan always a world unit square; see
 * `resizeObject` for others). It is centred on the cell's face, so one a world unit wide reaches half a cell past
 * the cell on either side and needs wall behind all of that. Metadata uses the game's key names (`pictures` lists
 * the images, with the type that shows each; a fan's `ForceProperties` is one character, its strength counted up
 * from `!`: `$` is 3 for one blade, `&` 5 for two and `(` 7 for three); returns the object's id.
 */
const addObject = (page, spec) => callSandbox(page, "addObject", spec);

/**
 * Resizes a standing object, in multiples of its type's step (a canvas goes from 0.5 to its maxScale in
 * halves; a prop showing an image is pinned to that image's size):
 *
 *   resizeObject({objectId, x: 2.5, y: 1.5})
 *
 * Any axis left out keeps its scale. The game's placement rule applies, so an object with no room to
 * grow into keeps the size it had; the returned scale and world size are what it ended up with.
 */
const resizeObject = (page, spec) => callSandbox(page, "resizeObject", spec);

/** Takes one down again, by the id `addObject` gave back. */
const removeObject = (page, objectId) => callSandbox(page, "removeObject", objectId);

/**
 * Replaces the room's restricted zones and returns them; with no argument it only reports. Each is a volume
 * of whole cells kept for a user: from floor to ceiling unless its layers are given, and for nobody ("*")
 * unless a user's name is. A `name` makes it one home with the other zones of that name, which a rent kiosk
 * naming it rents out:
 *
 *   restrictedZones([{rowMin: 28, rowMax: 43, colMin: 30, colMax: 45}])
 *   restrictedZones([{rowMin: 28, rowMax: 43, colMin: 30, colMax: 45,
 *       collisionLayerMin: 0, collisionLayerMax: 5, userName: "DevMember1"}])
 *   restrictedZones([{rowMin: 28, rowMax: 43, colMin: 30, colMax: 45, name: "Home 1"}])
 *
 * **Outlines are drawn in edit mode only.** Lay the zones, then `ctx.clickId("gameModeToggleSwitch")`;
 * the sandbox camera ignores the selection, so the composed frame survives.
 */
const restrictedZones = (page, zones) => callSandbox(page, "restrictedZones", zones);

/**
 * Shows (`true`) or hides (`false`) the room's volumes in edit mode, with the tool that adds one to a selected
 * face, and returns which; with no argument it only reports. They are hidden until asked for: here by this, and
 * in a room with the debug panel by its `volumes on` and `volumes off` commands.
 */
const volumes = (page, shown) => callSandbox(page, "volumes", shown);

/**
 * Empties the set back to bare floor and puts the camera back, between one shot and the next. The ceiling, which
 * is the blocks of the highest layer, is left as it is: a hole made in it is closed by adding them again.
 */
const clearSandbox = (page) => callSandbox(page, "clear");

/**
 * Stands a room: four walls around a floor rectangle, given in cells. `open` names sides to omit (`["-z"]`
 * for a room the camera looks into), `layers` is wall height in collision layers, `thickness` is how many
 * cells thick the walls are (two by default, as a generated room's boundary wall is), and
 * `floorTextureIndex` lays a floor of another material. Returns the inside rectangle.
 */
async function stage(page, spec)
{
    const {row, col, rows = 16, cols = 16, layers = 6, thickness = 2,
        wallTextureIndex = 0, floorTextureIndex, open = []} = spec;

    if (floorTextureIndex !== undefined)
    {
        await addBlocks(page, {row, col, rows, cols, collisionLayer: 0, layers: 1,
            textureIndex: floorTextureIndex});
    }

    // A laid floor is a block layer on the room's own, so the walls start above it.
    const base = floorTextureIndex === undefined ? 0 : 1;
    const walls = {
        "-z": {row, col, rows: thickness, cols},
        "+z": {row: row + rows - thickness, col, rows: thickness, cols},
        "-x": {row, col, rows, cols: thickness},
        "+x": {row, col: col + cols - thickness, rows, cols: thickness},
    };
    for (const [side, box] of Object.entries(walls))
    {
        if (open.includes(side))
            continue;
        await addBlocks(page, {...box, collisionLayer: base, layers, textureIndex: wallTextureIndex});
    }

    return {
        row, col, rows, cols,
        floorY: base * 0.5,
        centre: {x: CELL_SIZE * (col + cols / 2), z: CELL_SIZE * (row + rows / 2)},
        inside: {row: row + thickness, col: col + thickness, rows: rows - 2 * thickness, cols: cols - 2 * thickness},

        // Each wall's innermost cells and inward face. Hanging on the cell in front of a wall silently hangs
        // on nothing, so spread one of these into `addObject` and choose only the position along the wall:
        //
        //   addObject({type: "Door", ...stage.walls["+z"], col: 15, metadata: {Label: "Cellar"}})
        walls: {
            "-z": {row: row + thickness - 1, face: "+z"},
            "+z": {row: row + rows - thickness, face: "-z"},
            "-x": {col: col + thickness - 1, face: "+x"},
            "+x": {col: col + cols - thickness, face: "-x"},
        },
    };
}

// Sandbox methods live under a group on the bridge; errors are unwrapped as in `call` (e.g. "this is not
// the sandbox room").
async function callSandbox(page, method, ...args)
{
    try
    {
        return await page.evaluate(({name, method, args}) => window[name].sandbox[method](...args),
            {name: BRIDGE, method, args});
    }
    catch (err)
    {
        const message = String(err && err.message ? err.message : err);
        const inner = message.match(/Error: ([^\n]+)/);
        throw new Error(`setup.sandbox.${method} failed: ${inner ? inner[1] : message}`);
    }
}

module.exports = {
    BRIDGE,
    hasSetup, waitForSetup, call,
    pose, standingSpots,
    place, face, faceDeg, vantage,
    look, view, swing, lookAt, clearLookAt,
    sandboxActive, camera, cameraPose, cameraMode, addBlocks, removeBlocks, clearSandbox, roomLighting,
    texturePack, palettes, pictures, doorStyles, canvasFrameStyles, addObject, resizeObject, removeObject,
    restrictedZones, volumes, stage,
    sleep,
};
