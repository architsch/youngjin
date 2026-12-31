/**
 * Play vs. edit mode (see @docs/gameplay/game_mode.md). Browser-bound client modules are stubbed, and so is the view's
 * raycast wherever edit mode is entered; generation, selection, framing and the raycast itself run for real.
 */
import { describe, it, expect, beforeEach, afterEach, vi, Mock } from "vitest";

vi.mock("../../../src/client/graphics/graphicsManager", async () => {
    const THREE = await import("three");
    const camera = new THREE.PerspectiveCamera();
    const scene = new THREE.Scene();
    // Voxel edits invalidate the light map (see LightBlockMap); a stub suffices.
    const lightBlockMap = { requestRecomputation() {}, resetForRoom(_voxels?: unknown) {},
        getNearbyLightAt(_worldPos: unknown, out: any) { return out.setRGB(0, 0, 0); } };
    // Where a pointer event's coordinates are measured from (see PointerCoordUtil).
    const canvas = { getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}) };
    return { default: { getCamera: () => camera, getScene: () => scene, getGameCanvas: () => canvas,
        getLightBlockMap: () => lightBlockMap,
        setViewReferenceOffset: () => {}, setPointLightSurroundings: () => {},
        setRoomLightingPrefs: () => {} } };
});

vi.mock("../../../src/client/app", () => ({
    default: {
        getCurrentRoom: vi.fn(),
        getVoxelQuads: vi.fn(),
        getUser: vi.fn(),
        getEnv: vi.fn(),
        getWatchedUserID: () => "",
    },
}));

vi.mock("../../../src/client/graphics/types/gizmo/generic/worldSpaceOutlineRect", () => ({
    default: class WorldSpaceOutlineRectStub
    {
        static async create() { return new WorldSpaceOutlineRectStub(); }
        addToParent() {}
        setTransform() {}
        setTransformRaw() {}
        setVisible() {}
        dispose() {}
    },
}));

// Imported by the modules under test; nothing here needs a running game.
vi.mock("../../../src/client/object/clientObjectManager", () => ({
    default: { getMyPlayer: vi.fn(), getPlayerOfUser: vi.fn(), getObjectById: vi.fn() },
}));

import * as THREE from "three";
import App from "../../../src/client/app";
import GameObject from "../../../src/client/object/types/gameObject/gameObject";
import VoxelGameObject from "../../../src/client/object/types/gameObject/voxelGameObject";
import ObjectSelection from "../../../src/client/graphics/types/gizmo/objectSelection";
import VoxelQuadSelection from "../../../src/client/graphics/types/gizmo/voxelQuadSelection";
import WorldSpaceSelectionUtil from "../../../src/client/graphics/util/worldSpaceSelectionUtil";
import CameraMode from "../../../src/client/graphics/types/cameraMode";
import ObjectHit from "../../../src/client/graphics/types/objectHit";
import GameModeUtil from "../../../src/client/system/util/gameModeUtil";
import UserMonitorSelectionUtil from "../../../src/client/system/util/userMonitorSelectionUtil";
import OwnIdentityUtil from "../../../src/client/ui/util/ownIdentityUtil";
import ClientObjectManager from "../../../src/client/object/clientObjectManager";
import SinglePlayerActionMap from "../../../src/client/singlePlayer/maps/singlePlayerActionMap";
import PlayerGameObject from "../../../src/client/object/types/gameObject/playerGameObject";
import PlayerCamera from "../../../src/client/object/components/helpers/player/playerCamera";
import PlayerPointerInput from "../../../src/client/object/components/helpers/player/playerPointerInput";
// The client's config of a player's character, which registers itself on load (see ObjectTypeClientConfigMap): who may
// select one is read off it.
import "../../../src/client/object/types/objectTypeClientConfig/playerObjectTypeClientConfig";
import { cameraModeObservable, clientFeatureFlagsObservable, editModeOpeningOverrideObservable,
    gameModeObservable, notificationMessageObservable,
    objectSelectionObservable,
    orbitCameraAngleHoldRequestObservable, orbitCameraDistanceRangeRequestObservable,
    orbitCameraTargetOverrideObservable, orbitCameraViewRequestObservable, voxelQuadSelectionObservable } from "../../../src/client/system/clientObservables";
import { FeatureFlag } from "../../../src/shared/system/types/featureFlag";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import { PLAYER_HEIGHT } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MIN, GENERATED_WALL_THICKNESS, NUM_VOXEL_ROWS, STOREY_FLOOR_COLLISION_LAYER,
    UNIT_VEC3 } from "../../../src/shared/system/sharedConstants";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";
import Room from "../../../src/shared/room/types/room";
import User from "../../../src/shared/user/types/user";
import { createRoom, floorQuadIndexOf, isQuadVisible, quadIndexOf,
    voxelAt } from "../helpers/selectionHarness";
import { createMockUser } from "../helpers/mockUser";
import VoxelQuadInstanceUtil from "../../../src/client/voxel/util/voxelQuadInstanceUtil";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";

const ROOM_ID = "game-mode-room";

// The boundary wall on the room's north side: the innermost of its rows of voxels, and the plane their inner
// faces lie in, looking toward +z.
const WALL_ROW = GENERATED_WALL_THICKNESS - 1;

let room: Room;

/** Somebody who owns the named room and nothing else — "" for somebody who owns nothing at all. */
function userOwning(ownedRoomID: string): User
{
    const {user} = createMockUser();
    user.ownedRoomID = ownedRoomID;
    return user;
}

/** An unresized transform at a place, which is what the framing and outline rules read a size from. */
function unitTransform(x: number, y: number, z: number): ObjectTransform
{
    return new ObjectTransform({x, y, z}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3});
}

/** A stand-in for the user's own character: only what the framing rules actually read of it. */
function makeCharacter(): GameObject
{
    return {
        params: { objectTypeIndex: ObjectTypeConfigMap.getIndexByType("Player"),
            transform: unitTransform(10.5, 0.5 * PLAYER_HEIGHT, 10.5) },
        position: new THREE.Vector3(10.5, 0.5 * PLAYER_HEIGHT, 10.5),
        direction: new THREE.Vector3(0, 0, 1),
    } as unknown as GameObject;
}

/** A picture hanging on a wall, which anyone may select. */
function makePicture(): GameObject
{
    const picture = {
        params: { objectTypeIndex: ObjectTypeConfigMap.getIndexByType("Canvas"),
            transform: unitTransform(10.5, 1.5, 0.01) },
        position: new THREE.Vector3(10.5, 1.5, 0.01),
        direction: new THREE.Vector3(0, 0, 1),
        quaternion: new THREE.Quaternion(),
        trySelect: (): boolean => ObjectSelection.trySelect(picture as unknown as GameObject),
    };
    return picture as unknown as GameObject;
}

/** A helper, which nobody but an admin may select. */
function makeHelper(): GameObject
{
    return {
        params: { objectTypeIndex: ObjectTypeConfigMap.getIndexByType("Npc"),
            transform: unitTransform(0, 0, 0) },
        trySelect: (): boolean => false,
    } as unknown as GameObject;
}

/** An object as a line of sight meets it. */
function hitOn(gameObject: GameObject): ObjectHit
{
    return {gameObject, instanceId: -1};
}

type LineOfSightCast = (maxDistance: number, pitchDownAngle: number) => ObjectHit[];

/** A view whose line of sight meets these straight ahead, and nothing when tilted toward the ground. */
function lookingAt(...hits: ObjectHit[]): LineOfSightCast
{
    return (_maxDistance, pitchDownAngle) => (pitchDownAngle == 0) ? hits : [];
}

// Quads given an instance by hitOnVoxelQuad, released after each test.
const boundInstances: {quadIndex: number, instanceId: number}[] = [];

/** A voxel quad as a line of sight meets it: the room's voxels, hit on the instance drawing that quad. */
function hitOnVoxelQuad(quadIndex: number): ObjectHit
{
    const instanceId = boundInstances.length;
    VoxelQuadInstanceUtil.bind(quadIndex, instanceId);
    boundInstances.push({quadIndex, instanceId});

    // A real VoxelGameObject, so the quad is selected exactly as a real one selects it.
    const gameObject = Object.assign(Object.create(VoxelGameObject.prototype), {
        params: { objectTypeIndex: ObjectTypeConfigMap.getIndexByType("Voxel") },
        voxels: room.voxelGrid.voxels,
    }) as VoxelGameObject;
    return {gameObject, instanceId};
}

/** Selects a quad the way a click on it does, i.e. through the rules under test. */
function selectQuad(row: number, col: number, quadIndex: number): boolean
{
    return VoxelQuadSelection.trySelect(voxelAt(room, row, col), quadIndex);
}

/** Clicks a voxel quad through the full click path (mode and permission checks included). */
function clickVoxel(row: number, col: number, quadIndex: number): void
{
    // A click names a mesh instance, so the quad must hold one (see VoxelQuadInstanceUtil).
    const instanceId = 0;
    VoxelQuadInstanceUtil.bind(quadIndex, instanceId);
    try
    {
        // A real VoxelGameObject, so the click is handled exactly as a real one.
        const voxelTypeIndex = ObjectTypeConfigMap.getIndexByType("Voxel");
        const clicked = Object.assign(Object.create(VoxelGameObject.prototype), {
            params: { objectTypeIndex: voxelTypeIndex, metadata: {} },
            config: ObjectTypeConfigMap.getConfigByIndex(voxelTypeIndex),
            voxels: room.voxelGrid.voxels,
        }) as VoxelGameObject;
        clicked.onClick(instanceId, new THREE.Vector3(VoxelQueryUtil.getWorldXAtVoxelColCenter(col), 0,
            VoxelQueryUtil.getWorldZAtVoxelRowCenter(row)));
    }
    finally
    {
        VoxelQuadInstanceUtil.unbind(quadIndex, instanceId);
    }
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const flag of [FeatureFlag.DisableAllSelectionChange, FeatureFlag.DisableVoxelQuadSelectionChange,
        FeatureFlag.DisableObjectSelectionChange, FeatureFlag.DisableGameModeTransition])
    {
        clientFeatureFlagsObservable.tryRemove(flag);
    }
    voxelQuadSelectionObservable.set(null);
    objectSelectionObservable.set(null);
    gameModeObservable.set("play");
    cameraModeObservable.set({type: "firstPerson"});
    orbitCameraTargetOverrideObservable.set(null);
    orbitCameraDistanceRangeRequestObservable.set(null);
    orbitCameraAngleHoldRequestObservable.set(false);
    orbitCameraViewRequestObservable.set(null);
    editModeOpeningOverrideObservable.set(null);
    notificationMessageObservable.set(null);

    // A hub, which belongs to nobody. The test about somebody else's room makes one of its own below.
    (App.getUser as Mock).mockReturnValue(userOwning(""));
    room = createRoom(ROOM_ID);
    (App.getCurrentRoom as Mock).mockReturnValue(room);
    (App.getVoxelQuads as Mock).mockReturnValue(room.voxelQuads);
});

afterEach(() => {
    for (const {quadIndex, instanceId} of boundInstances)
        VoxelQuadInstanceUtil.unbind(quadIndex, instanceId);
    boundInstances.length = 0;
});

describe("play mode", () => {
    it("picks nothing out when the user clicks a block", () => {
        clickVoxel(10, 10, floorQuadIndexOf(10, 10));

        expect(WorldSpaceSelectionUtil.isAnythingSelected()).toBe(false);
        expect(GameModeUtil.isInEditMode()).toBe(false);
        expect(cameraModeObservable.peek().type).toBe("firstPerson");
    });
});

describe("entering edit mode", () => {
    it("selects the voxel quad the camera faces and orbits it", () => {
        const quadIndex = floorQuadIndexOf(10, 10);

        GameModeUtil.enterEditMode(makeCharacter(), lookingAt(hitOnVoxelQuad(quadIndex)));

        expect(GameModeUtil.isInEditMode()).toBe(true);
        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(quadIndex);
        expect(ObjectSelection.isSelected()).toBe(false);

        const mode = cameraModeObservable.peek();
        expect(mode.type == "orbit" && [mode.target.center.x, mode.target.center.z]).toEqual(
            [VoxelQueryUtil.getWorldXAtVoxelColCenter(10), VoxelQueryUtil.getWorldZAtVoxelRowCenter(10)]);
    });

    it("looks past objects the user may not select, to what stands behind them", () => {
        const quadIndex = floorQuadIndexOf(10, 10);

        GameModeUtil.enterEditMode(makeCharacter(),
            lookingAt(hitOn(makeHelper()), hitOnVoxelQuad(quadIndex)));

        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(quadIndex);
    });

    it("falls back on the user's own character when nothing in view can be selected, and orbits it", () => {
        const character = makeCharacter();

        GameModeUtil.enterEditMode(character, () => [hitOn(makeHelper())]);

        expect(GameModeUtil.isInEditMode()).toBe(true);
        expect(objectSelectionObservable.peek()?.gameObject).toBe(character);

        const mode = cameraModeObservable.peek();
        expect(mode.type).toBe("orbit");
        // Framed on the character itself, so its own size decides how far back the camera sits.
        expect(mode.type == "orbit" && mode.minDistance).toBe(0);
        expect(mode.type == "orbit" && mode.target.center.y).toBe(0.5 * PLAYER_HEIGHT);
    });

    it("carries the selection over to a block the user picks next", () => {
        GameModeUtil.enterEditMode(makeCharacter());
        expect(selectQuad(10, 10, floorQuadIndexOf(10, 10))).toBe(true);

        expect(ObjectSelection.isSelected()).toBe(false);
        expect(VoxelQuadSelection.isSelected()).toBe(true);
        expect(GameModeUtil.isInEditMode()).toBe(true);

        const mode = cameraModeObservable.peek();
        expect(mode.type).toBe("orbit");
        // A block is judged against what surrounds it, so the camera keeps its distance from it.
        expect(mode.type == "orbit" && mode.minDistance).toBeGreaterThan(0);
    });
});

describe("a scripted step choosing what edit mode opens on", () => {
    // A face of the boundary wall (see WALL_ROW), as a step might pick it.
    const WALL_FACE_QUAD_INDEX = quadIndexOf(WALL_ROW, 10, "z", "+", COLLISION_LAYER_MIN + 2);

    function pickOpening(quadIndex: () => number): void
    {
        SinglePlayerActionMap["edit_mode_opening_voxel_quad"]({type: "edit_mode_opening_voxel_quad", quadIndex});
    }

    it("opens on the step's pick instead of anything the camera faces, past the step's selection lock", () => {
        expect(isQuadVisible(room, WALL_FACE_QUAD_INDEX), "the wall face is not drawn").toBe(true);
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.DisableVoxelQuadSelectionChange);
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.DisableObjectSelectionChange);
        pickOpening(() => WALL_FACE_QUAD_INDEX);
        const cast = vi.fn(lookingAt(hitOn(makePicture())));

        GameModeUtil.enterEditMode(makeCharacter(), cast);

        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(WALL_FACE_QUAD_INDEX);
        expect(cast).not.toHaveBeenCalled();
        expect(cameraModeObservable.peek().type).toBe("orbit");
    });
});

describe("leaving edit mode", () => {
    it("drops the selection and hands the camera back", () => {
        GameModeUtil.enterEditMode(makeCharacter());
        selectQuad(10, 10, floorQuadIndexOf(10, 10));

        GameModeUtil.exitEditMode();

        expect(WorldSpaceSelectionUtil.isAnythingSelected()).toBe(false);
        expect(GameModeUtil.isInEditMode()).toBe(false);
        expect(cameraModeObservable.peek().type).toBe("firstPerson");
    });
});

describe("a gizmo drag holding the view", () => {
    // A failed case must not leave the orbit held for the next one.
    afterEach(() => WorldSpaceSelectionUtil.releaseOrbitTarget());

    it("keeps the pivot where it was while the selection moves under it, and follows it once let go", () => {
        const picture = makePicture();
        GameModeUtil.enterEditMode(makeCharacter(), lookingAt(hitOn(picture)));
        const startX = picture.position.x;

        WorldSpaceSelectionUtil.holdOrbitTarget();
        picture.position.x += 2;
        // Re-announced mid-drag (e.g. by somebody else's edit): still held.
        objectSelectionObservable.notify();

        const held = cameraModeObservable.peek();
        expect(held.type == "orbit" && held.target.center.x).toBe(startX);
        expect(held.type == "orbit" && held.target.center).not.toBe(picture.position);

        WorldSpaceSelectionUtil.releaseOrbitTarget();

        const released = cameraModeObservable.peek();
        expect(released.type == "orbit" && released.target.center).toBe(picture.position);
    });

    it("hands the camera back on release if edit mode was left during the drag", () => {
        GameModeUtil.enterEditMode(makeCharacter(), lookingAt(hitOn(makePicture())));

        WorldSpaceSelectionUtil.holdOrbitTarget();
        GameModeUtil.exitEditMode();
        WorldSpaceSelectionUtil.releaseOrbitTarget();

        expect(cameraModeObservable.peek().type).toBe("firstPerson");
    });
});

describe("a scripted step holding the user in his mode", () => {
    // The hold applies to the crossing itself, not only to the switch that asks for it.
    it("keeps the way out shut", () => {
        GameModeUtil.enterEditMode(makeCharacter());
        selectQuad(10, 10, floorQuadIndexOf(10, 10));
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.DisableGameModeTransition);

        GameModeUtil.exitEditMode(); // What the switch comes down to.

        expect(GameModeUtil.isInEditMode()).toBe(true);
        expect(VoxelQuadSelection.isSelected()).toBe(true);
        expect(cameraModeObservable.peek().type).toBe("orbit");
    });

    it("keeps the way in shut", () => {
        clientFeatureFlagsObservable.tryAdd(FeatureFlag.DisableGameModeTransition);

        GameModeUtil.enterEditMode(makeCharacter());

        expect(GameModeUtil.isInEditMode()).toBe(false);
        expect(ObjectSelection.isSelected()).toBe(false);
        expect(cameraModeObservable.peek().type).toBe("firstPerson");
    });
});

describe("a scripted step pointing the camera", () => {
    // A tutorial step may hold the camera on its own focus, to show something not yet selectable.
    const stepsChosenPlace = {x: 20.5, y: 0, z: 30.5};

    it("outranks what the user selects meanwhile, and gives the camera back when it ends", () => {
        GameModeUtil.enterEditMode(makeCharacter());
        orbitCameraTargetOverrideObservable.set(stepsChosenPlace);
        selectQuad(10, 10, floorQuadIndexOf(10, 10));

        const heldMode = cameraModeObservable.peek();
        expect(heldMode.type == "orbit" && heldMode.target.center.x).toBe(stepsChosenPlace.x);

        orbitCameraTargetOverrideObservable.set(null);

        // Back onto the quad the user picked while the step was holding the view.
        const freedMode = cameraModeObservable.peek();
        expect(freedMode.type == "orbit" && freedMode.target.center.x)
            .toBe(VoxelQueryUtil.getWorldXAtVoxelColCenter(10));
        expect(freedMode.type == "orbit" && freedMode.target.center.z)
            .toBe(VoxelQueryUtil.getWorldZAtVoxelRowCenter(10));
    });
});

describe("how far down the user's own character looks", () => {
    it("goes by where it stands, in edit mode as in play mode", () => {
        // In the middle of the upper storey, looking out over the half of it whose floor is gone.
        const middle = 0.5 * NUM_VOXEL_ROWS;
        for (const voxel of room.voxelGrid.voxels)
        {
            if (voxel.row < middle)
                voxel.blockLayerMask &= ~(1 << STOREY_FLOOR_COLLISION_LAYER);
        }
        const obj = new THREE.Object3D();
        obj.position.set(VoxelQueryUtil.getWorldXAtVoxelColCenter(middle),
            (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT + 0.5 * PLAYER_HEIGHT,
            VoxelQueryUtil.getWorldZAtVoxelRowCenter(middle));
        const player = {obj, position: obj.position} as unknown as GameObject;
        const pointer = {dragDelta: new THREE.Vector2(), viewScale: 1} as unknown as PlayerPointerInput;

        const pitchIn = (mode: CameraMode) => {
            cameraModeObservable.set(mode);
            const camera = new PlayerCamera();
            camera.onSpawn(player, pointer);
            for (let frame = 0; frame < 60; ++frame)
                camera.update(1 / 60, player, {x: 0, y: 0, z: 0}, false);
            return camera.getGazePitch();
        };
        const pitchInPlay = pitchIn({type: "firstPerson"});
        expect(pitchInPlay).toBeLessThan(0);
        expect(pitchIn({type: "orbit", target: {center: {x: 5, y: 5, z: 5}, halfSize: {x: 1, y: 1, z: 1}}}))
            .toBeCloseTo(pitchInPlay, 6);
    });
});

describe("only one thing at a time is selected", () => {
    it("replaces the character with a block, and the block with the character again", () => {
        const character = makeCharacter();
        GameModeUtil.enterEditMode(character);

        selectQuad(10, 10, floorQuadIndexOf(10, 10));
        expect(ObjectSelection.isSelected()).toBe(false);

        ObjectSelection.trySelect(character);
        expect(VoxelQuadSelection.isSelected()).toBe(false);
        expect(ObjectSelection.isSelected()).toBe(true);
    });
});

/** Somebody's character, with its body and speech bubble reduced to whether each is shown to the camera, and its body
 * to whether it is hidden from everyone or from the camera alone (which a mirror still shows it to). */
function makeCharacterOf(sourceUserID: string): {character: PlayerGameObject, shown: {body: boolean, bubble: boolean},
    hiddenFrom: {everyone: boolean, camera: boolean}}
{
    const shown = {body: true, bubble: true};
    const hiddenFrom = {everyone: false, camera: false};
    const showBody = () => { shown.body = !hiddenFrom.everyone && !hiddenFrom.camera; };
    const character = Object.assign(Object.create(PlayerGameObject.prototype), {
        params: { objectTypeIndex: ObjectTypeConfigMap.getIndexByType("Player"),
            sourceUserID,
            transform: unitTransform(10.5, 0.5 * PLAYER_HEIGHT, 10.5),
            metadata: {} },
        obj: new THREE.Object3D(),
        components: {},
        // As the constructor reads it from metadata holding no admin prefs.
        ghostMode: false,
        instancedMeshComposer: {
            setHidden: (hidden: boolean) => { hiddenFrom.everyone = hidden; showBody(); },
            setHiddenFromCamera: (hidden: boolean) => { hiddenFrom.camera = hidden; showBody(); },
        },
        speechBubble: { setHidden: (hidden: boolean) => { shown.bubble = !hidden; } },
    }) as PlayerGameObject;
    character.obj.position.set(10.5, 0.5 * PLAYER_HEIGHT, 10.5);
    return {character, shown, hiddenFrom};
}

/** Sets the character's ghost mode as a metadata change from the server would. */
function setGhostMode(character: PlayerGameObject, ghostMode: boolean): void
{
    const value = AdminPrefsUtil.encode({ghostMode});
    character.params.metadata[ObjectMetadataKeyEnumMap.AdminPrefs] = new EncodableByteString(value);
    character.onSetMetadata(ObjectMetadataKeyEnumMap.AdminPrefs, value);
}

describe("another player's character", () => {
    it("is anyone's to select in edit mode, framed by its own size, and nobody's in play mode", () => {
        const {character} = makeCharacterOf("someone-else");
        expect(character.trySelect(-1)).toBe(false);
        expect(ObjectSelection.isSelected()).toBe(false);

        const own = makeCharacter();
        (ClientObjectManager.getMyPlayer as Mock).mockReturnValue(own);
        GameModeUtil.enterEditMode(own, lookingAt(hitOnVoxelQuad(floorQuadIndexOf(10, 10))));
        expect(character.trySelect(-1)).toBe(true);
        expect(objectSelectionObservable.peek()?.gameObject).toBe(character);

        const mode = cameraModeObservable.peek();
        expect(mode.type == "orbit" && mode.minDistance).toBe(0);
        expect(mode.type == "orbit" && mode.target.center.y).toBe(0.5 * PLAYER_HEIGHT);

        // The user's identity is their own character's alone, which the person button goes to from here.
        expect(OwnIdentityUtil.isShown()).toBe(false);
        OwnIdentityUtil.toggle();
        expect(objectSelectionObservable.peek()?.gameObject).toBe(own);
        expect(GameModeUtil.isInEditMode()).toBe(true);
    });

    it("is nobody else's to select in ghost mode, so that edit mode looks past it, though its own user selects theirs", () => {
        const {character: ghost} = makeCharacterOf("someone-else");
        setGhostMode(ghost, true);
        const quadIndex = floorQuadIndexOf(10, 10);

        GameModeUtil.enterEditMode(makeCharacter(), lookingAt(hitOn(ghost), hitOnVoxelQuad(quadIndex)));
        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(quadIndex);
        expect(ghost.trySelect(-1)).toBe(false);
        expect(ObjectSelection.isSelected()).toBe(false);

        const {character: own} = makeCharacterOf(App.getUser().id);
        setGhostMode(own, true);
        expect(own.trySelect(-1)).toBe(true);
        expect(objectSelectionObservable.peek()?.gameObject).toBe(own);
    });

    it("is hidden, speech bubble and all, while in ghost mode, and shown again once it leaves", () => {
        const {character, shown} = makeCharacterOf("someone-else");
        setGhostMode(character, true);
        expect(shown).toEqual({body: false, bubble: false});

        setGhostMode(character, false);
        expect(shown).toEqual({body: true, bubble: true});
    });

    it("is let go by the user monitor for what was selected before it, or else for one's own", () => {
        const {character} = makeCharacterOf("someone-else");
        const {character: another} = makeCharacterOf("another");
        const {character: own} = makeCharacterOf(App.getUser().id);
        (ClientObjectManager.getMyPlayer as Mock).mockReturnValue(own);
        (ClientObjectManager.getPlayerOfUser as Mock).mockImplementation((userID: string) =>
            [character, another, own].find(({params}) => params.sourceUserID == userID));
        const selectAndLetGo = () => {
            UserMonitorSelectionUtil.toggle("someone-else");
            expect(objectSelectionObservable.peek()?.gameObject).toBe(character);
            UserMonitorSelectionUtil.toggle("someone-else");
        };

        // From play mode, where nothing was.
        selectAndLetGo();
        expect(objectSelectionObservable.peek()?.gameObject).toBe(own);

        const quadIndex = floorQuadIndexOf(10, 10);
        selectQuad(10, 10, quadIndex);
        selectAndLetGo();
        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(quadIndex);

        // Past another character the monitor selected, too.
        UserMonitorSelectionUtil.toggle("another");
        selectAndLetGo();
        expect(voxelQuadSelectionObservable.peek()?.quadIndex).toBe(quadIndex);

        // A picture taken down meanwhile, which the room holds no more.
        ObjectSelection.trySelect(makePicture());
        selectAndLetGo();
        expect(objectSelectionObservable.peek()?.gameObject).toBe(own);

        // One's own, which leaves edit mode.
        UserMonitorSelectionUtil.toggle(App.getUser().id);
        expect([ObjectSelection.isSelected(), GameModeUtil.isInEditMode()]).toEqual([false, false]);
    });
});
