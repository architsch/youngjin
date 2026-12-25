/** Which event sounds as what (see AudioTriggerUtil), with the audio itself stood in for. */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import * as THREE from "three";

const audio = vi.hoisted(() => ({fail: false,
    calls: [] as {method: string, clip: string, position?: {x: number, y: number, z: number}, options?: any,
        voice: {stops: number, positions: {x: number, y: number, z: number}[]}}[]}));
vi.mock("../../../src/client/audio/audioManager", () => {
    const record = (method: string, positioned: boolean) => (clip: string, ...rest: any[]) => {
        if (audio.fail)
            throw new Error("No sound today.");
        const voice = {stops: 0, positions: [] as {x: number, y: number, z: number}[], isEnded: () => false,
            stop() { ++this.stops; }, setPosition(position: {x: number, y: number, z: number}) { this.positions.push({...position}); }};
        audio.calls.push({method, clip, position: positioned ? {...rest[0]} : undefined,
            options: positioned ? rest[1] : rest[0], voice});
        return voice;
    };
    return {default: {play: record("play", false), playAt: record("playAt", true), playLoop: record("playLoop", false),
        playLoopAt: record("playLoopAt", true)}};
});
const me = vi.hoisted(() => ({userID: "me", playerObjectId: "my-player"}));
vi.mock("../../../src/client/app", () => ({default: {getUser: () => ({id: me.userID}),
    getCurrentRoom: () => ({id: "room"}), getWatchedUserID: () => ""}}));
vi.mock("../../../src/client/object/clientObjectManager", () => ({default: {
    getMyPlayer: () => ({params: {objectId: me.playerObjectId}}), setObjectTransform() {}}}));
vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    return {default: {getCamera: () => camera}};
});
vi.mock("../../../src/client/networking/client/socketsClient", () => ({default: {}}));
// The selection's own outlines, which would draw the stand-in selections below in a scene there isn't.
vi.mock("../../../src/client/graphics/types/gizmo/voxelQuadSelection", () => ({default: class {}}));
vi.mock("../../../src/client/graphics/types/gizmo/objectSelection", () => ({default: class {}}));

import { ARRIVAL_SOUND_RANGE, CANNON_EXPLOSION_VOLUME, CANNON_FIRE_VOLUME,
    CANNON_SOUND_RANGE, COLLECT_SOUND_RANGE, PITCH_VARIATION, SOUND_MOMENT_MS }
    from "../../../src/client/audio/util/audioTriggerUtil";
import AudioBundleMap from "../../../src/client/audio/maps/audioBundleMap";
import type VoxelQuadSelection from "../../../src/client/graphics/types/gizmo/voxelQuadSelection";
import type ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import FanGameObject from "../../../src/client/object/types/gameObject/fanGameObject";
import { cannonBallBurstObservable, cannonFiredObservable,
    dollarsSpentObservable, gameModeObservable, headlineMessageObservable, inventoryGainObservable,
    loginRewardStageObservable, numOpenPopupsObservable, objectCollectedObservable, objectEditObservable,
    objectSelectionObservable, roomTravelObservable, screenArrowTargetObservable,
    screenDiagramObservable, voxelQuadSelectionObservable }
    from "../../../src/client/system/clientObservables";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";

const AT = {x: 3, y: 1, z: 5};

function makeObject(objectType: string, sourceUserID: string = "someone", metadata: {[key: number]: string} = {},
    objectId: string = `${objectType}-1`): AddObjectSignal
{
    const signal = new AddObjectSignal("room", sourceUserID, sourceUserID, ObjectTypeConfigMap.getIndexByType(objectType),
        objectId, new ObjectTransform({...AT}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}));
    for (const [key, value] of Object.entries(metadata))
        signal.metadata[Number(key)] = new EncodableByteString(value);
    return signal;
}

function expectVaried(rate: number): void
{
    expect(Math.abs(rate - 1)).toBeLessThanOrEqual(PITCH_VARIATION);
}

// The moment over: what waited in it is heard, and what it held quiet may sound again. A millisecond past its end,
// since the clock here holds fractions, which round either way right at it.
function settle(): void
{
    vi.advanceTimersByTime(SOUND_MOMENT_MS + 1);
}

function clips(): string[]
{
    return audio.calls.map(call => call.clip);
}

function quad(quadIndex: number): VoxelQuadSelection
{
    return {quadIndex, voxel: {}} as unknown as VoxelQuadSelection;
}

function object(objectId: string): ObjectSelection
{
    return {gameObject: {params: {objectId}}} as unknown as ObjectSelection;
}

function arrow(targetElementId: string)
{
    return {targetElementId, arrowBias: "center" as const, arrowSide: "above" as const};
}

// One clock for the whole file, so that the moments of one test never reach into the next.
beforeAll(() => {
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout", "performance"]});
});

afterAll(() => {
    vi.useRealTimers();
});

beforeEach(() => {
    vi.advanceTimersByTime(10 * SOUND_MOMENT_MS);
    audio.calls.length = 0;
    audio.fail = false;
});

describe("which event sounds as what", () => {
    it("sounds a cannon's shot and its ball's burst where they are, at a volume and a range of their own, whatever " +
        "else the moment sounds", () => {
        const muzzle = {x: 7, y: 2, z: 9};
        cannonFiredObservable.set({position: muzzle, direction: {x: 1, y: 0, z: 0}});
        // In the moment of another sound, which holds no burst back.
        dollarsSpentObservable.set(5);
        cannonBallBurstObservable.set({position: AT});
        expect(audio.calls).toMatchObject([
            {method: "playAt", clip: "cannon/fire", position: muzzle,
                options: {volume: CANNON_FIRE_VOLUME, range: CANNON_SOUND_RANGE}},
            {method: "play", clip: "dollar/spend"},
            {method: "playAt", clip: "cannon/explosion", position: AT,
                options: {volume: CANNON_EXPLOSION_VOLUME, range: CANNON_SOUND_RANGE}}]);
        expectVaried(audio.calls[0].options.rate);
        expectVaried(audio.calls[2].options.rate);
    });

    it("sounds others coming and going where they do, never the user, nor a ghost", () => {
        objectEditObservable.set({kind: "add", object: makeObject("Player"), own: false});
        objectEditObservable.set({kind: "remove", object: makeObject("Player"), own: false});
        expect(audio.calls.map(call => [call.clip, call.position, call.options.range])).toEqual([
            ["room/arrive", AT, ARRIVAL_SOUND_RANGE], ["room/leave", AT, ARRIVAL_SOUND_RANGE]]);

        audio.calls.length = 0;
        objectEditObservable.set({kind: "add", object: makeObject("Player", me.userID), own: false});
        objectEditObservable.set({kind: "add", object: makeObject("Player", "admin",
            {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}), own: false});
        settle();
        expect(audio.calls).toEqual([]);
    });

    it("sounds the user's dollars reaching their count, others' where they collect them, and the day's reward as it shows", () => {
        inventoryGainObservable.set("SomethingElse");
        inventoryGainObservable.set(InventoryItemTypeEnumMap.Dollar);
        objectCollectedObservable.set(makeObject("DollarBill", ""));
        loginRewardStageObservable.set("waiting");
        loginRewardStageObservable.set("shown");
        expect(audio.calls).toMatchObject([{method: "play", clip: "dollar/gain"},
            {method: "playAt", clip: "dollar/gain", position: AT, options: {range: COLLECT_SOUND_RANGE}},
            {method: "play", clip: "dollar/reward"}]);
    });

    it("sounds nothing of the UI and the edit tools: popups, the selection, the tutorial's marks and the game mode", () => {
        const popups = numOpenPopupsObservable.peek();
        for (const set of [
            () => numOpenPopupsObservable.set(popups + 1), () => numOpenPopupsObservable.set(popups),
            () => gameModeObservable.set("edit"), () => gameModeObservable.set("play"),
            () => voxelQuadSelectionObservable.set(quad(40)), () => voxelQuadSelectionObservable.set(quad(41)),
            () => voxelQuadSelectionObservable.set(null), () => objectSelectionObservable.set(object("lamp-1")),
            () => objectSelectionObservable.set(null),
            () => headlineMessageObservable.set("Add a block."),
            () => screenArrowTargetObservable.set(arrow("addVoxelBlockButton")),
            () => screenDiagramObservable.set(null),
            () => headlineMessageObservable.set(null), () => screenArrowTargetObservable.set(null)])
        {
            set();
            settle();
        }
        expect(audio.calls).toEqual([]);
    });

    it("sounds a door shutting as the user leaves a room, and one opening on every arrival, once the first has shut", () => {
        const shutMs = 1000 * AudioBundleMap.clips["room/leave"].duration;
        roomTravelObservable.set({kind: "leave", roomID: "hub"});
        roomTravelObservable.set({kind: "arrive", roomID: "garden"});
        vi.advanceTimersByTime(shutMs - 1);
        expect(clips()).toEqual(["room/leave"]);
        vi.advanceTimersByTime(1);
        expect(clips()).toEqual(["room/leave", "room/arrive"]);

        // Back into the same room, as a connection taken up again comes, with no door to wait for.
        audio.calls.length = 0;
        settle();
        roomTravelObservable.set({kind: "arrive", roomID: "garden"});
        expect(clips()).toEqual(["room/arrive"]);

        // Off again before the arrival is heard: only the last is, after the last door.
        audio.calls.length = 0;
        settle();
        roomTravelObservable.set({kind: "leave", roomID: "garden"});
        roomTravelObservable.set({kind: "arrive", roomID: "hub"});
        vi.advanceTimersByTime(shutMs / 2);
        roomTravelObservable.set({kind: "leave", roomID: "hub"});
        roomTravelObservable.set({kind: "arrive", roomID: "garden"});
        vi.advanceTimersByTime(shutMs - 1);
        expect(clips()).toEqual(["room/leave", "room/leave"]);
        vi.advanceTimersByTime(1);
        expect(clips()).toEqual(["room/leave", "room/leave", "room/arrive"]);
        expect(audio.calls.every(call => call.method == "play")).toBe(true);
    });
});

describe("one action, one sound", () => {
    it("hears the sounds of a moment as one, the first of them, and each again once it is over", () => {
        // Dollars spent twice at once, and the day's reward shown in the same moment.
        dollarsSpentObservable.set(5);
        dollarsSpentObservable.set(5);
        loginRewardStageObservable.set("shown");
        settle();
        expect(clips()).toEqual(["dollar/spend"]);

        loginRewardStageObservable.set("shown");
        settle();
        dollarsSpentObservable.set(5);
        expect(clips()).toEqual(["dollar/spend", "dollar/reward", "dollar/spend"]);
    });
});

describe("a fan's own sound", () => {
    it("is its wind from where it stands, moving with it, until it goes", async () => {
        const facing = {x: 0, y: 0, z: 1};
        const params = makeObject("Fan");
        params.transform = new ObjectTransform({...AT}, facing, {x: 1, y: 1, z: 1});
        // Its housing, blades and wind are its components', which play no part here.
        const fan = Object.assign(Object.create(FanGameObject.prototype), {params, components: {},
            obj: new THREE.Object3D(), instancedMeshComposer: {rebuildParts() {}}}) as FanGameObject;
        await fan.onSpawn();
        expect(audio.calls).toMatchObject([{method: "playLoopAt", clip: "fan/wind"}]);

        const [wind] = audio.calls;
        params.transform = new ObjectTransform({...AT, x: AT.x + 2}, facing, {x: 1, y: 1, z: 1});
        fan.onTransformChanged(false);
        expect(wind.voice.positions).toEqual([{...wind.position!, x: wind.position!.x + 2}]);

        await fan.onDespawn();
        expect(wind.voice.stops).toBe(1);
        expect(audio.calls.length).toBe(1);
    });
});

