/**
 * Integration tests: pets (see @docs/gameplay/pet.md). What is kept, shown and paid for is tested rule by rule, through the
 * real server modules. Of how a pet behaves, only what must hold however that is tuned is: what its needs do, whom it
 * answers and when, what it says, and where it never goes.
 */
import { describe, it, expect, beforeEach, afterEach, onTestFinished, vi } from "vitest";
import fc from "fast-check";
import fs from "fs";
import path from "path";
import { isDeepStrictEqual } from "util";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { PET_RECORDS_KEEP_NATURES } from "../helpers/petRecords";
import { drawsAbout, evenDraws, holdDraw, seedRandom } from "../helpers/randomDraws";
import { addRestrictedZone } from "../helpers/restrictedZone";
import DBPetUtil from "../../../src/server/db/util/dbPetUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import DollarBillFlightUtil from "../../../src/server/inventory/util/dollarBillFlightUtil";
import CannonUtil from "../../../src/server/object/util/cannonUtil";
import PetPlayUtil from "../../../src/server/object/util/petPlayUtil";
import PetRevivalServerUtil from "../../../src/server/object/util/petRevivalServerUtil";
import PetServerUtil from "../../../src/server/object/util/petServerUtil";
import PetShareServerUtil from "../../../src/server/object/util/petShareServerUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PetLineMap, { PET_LINES_ASSET_PATH, PICTURE_REMARK_CHANCE } from "../../../src/shared/object/maps/petLineMap";
// What pets chat in, as the server has it (a browser fetches it instead).
import { PET_LINES } from "../../../src/server/agent/data/petLines";
import ChatMemoryUtil, { CHAT_MEMORY_GENERAL_KEY } from "../../../src/server/agent/util/chatMemoryUtil";
import PetChatUtil, { PET_ROBOT_SOUND } from "../../../src/server/agent/util/petChatUtil";
import { PET_MODEL_NAME } from "../../../src/client/object/util/petPlateDrawUtil";
import AgentPetUtil from "../../../src/server/agent/util/agentPetUtil";
import PetCheatUtil, { PET_CHEAT_APART, PET_CHEAT_FARTHEST,
    PET_CHEAT_NEAREST } from "../../../src/server/object/util/petCheatUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import { ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import InjectPetSignal from "../../../src/shared/object/types/injectPetSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import CannonObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import FanObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import PetObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/petObjectTypeConfig";
import PetScrapObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/petScrapObjectTypeConfig";
import PlayerObjectTypeConfig, { PLAYER_HEIGHT,
    PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import ServerPetObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/serverPetObjectTypeConfig";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetBehavior from "../../../src/shared/object/types/petBehavior";
import { FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import PetIdentity from "../../../src/shared/object/types/petIdentity";
import { PetInjectionEnumMap } from "../../../src/shared/object/types/petInjection";
import PetNeeds from "../../../src/shared/object/types/petNeeds";
import PetShownState from "../../../src/shared/object/types/petShownState";
import { PetFrightCauseEnumMap } from "../../../src/shared/object/types/petFrightCause";
import { PetSpeechToneEnumMap } from "../../../src/shared/object/types/petSpeechTone";
import { PetUpsetEnumMap } from "../../../src/shared/object/types/petUpset";
import PetSurroundings from "../../../src/shared/object/types/petSurroundings";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import ResurrectPetSignal from "../../../src/shared/object/types/resurrectPetSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectTransformSignal from "../../../src/shared/object/types/setObjectTransformSignal";
import SetObjectPathSignal, { PATH_SPEED_STEP } from "../../../src/shared/object/types/setObjectPathSignal";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import CannonAimUtil from "../../../src/shared/object/util/cannonAimUtil";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import PetBehaviorUtil, { ATTACK_ANGER, ATTACK_SIGHT, BACK_OFF_DISTANCE, BUBBLE_READS, FLEE_HORROR, HEAD_HEIGHT, HIT_DISTANCE,
    PET_ANSWER_WAIT_MS, PET_ATTACK_DAMAGE_RATE, PET_ATTACK_FRIGHT, PET_ATTACK_REACH, PET_BLAST_DAMAGE_HOURS,
    PET_BLAST_FRIGHT, PET_BOUNCE_FRIGHT, PET_CHARGE_STOP_DISTANCE, PET_DYING_HOURS, PET_EDIT_KEEP_OFF,
    PET_EDIT_REACTION_LIMIT, PET_EDIT_REACTION_RESET_MS, PET_EDIT_SITE_LAPSE_MS, PET_ENERGY_HOURS,
    PET_ENTERING_TIMEOUT_MS, PET_FRIGHT_RADIUS_BY_BRAVERY, PET_GUST_FRIGHT, PET_HEALTH_HOURS, PET_LEASH_BY_DEPENDENCE,
    PET_NEXT_SPEAKER_MS, PET_PANIC_START, PET_PANIC_STOP, PET_POWERLESS_PACE, PET_REACTION_MS, PET_START_MS,
    PET_TYPING_WAIT_MS, PET_WIND_BOUNCE_MS, PET_WRENCH_HEALTH, SLEEP_AT } from "../../../src/shared/object/util/petBehaviorUtil";
import MessageLinkUtil from "../../../src/shared/object/util/messageLinkUtil";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import PetLine from "../../../src/shared/object/types/petLine";
import PetCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/petCompositionUtil";
import PetCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PetPathSyncUtil, { TRAIL_STEP_SECONDS } from "../../../src/shared/object/util/petPathSyncUtil";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import PetBodyUtil, { PET_WALKER } from "../../../src/shared/object/util/petBodyUtil";
import PetEntranceUtil, { PET_ENTRANCE_PATIENCE_MS } from "../../../src/shared/object/util/petEntranceUtil";
import PetIdentityUtil, { PET_COLOR_PALETTE_NAME, PET_FIXED_ENERGIES, PET_FIXED_HEALTHS, PET_NAME_MAX_LENGTH,
    PET_TRAIT_LEVELS } from "../../../src/shared/object/util/petIdentityUtil";
import ColorUtil from "../../../src/shared/math/util/colorUtil";
import { ColorPaletteMap } from "../../../src/shared/math/maps/colorPaletteMap";
import PetAffinityUtil from "../../../src/shared/object/util/petAffinityUtil";
import PetInjectionUtil from "../../../src/shared/object/util/petInjectionUtil";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetOwnerUtil from "../../../src/shared/object/util/petOwnerUtil";
import PetRecordUtil, { MAX_PETS_PER_USER, PET_ID_LENGTH } from "../../../src/shared/object/util/petRecordUtil";
import PetSaleUtil from "../../../src/shared/object/util/petSaleUtil";
import PetScrapUtil, { PET_REVIVAL_MS } from "../../../src/shared/object/util/petScrapUtil";
import PetShareUtil from "../../../src/shared/object/util/petShareUtil";
import PetShownStateUtil, { FACING_STEP, PET_BATTERY_LEVELS,
    PET_RUST_LEVELS } from "../../../src/shared/object/util/petShownStateUtil";
import PetSurroundingsUtil from "../../../src/shared/object/util/petSurroundingsUtil";
import PetTypeConfigUtil from "../../../src/shared/object/util/petTypeConfigUtil";
import { NUM_ZODIAC_SIGNS } from "../../../src/shared/object/util/petZodiacUtil";
import { PET_CLIMB_LAYERS,
    PET_HITBOX_WIDTH } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import Vec3 from "../../../src/shared/math/types/vec3";
import { PrecipitationTypeEnumMap } from "../../../src/shared/room/types/precipitationType";
import Room from "../../../src/shared/room/types/room";
import RoomPrefsUtil from "../../../src/shared/room/util/roomPrefsUtil";
import RoomWeatherUtil from "../../../src/shared/room/util/roomWeatherUtil";
import { COLLISION_LAYER_HEIGHT, COLLISION_LAYER_MAX, HOUR_IN_MS, INSTANCED_TIN_MATERIAL_ID, MAX_NPC_DROP_LAYERS,
    MAX_ROOM_Y, NUM_VOXEL_COLS, NUM_VOXEL_ROWS, PET_MESSAGE_MAX_LENGTH, PET_BATTERY_PRICE_DOLLARS, PET_PRICE_DOLLARS,
    PET_SALE_PRICE_DOLLARS, PET_WRENCH_PRICE_DOLLARS, PLAYER_MESSAGE_EXPIRATION_MS, ROOM_ALMOST_FULL_MARGIN,
    SIGNAL_BATCH_SEND_INTERVAL, SITE_URL, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import VoxelPathUtil, { PLAYER_WALKER } from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(ServerPetObjectTypeConfig.objectType);
const SCRAP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetScrapObjectTypeConfig.objectType);
const CANNON_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(CannonObjectTypeConfig.objectType);
const LAMP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Lamp");
const PETS_KEY = ObjectMetadataKeyEnumMap.Pets;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const FLUSH_SECONDS = SIGNAL_BATCH_SEND_INTERVAL / 1000;
const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "", "");
const A = PetActionEnumMap;
const MIDDLE_LEVEL = 1;
const TOP_LEVEL = PET_TRAIT_LEVELS - 1;
// The least dependence of a pet that keeps to people, and so watches them build, if any does.
const KEEPS_TO_PEOPLE = PET_LEASH_BY_DEPENDENCE.findIndex(leash => leash < Infinity);
// By when a pet has surely reacted to what it noticed, or to what startled it, in seconds: the longest it takes, and a
// beat.
const REACTION_SECONDS = PET_REACTION_MS[1] / 1000 + 0.2;
const START_SECONDS = PET_START_MS[1] / 1000 + 0.2;
// The site's pages, which its links open.
const PUBLIC_DIR = path.resolve(__dirname, "../../../../public");

const STANDING_Y = 0.5 * PLAYER_HEIGHT;
// Where the people of most scenes stand, and their pets: open floor of the lower storey, well apart.
const OWNER_SPOT: Vec3 = {x: 12.5, y: STANDING_Y, z: 16.5};
const STRANGER_SPOT: Vec3 = {x: 20.5, y: STANDING_Y, z: 20.5};
const PET_FLOOR: Vec3 = {x: 14.5, y: 0, z: 16.5};
const OTHER_PET_FLOOR: Vec3 = {x: 16.5, y: 0, z: 18.5};
// As many people as a room lets in (see RoomPickerUtil.isPopulationAlmostFull).
const PEOPLE = ObjectCategoryConfigMap.getMaxCountPerRoom(PlayerObjectTypeConfig.category) - ROOM_ALMOST_FULL_MARGIN;
// How finely a need is kept in its one or two characters, with room for rounding; and a cannon's aim, in radians.
const COARSE_STEP = 1 / 93 + 0.000001;
const FINE_STEP = 1 / 8835 + 0.000001;
const AIM_STEP = 2 * Math.PI / 8835 + 0.000001;

function getRoom(): Room
{
    return ServerRoomManager.roomRuntimeMemories[HUB_ID].room;
}

function getObjects(objectTypeIndex: number): AddObjectSignal[]
{
    return Object.values(getRoom().objectById).filter(obj => obj.objectTypeIndex == objectTypeIndex);
}

// A pet whose health is kept at a level has its charge kept too, full unless said otherwise, as a room's pet does.
function identity(name: string = "Rex", overrides: Partial<PetIdentity["traits"]> = {}, fixedHealthLevel: number = 0,
    fixedEnergyLevel: number = (fixedHealthLevel > 0) ? PET_FIXED_ENERGIES.length : 0): PetIdentity
{
    return {name, fixedHealthLevel, fixedEnergyLevel, colorIndex: 0, traits: {dependence: MIDDLE_LEVEL,
        sociability: MIDDLE_LEVEL, aggressiveness: MIDDLE_LEVEL, bravery: MIDDLE_LEVEL, curiosity: MIDDLE_LEVEL, zodiac: 0,
        ...overrides}};
}

function petSignal(owner: User, petId: string, who: PetIdentity = identity(), floor: Vec3 = PET_FLOOR,
    objectTypeIndex: number = PET_TYPE_INDEX): AddObjectSignal
{
    return new AddObjectSignal(HUB_ID, owner.id, owner.userName, objectTypeIndex, petId,
        new ObjectTransform(PetBodyUtil.getStandingPos(floor), PetBodyUtil.getDir(0), {...UNIT_VEC3}),
        {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(who))});
}

// An edge as high as a pet goes down of its own accord, and one a layer higher; and whether a floor that high leaves no
// room to stand on it under the upper storey.
const LEDGES = [{layers: MAX_NPC_DROP_LAYERS, goesDown: true}, {layers: MAX_NPC_DROP_LAYERS + 1, goesDown: false}];
const NO_ROOM_FOR_LEDGES = MAX_NPC_DROP_LAYERS + 1 + PET_WALKER.bodyLayers > STOREY_FLOOR_COLLISION_LAYER;

// The lower storey's floor raised so many layers from wall to wall, but wherever a gap is, told by how far east and how
// far south of PET_FLOOR: where a pet stands on it there.
function raiseFloor(layers: number, isGap: (east: number, south: number) => boolean = () => false): Vec3
{
    for (const voxel of getRoom().voxelGrid.voxels)
    {
        if (Math.min(voxel.row, voxel.col) < 1 || voxel.row > NUM_VOXEL_ROWS - 2 || voxel.col > NUM_VOXEL_COLS - 2)
            continue;
        const gap = isGap((voxel.col + 0.5) * VOXEL_CELL_SIZE - PET_FLOOR.x, (voxel.row + 0.5) * VOXEL_CELL_SIZE - PET_FLOOR.z);
        voxel.blockLayerMask &= ~((1 << STOREY_FLOOR_COLLISION_LAYER) - 1);
        voxel.blockLayerMask |= gap ? 0 : (1 << layers) - 1;
    }
    return {...PET_FLOOR, y: layers * COLLISION_LAYER_HEIGHT};
}

async function join(id: string, at: Vec3 = OWNER_SPOT, overrides: {userType?: number,
    playerMetadata?: {[key: string]: string}} = {}, dollars: number = 0): Promise<ConnectedUser>
{
    const user = harness.connectUser({id, userName: id, userType: UserTypeEnumMap.Member, ...overrides});
    await harness.joinRoom(user, HUB_ID);
    moveTo(user, at);
    user.socketUserContext.inventory[DOLLAR] = dollars;
    return user;
}

function moveTo(user: ConnectedUser, pos: Vec3): void
{
    const player = harness.getPlayerObject(user.user.id)!;
    Object.assign(player.transform.pos, pos);
    PhysicsManager.setObjectTransform(HUB_ID, player.objectId, player.transform, true);
}

function add(user: ConnectedUser, signal: AddObjectSignal): boolean
{
    return ServerObjectManager.onAddObjectSignalReceived(user.socketUserContext, signal);
}

function remove(user: ConnectedUser, objectId: string): boolean
{
    return ServerObjectManager.onRemoveObjectSignalReceived(user.socketUserContext, new RemoveObjectSignal(HUB_ID, objectId));
}

// How the user's pets are, as their browser tells it now and then.
function report(user: ConnectedUser, needsByPetId: {[petId: string]: PetNeeds}): boolean
{
    return ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(HUB_ID,
        harness.getPlayerObject(user.user.id)!.objectId, PETS_KEY, PetRecordUtil.encodeReport(needsByPetId)));
}

function recordsOf(user: ConnectedUser)
{
    return PetRecordUtil.getPlayerRecords(harness.getPlayerObject(user.user.id));
}

function storedRecordsOf(userID: string)
{
    return PetRecordUtil.decode(harness.getStoredPlayerMetadata(userID)?.[PETS_KEY] ?? "");
}

function dollarsOf(user: ConnectedUser): number
{
    return user.socketUserContext.inventory[DOLLAR] ?? 0;
}

function shownOf(petId: string): PetShownState
{
    return PetShownStateUtil.getObjectState(getRoom().objectById[petId]);
}

function show(petId: string, changes: Partial<PetShownState>): void
{
    const pet = getRoom().objectById[petId];
    pet.metadata[ObjectMetadataKeyEnumMap.PetState] = new EncodableByteString(
        PetShownStateUtil.encode({...PetShownStateUtil.getObjectState(pet), ...changes}));
}

// What someone's bubble shows them busy with, as their browser would set it.
function setActivity(user: ConnectedUser, activity: SpeakerActivity): void
{
    harness.getPlayerObject(user.user.id)!.metadata[ObjectMetadataKeyEnumMap.Activity] = new EncodableByteString(activity);
}

function forget(user: ConnectedUser): void
{
    (user.socketUserContext as any).pendingSignalsToUser.runs.length = 0;
}

// A pet as whoever plays it has it, standing on a floor of the hub.
function behave(who: PetIdentity = identity(), needs: Partial<PetNeeds> = {}, ownerUserID: string = "an-owner",
    floor: Vec3 = PET_FLOOR, objectId: string = "petAAAA1"): PetBehavior
{
    return PetBehaviorUtil.create(objectId, ownerUserID, who, {...PetNeedsUtil.getFresh(), ...needs}, {...floor}, 0, Date.now());
}

// Its own doings, all but those a scene sets going, put off for good.
function keepToItself(b: PetBehavior): void
{
    b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextHugAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
        = b.nextEditRemarkAt = b.nextWeatherAt = b.nextShelterAt = Infinity;
}

function surroundings(): PetSurroundings
{
    return PetSurroundingsUtil.observe(getRoom(), Date.now());
}

// Time passes for a pet, a beat at a time. What it said meanwhile, each line once, with the tone it said it in.
function live(b: PetBehavior, seconds: number, beatSeconds: number = 0.2): {text: string, tone: number}[]
{
    const said: {text: string, tone: number}[] = [];
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += beatSeconds)
    {
        vi.setSystemTime(Date.now() + 1000 * beatSeconds);
        PetBehaviorUtil.update(b, surroundings(), beatSeconds);
        if (b.saying.length > 0 && said[said.length - 1]?.text != b.saying)
            said.push({text: b.saying, tone: b.tone});
    }
    return said;
}

// The same for a pet whose body goes where it steers it, as over open floor.
function liveMoving(b: PetBehavior, seconds: number, beatSeconds: number = 0.2): {text: string, tone: number}[]
{
    const STEPS_A_BEAT = 10;
    const said: {text: string, tone: number}[] = [];
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += beatSeconds)
    {
        said.push(...live(b, beatSeconds, beatSeconds).filter(line => said[said.length - 1]?.text != line.text));
        for (let step = 0; step < STEPS_A_BEAT; ++step)
        {
            const velocity = PetBehaviorUtil.steer(b, beatSeconds / STEPS_A_BEAT);
            b.at = {x: b.at.x + velocity.x * beatSeconds / STEPS_A_BEAT, y: b.at.y,
                z: b.at.z + velocity.z * beatSeconds / STEPS_A_BEAT};
        }
    }
    return said;
}

// The clock moved on, then a flush, as SocketsServer's interval makes them.
function flush(): void
{
    vi.setSystemTime(Date.now() + SIGNAL_BATCH_SEND_INTERVAL);
    PetRevivalServerUtil.stepAll();
    PetShareServerUtil.stepAll();
    PetPlayUtil.stepAll(FLUSH_SECONDS);
    CannonUtil.stepAll(FLUSH_SECONDS);
}

beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    // Only the clock: promises and the harness's own timers run as usual.
    vi.useFakeTimers({toFake: ["Date"]});
    harness.reset();
    harness.seedHub(HUB_ID);
    vi.spyOn(DollarBillFlightUtil, "planGust").mockReturnValue([]);
    vi.mocked(DBPetUtil.savePets).mockClear();
});

afterEach(async () => {
    // What a scene left on its way to a user's row lands before the next begins, whose users go by the same ids.
    await DBUserWriteQueueUtil.drain();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("who a pet is", () => {
    const levelArb = fc.integer({min: 0, max: PET_TRAIT_LEVELS - 1});
    const identityArb: fc.Arbitrary<PetIdentity> = fc.record({
        name: fc.constantFrom("Rex", "미미", "Señor Botón", "ポチ", "A"),
        fixedHealthLevel: fc.integer({min: 0, max: PET_FIXED_HEALTHS.length}),
        fixedEnergyLevel: fc.integer({min: 0, max: PET_FIXED_ENERGIES.length}),
        colorIndex: fc.integer({min: 0, max: ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME) - 1}),
        traits: fc.record({dependence: levelArb, sociability: levelArb, aggressiveness: levelArb, bravery: levelArb,
            curiosity: levelArb, zodiac: fc.integer({min: 0, max: NUM_ZODIAC_SIGNS - 1})}),
    });

    it("is kept through its encoding, name and nature, whatever script the name is in", () => {
        fc.assert(fc.property(identityArb, who => {
            const encoded = PetIdentityUtil.encode(who);
            expect(PetIdentityUtil.decode(encoded)).toEqual(who);
            expect(PetIdentityUtil.isComplete(encoded)).toBe(true);
        }));
    });

    it("is decoded from anything, as a nameless pet of medium traits whose health runs down, which nobody may generate", () => {
        for (const junk of ["", "?", "\u0000\u0001"])
        {
            const who = PetIdentityUtil.decode(junk);
            expect(PetIdentityUtil.getTraitLevels(who.traits).every(level => level >= 0 && level < PET_TRAIT_LEVELS)).toBe(true);
            expect(who.name).toBe("");
            expect(PetIdentityUtil.isComplete(junk)).toBe(false);
        }
        expect(PetIdentityUtil.decode("")).toEqual(identity(""));
        expect(PetIdentityUtil.getFixedHealth(identity())).toBeUndefined();
    });

    it(`keeps a name to one line of at most ${PET_NAME_MAX_LENGTH} characters, trimmed, counted by code point`, () => {
        expect(PetIdentityUtil.sanitizeName("  Rex  ")).toBe("Rex");
        expect(PetIdentityUtil.sanitizeName("a\n\tb   c")).toBe("a b c");
        expect(Array.from(PetIdentityUtil.sanitizeName("가".repeat(PET_NAME_MAX_LENGTH + 5)))).toHaveLength(PET_NAME_MAX_LENGTH);
        expect(Array.from(PetIdentityUtil.sanitizeName("\u{1F916}".repeat(PET_NAME_MAX_LENGTH + 5)))).toHaveLength(PET_NAME_MAX_LENGTH);
        expect(PetIdentityUtil.sanitizeName("   ")).toBe("");
    });

    it("is kept at a health and a charge of its own only where it says which, counted from one", () => {
        PET_FIXED_HEALTHS.forEach((health, i) =>
            expect(PetIdentityUtil.getFixedHealth(identity("Rex", {}, i + 1))).toBe(health));
        PET_FIXED_ENERGIES.forEach((energy, i) =>
            expect(PetIdentityUtil.getFixedEnergy(identity("Rex", {}, 1, i + 1))).toBe(energy));
        expect(PetIdentityUtil.getFixedEnergy(identity())).toBeUndefined();
        // Each fixed charge lights one cell of its indicator more than the last, and each fixed health shows one step of
        // rust less than the last, from the most a living pet shows to none.
        expect(PET_FIXED_ENERGIES.map(PetShownStateUtil.getBatteryLevel)).toEqual(
            Array.from({length: PET_BATTERY_LEVELS}, (_, i) => i + 1));
        expect(PET_FIXED_HEALTHS.map(health => PetShownStateUtil.getRust(health))).toEqual(
            Array.from({length: PET_RUST_LEVELS}, (_, i) => PET_RUST_LEVELS - 1 - i));
    });
});

describe("what a pet shows of itself, and how it is", () => {
    const shownArb: fc.Arbitrary<PetShownState> = fc.record({
        action: fc.constantFrom(...Object.values(PetActionEnumMap)),
        expression: fc.constantFrom(...Object.values(FaceExpressionEnumMap)),
        sleepy: fc.boolean(), powerless: fc.boolean(), excited: fc.boolean(),
        tone: fc.constantFrom(...Object.values(PetSpeechToneEnumMap)),
        batteryLevel: fc.integer({min: 0, max: PET_BATTERY_LEVELS}),
        rust: fc.integer({min: 0, max: PET_RUST_LEVELS - 1}),
        hits: fc.integer({min: 0, max: 93}), turn: fc.integer({min: 0, max: 93}),
        // A chat's place, told in two characters.
        topic: fc.integer({min: 0, max: 94 * 94 - 1}),
        facing: fc.option(fc.integer({min: 0, max: Math.ceil(360 / FACING_STEP) - 1}).map(step => FACING_STEP * step),
            {nil: undefined}),
        targetId: fc.constantFrom("", "petAAAA2", "@17"),
        upset: fc.constantFrom(...Object.values(PetUpsetEnumMap)),
        frightCause: fc.constantFrom(...Object.values(PetFrightCauseEnumMap)),
        task: fc.constantFrom(0, ...Object.values(ChatTaskKindEnumMap)),
    });
    const levelArb = fc.integer({min: 0, max: 1000}).map(n => n / 1000);

    it("keeps what it shows through its encoding, and decodes anything as a pet standing idle, charged and clean", () => {
        fc.assert(fc.property(shownArb, shown => {
            expect(PetShownStateUtil.decode(PetShownStateUtil.encode(shown))).toEqual(shown);
        }));
        const fresh = PetShownStateUtil.decode("");
        expect(fresh.action).toBe(A.Idle);
        expect(fresh.batteryLevel).toBe(PET_BATTERY_LEVELS);
        expect(fresh.rust).toBe(0);
        expect(fresh.powerless).toBe(false);
    });

    it("keeps how it is through its encoding, its health and its battery the finer", () => {
        fc.assert(fc.property(fc.record({health: levelArb, energy: levelArb, anger: levelArb, horror: levelArb,
            fatigue: levelArb}), needs => {
            const decoded = PetNeedsUtil.decode(PetNeedsUtil.encode(needs));
            expect(Math.abs(decoded.health - needs.health)).toBeLessThan(FINE_STEP);
            expect(Math.abs(decoded.energy - needs.energy)).toBeLessThan(FINE_STEP);
            for (const key of ["anger", "horror", "fatigue"] as const)
                expect(Math.abs(decoded[key] - needs[key])).toBeLessThan(COARSE_STEP);
        }));
        expect(PetNeedsUtil.decode("")).toEqual(PetNeedsUtil.getFresh());
    });

    it("is never written as dead while it has any health left", () => {
        const written = PetNeedsUtil.encode({...PetNeedsUtil.getFresh(), health: Number.MIN_VALUE});
        expect(PetNeedsUtil.decode(written).health).toBeGreaterThan(0);
    });

    it(`lights a cell of its indicator for each third of a charge it reaches into, and none once it is spent`, () => {
        expect(PetShownStateUtil.getBatteryLevel(1)).toBe(PET_BATTERY_LEVELS);
        expect(PetShownStateUtil.getBatteryLevel(0.5)).toBe(2);
        expect(PetShownStateUtil.getBatteryLevel(0.01)).toBe(1);
        expect(PetShownStateUtil.getBatteryLevel(0)).toBe(0);
    });

    it("shows a step of rust for each share of its health lost in full, as one kept at what it has left does", () => {
        const step = 1 / PET_RUST_LEVELS;
        expect(PetShownStateUtil.getRust(1)).toBe(0);
        expect(PetShownStateUtil.getRust(1 - 0.5 * step)).toBe(0);
        expect(PetShownStateUtil.getRust(0.5 * step)).toBe(PET_RUST_LEVELS - 1);
        expect(PetShownStateUtil.getRust(0)).toBe(PET_RUST_LEVELS - 1);
        // Run down to a health a pet can be kept at, it looks as that one does until it is down to the next.
        for (const health of PET_FIXED_HEALTHS)
        {
            const kept = PetShownStateUtil.getRust(health);
            expect(PetShownStateUtil.getRust(health - 0.5 * step)).toBe(kept);
            if (health < 1)
                expect(PetShownStateUtil.getRust(health + 0.5 * step)).toBe(kept - 1);
        }
        let last = 0;
        for (let health = 1; health >= 0; health -= 0.05)
        {
            expect(PetShownStateUtil.getRust(health)).toBeGreaterThanOrEqual(last);
            last = PetShownStateUtil.getRust(health);
        }
    });
});

describe("a user's record of their pets", () => {
    const records = [
        {petId: "petAAAA1", identity: identity("Rex"), needs: {...PetNeedsUtil.getFresh(), health: 0.5}},
        {petId: "petAAAA2", identity: identity("미미", {bravery: TOP_LEVEL}), needs: PetNeedsUtil.getFresh()},
    ];

    it("is kept through its encoding, and decoded from anything as no pets", () => {
        const decoded = PetRecordUtil.decode(PetRecordUtil.encode(records));
        expect(decoded.map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
        expect(decoded.map(record => record.identity)).toEqual(records.map(record => record.identity));
        expect(Math.abs(decoded[0].needs.health - 0.5)).toBeLessThan(FINE_STEP);
        for (const junk of ["", "?", "short", "~petAAAA1"])
            expect(PetRecordUtil.decode(junk)).toEqual([]);
    });

    it(`lists each pet once, and no more than ${MAX_PETS_PER_USER}`, () => {
        const many = Array.from({length: MAX_PETS_PER_USER + 3}, (_, i) => ({...records[0], petId: `petAAA${10 + i}`}));
        expect(PetRecordUtil.decode(PetRecordUtil.encode(many))).toHaveLength(MAX_PETS_PER_USER);
        const twice = PetRecordUtil.encode([records[0]]) + "\n" + PetRecordUtil.encode([records[0]]);
        expect(PetRecordUtil.decode(twice)).toHaveLength(1);
    });

    it("takes a report as how the pets it already lists now are, and as nothing else: no pet comes or goes by one", () => {
        const stored = PetRecordUtil.encode(records);
        const merged = PetRecordUtil.decode(PetRecordUtil.merge(PetRecordUtil.encodeReport({
            petAAAA2: {...PetNeedsUtil.getFresh(), energy: 0.25},
            petZZZZ9: PetNeedsUtil.getFresh(),
        }), stored));
        expect(merged.map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
        expect(merged.map(record => record.identity)).toEqual(records.map(record => record.identity));
        expect(Math.abs(merged[1].needs.energy - 0.25)).toBeLessThan(FINE_STEP);
        expect(Math.abs(merged[0].needs.health - 0.5)).toBeLessThan(FINE_STEP);
        // On a player that holds none, a report leaves none.
        expect(PetRecordUtil.decode(PetRecordUtil.merge(PetRecordUtil.encodeReport({petAAAA1: PetNeedsUtil.getFresh()}))))
            .toEqual([]);
    });
});

describe("what a pet sells for, and what goes into one", () => {
    it(`sells for $${PET_SALE_PRICE_DOLLARS} in full health, and as much less as its health is, to the nearest dollar`, () => {
        expect(PetSaleUtil.getPrice(1)).toBe(PET_SALE_PRICE_DOLLARS);
        for (let dollars = 0; dollars <= PET_SALE_PRICE_DOLLARS; ++dollars)
        {
            const health = dollars / PET_SALE_PRICE_DOLLARS;
            const halfADollar = 0.5 / PET_SALE_PRICE_DOLLARS;
            expect(PetSaleUtil.getPrice(health)).toBe(dollars);
            expect(PetSaleUtil.getPrice(Math.max(0, health - 0.99 * halfADollar))).toBe(dollars);
            expect(PetSaleUtil.getPrice(Math.min(1, health + 0.99 * halfADollar))).toBe(dollars);
        }
        expect(PetSaleUtil.getPrice(-1)).toBe(0);
        expect(PetSaleUtil.getPrice(2)).toBe(PET_SALE_PRICE_DOLLARS);
    });

    it("takes no wrench where its health is kept as it is, nor a battery where its charge is", async () => {
        await harness.loadRoom(HUB_ID);
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN,
            petSignal(ADMIN, "petAAAA1", identity("Rex", {}, 1, 1), PET_FLOOR, SERVER_PET_TYPE_INDEX));
        const pet = getRoom().objectById["petAAAA1"];
        show("petAAAA1", {batteryLevel: 1, rust: PET_RUST_LEVELS - 1});
        expect(PetInjectionUtil.takesWrench(pet)).toBe(false);
        expect(PetInjectionUtil.takesBattery(pet)).toBe(false);
        expect(PetInjectionUtil.canInject(pet, PetInjectionEnumMap.Wrench)).toBe(false);
        expect(PetInjectionUtil.canInject(pet, PetInjectionEnumMap.Battery)).toBe(false);

        // Nor does the server take either, whoever pays.
        const someone = await join("someone", OWNER_SPOT, {}, PET_BATTERY_PRICE_DOLLARS + PET_WRENCH_PRICE_DOLLARS);
        for (const injection of [PetInjectionEnumMap.Battery, PetInjectionEnumMap.Wrench])
            expect(PetServerUtil.onInjectPetSignalReceived(someone.socketUserContext, new InjectPetSignal(HUB_ID, "petAAAA1", injection))).toBe(false);
        expect(dollarsOf(someone)).toBe(PET_BATTERY_PRICE_DOLLARS + PET_WRENCH_PRICE_DOLLARS);
    });
});

describe("how a pet behaves", () => {
    beforeEach(async () => {
        await harness.loadRoom(HUB_ID);
    });

    it(`runs out of health in ${PET_HEALTH_HOURS} hours and of battery in ${PET_ENERGY_HOURS}, at a steady rate`, () => {
        const b = behave();
        live(b, 3600, 60);
        expect(b.needs.health).toBeCloseTo(1 - 1 / PET_HEALTH_HOURS, 4);
        expect(b.needs.energy).toBeCloseTo(1 - 1 / PET_ENERGY_HOURS, 4);
        expect(b.dead).toBe(false);
    });

    it("out of battery only stands and wanders, as much slower, and says nothing but that it needs one, until it is given it",
        () => {
        const b = behave(identity(), {energy: 0});
        expect(PetBehaviorUtil.getShownState(b)).toEqual(expect.objectContaining({powerless: true, batteryLevel: 0}));
        const plea = {text: PetLineMap.getPowerlessLine().text, tone: PetSpeechToneEnumMap.Powerless};
        const said: {text: string, tone: number}[] = [];
        for (let beat = 0; beat < 600; ++beat)
        {
            said.push(...liveMoving(b, 0.2));
            expect([A.Idle, A.Wander]).toContain(b.action);
            expect(Math.abs(PetBehaviorUtil.getSpeed(b) - PET_POWERLESS_PACE * b.speed))
                .toBeLessThanOrEqual(PATH_SPEED_STEP / 2 + 1e-9);
        }
        expect(said.length).toBeGreaterThan(0);
        said.forEach(line => expect(line).toEqual(plea));

        PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Battery);
        expect(PetBehaviorUtil.getShownState(b)).toEqual(expect.objectContaining({powerless: false,
            batteryLevel: PET_BATTERY_LEVELS}));
        expect(PetBehaviorUtil.getSpeed(b)).toBe(b.speed);
    });

    // Skipped where one in full health would be dying too.
    it.skipIf(PET_DYING_HOURS >= PET_HEALTH_HOURS)(`with under ${PET_DYING_HOURS} hours of health left says it is dying, `
        + "and a wrench mends its share of its health, never past whole", () => {
        const dyingAt = PET_DYING_HOURS / PET_HEALTH_HOURS;
        const b = behave(identity(), {health: 0.99 * dyingAt});
        expect(PetBehaviorUtil.isDying(b)).toBe(true);
        expect(PetBehaviorUtil.isDying(behave(identity(), {health: Math.min(1, 1.01 * dyingAt)}))).toBe(false);
        expect(live(b, 60)).toContainEqual({text: PetLineMap.getDyingLine().text, tone: PetSpeechToneEnumMap.Dying});

        const before = b.needs.health;
        PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Wrench);
        expect(b.needs.health).toBeCloseTo(Math.min(1, before + PET_WRENCH_HEALTH), 6);
        for (let mended = 0; mended < 1; mended += PET_WRENCH_HEALTH)
            PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Wrench);
        expect(b.needs.health).toBe(1);
    });

    it("out of health is dead, for good", () => {
        const b = behave(identity(), {health: 0.000001});
        live(b, 2);
        expect(b.dead).toBe(true);
        expect(PetBehaviorUtil.getShownState(b).action).toBe(A.Dead);
        PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Wrench);
        expect(b.needs.health).toBe(0);
    });

    it("keeps the health it is kept at, whatever happens to it, and never asks for a wrench, however low that is", () => {
        PET_FIXED_HEALTHS.forEach((health, i) => {
            const b = behave(identity("Rex", {}, i + 1));
            expect(b.needs.health).toBe(health);
            expect(PetBehaviorUtil.isDying(b)).toBe(false);
            // An hour of its life at the least and the most it can be kept at; a beat, which would move it too, between.
            const said = live(b, (i == 0 || i == PET_FIXED_HEALTHS.length - 1) ? 3600 : 60, 60);
            expect(said.filter(line => line.tone == PetSpeechToneEnumMap.Dying)).toEqual([]);
            PetBehaviorUtil.takeBlast(b, surroundings());
            PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Wrench);
            expect(b.needs.health).toBe(health);
            expect(b.dead).toBe(false);
        });
    });

    it(`loses ${PET_BLAST_DAMAGE_HOURS} hours of health to a cannon ball's blast`, () => {
        const b = behave();
        PetBehaviorUtil.takeBlast(b, surroundings());
        expect(b.needs.health).toBeCloseTo(1 - PET_BLAST_DAMAGE_HOURS / PET_HEALTH_HOURS, 6);
    });

    it(`loses health ${PET_ATTACK_DAMAGE_RATE} times as fast while another pet attacks it from near`, () => {
        const attacked = behave();
        const s = surroundings();
        const attacker = {objectId: "petAAAA2", ownerUserID: "someone", identity: identity("Grr"),
            at: {x: PET_FLOOR.x + 0.5 * PET_ATTACK_REACH, y: 0, z: PET_FLOOR.z},
            shown: {...PetShownStateUtil.decode(""), action: A.Attack, targetId: attacked.objectId}};
        PetBehaviorUtil.update(attacked, {...s, pets: [attacker]}, 1);
        const lost = 1 - attacked.needs.health;
        expect(lost).toBeCloseTo(PET_ATTACK_DAMAGE_RATE / (PET_HEALTH_HOURS * HOUR_IN_MS / 1000), 6);

        // One attacking something else, or from too far off, does it no harm.
        for (const other of [{...attacker, shown: {...attacker.shown, targetId: "petAAAA3"}},
            {...attacker, at: {x: PET_FLOOR.x + 2 * PET_ATTACK_REACH, y: 0, z: PET_FLOOR.z}}])
        {
            const safe = behave();
            PetBehaviorUtil.update(safe, {...s, pets: [other]}, 1);
            expect(1 - safe.needs.health).toBeCloseTo(1 / (PET_HEALTH_HOURS * HOUR_IN_MS / 1000), 8);
        }
    });

    it(`panics from ${PET_PANIC_START} of horror up, and goes on until it is under ${PET_PANIC_STOP}`, () => {
        const b = behave();
        b.needs.horror = PET_PANIC_START - 0.05;
        PetBehaviorUtil.update(b, surroundings(), 0.001);
        expect(b.action).not.toBe(A.Panic);
        b.needs.horror = PET_PANIC_START + 0.01;
        PetBehaviorUtil.update(b, surroundings(), 0.001);
        expect(b.action).toBe(A.Panic);
        // Calmer than it took to start, it panics still.
        b.needs.horror = 0.5 * (PET_PANIC_START + PET_PANIC_STOP);
        PetBehaviorUtil.update(b, surroundings(), 0.001);
        expect(b.action).toBe(A.Panic);
        b.needs.horror = PET_PANIC_STOP - 0.05;
        PetBehaviorUtil.update(b, surroundings(), 0.001);
        expect(b.action).not.toBe(A.Panic);
    });

    it("frightened, panics if that leaves it with horror enough, runs from there if with less, and shies away from it if "
        + "with less still, however brave", () => {
        for (const fright of [PET_ATTACK_FRIGHT, PET_BLAST_FRIGHT, PET_BOUNCE_FRIGHT, PET_GUST_FRIGHT])
        {
            PET_FRIGHT_RADIUS_BY_BRAVERY.forEach((radius, bravery) => {
                for (const [horrorBefore, way] of [[0, 0.1], [0, 0.9], [0.3, 0.5], [0.6, 0.1]])
                {
                    const b = behave(identity("Rex", {bravery}), {horror: horrorBefore});
                    keepToItself(b);
                    PetBehaviorUtil.expose(b, surroundings(), {...b.at, x: b.at.x + way * fright.reach * radius}, fright);
                    vi.setSystemTime(Date.now() + PET_START_MS[1]);
                    PetBehaviorUtil.update(b, surroundings(), 0);
                    const {horror} = b.needs;
                    expect(horror).toBeGreaterThanOrEqual(horrorBefore);
                    expect(b.action, `bravery ${bravery}, horror ${horrorBefore} before and ${horror} after`)
                        .toBe((horror >= PET_PANIC_START) ? A.Panic : (horror >= FLEE_HORROR) ? A.Flee : A.Shy);
                }
            });
        }
    });

    it("goes to whoever says its name in a line someone else answers, whatever the letter case, but not for a word its name "
        + "is only part of", async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 5, y: STANDING_Y, z: PET_FLOOR.z});
        for (const line of ["rex", "Come here, REX!"])
        {
            const b = behave(identity("Rex"));
            PetBehaviorUtil.hear(b, surroundings(), caller.user.id, line);
            live(b, REACTION_SECONDS);
            expect(b.action, line).toBe(A.Come);
            expect(b.targetId, line).toBe(harness.getPlayerObject(caller.user.id)!.objectId);
        }
        for (const line of ["", "hello", "t-rex1", "rexy is nice", "prefix"])
        {
            const b = behave(identity("Rex"));
            PetBehaviorUtil.hear(b, surroundings(), caller.user.id, line);
            expect(b.calledBy, line).toBeUndefined();
        }
        // A name in a script written without spaces is found wherever it stands.
        const b = behave(identity("미미"));
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "우리미미야");
        expect(b.calledBy?.userID).toBe(caller.user.id);
    });

    it("keeps out of the way of anyone building: built right by where it stands, it goes off, and stops nowhere nearer than "
        + `${PET_EDIT_KEEP_OFF} units to what they build`, async () => {
        const builder = await join("a-builder", STRANGER_SPOT);
        setActivity(builder, SpeakerActivityEnumMap.Editing);
        // One that watches nobody build.
        const b = behave(identity("Rex", {dependence: 0}));
        keepToItself(b);
        const built = {x: PET_FLOOR.x + 1.25, y: 0.25, z: PET_FLOOR.z};
        const toBuilt = () => Math.hypot(b.at.x - built.x, b.at.z - built.z);
        for (let block = 0; block < 10; ++block)
        {
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", built, builder.user.id);
            liveMoving(b, 2);
        }
        for (let beat = 0; beat < 50; ++beat)
        {
            liveMoving(b, 0.2);
            // (Give or take how near its goal it stops.)
            if (b.path.length == 0)
                expect(toBuilt()).toBeGreaterThanOrEqual(PET_EDIT_KEEP_OFF - 0.3);
        }
    });

    it.skipIf(KEEPS_TO_PEOPLE < 0 || PET_EDIT_REACTION_LIMIT < 1)("reacts to someone's building only so many times, until "
        + "they have left off for a while", async () => {
        seedRandom(1);
        const builder = await join("a-builder", STRANGER_SPOT);
        setActivity(builder, SpeakerActivityEnumMap.Editing);
        const b = behave(identity("Rex", {dependence: KEEPS_TO_PEOPLE}));
        keepToItself(b);
        const SECONDS_BETWEEN = 2;
        // Builds on for far longer than it takes it to react so often: how many reactions show (a word, a hop, a start).
        const build = (): number => {
            let reactions = 0;
            for (let block = 0; block < 20 * PET_EDIT_REACTION_LIMIT; ++block)
            {
                PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {x: PET_FLOOR.x + 4, y: 0.25, z: PET_FLOOR.z},
                    builder.user.id);
                const {sayingUntil, excited, startledUntil} = b;
                liveMoving(b, SECONDS_BETWEEN);
                if (b.sayingUntil > sayingUntil || (b.excited && !excited) || b.startledUntil > startledUntil)
                    ++reactions;
            }
            return reactions;
        };
        const reactions = build();
        expect(reactions).toBeGreaterThan(0);
        expect(reactions).toBeLessThanOrEqual(PET_EDIT_REACTION_LIMIT);
        vi.setSystemTime(Date.now() + PET_EDIT_REACTION_RESET_MS - 1000 * SECONDS_BETWEEN);
        expect(build()).toBe(0);
        vi.setSystemTime(Date.now() + PET_EDIT_REACTION_RESET_MS);
        expect(build()).toBeGreaterThan(0);
    });

    it("romps in the rain where it likes it most, and gets out from under it where it likes it least", () => {
        // It rains straight down on the floor this side of a line a little east of the pet, the storeys over it gone.
        const room = getRoom();
        const roofFromX = PET_FLOOR.x + 1.5;
        room.prefs = RoomPrefsUtil.encode({...RoomPrefsUtil.decode(room.prefs),
            precipitationType: PrecipitationTypeEnumMap.Rain, windSpeedStep: 0});
        room.voxelGrid.voxels.filter(voxel => Math.min(voxel.row, voxel.col) >= 1 && voxel.row <= NUM_VOXEL_ROWS - 2
            && (voxel.col + 1) * VOXEL_CELL_SIZE <= roofFromX).forEach(voxel => { voxel.blockLayerMask = 0; });
        const isRainedOn = (feet: Vec3) => RoomWeatherUtil.reaches(room.voxelGrid.voxels,
            {...feet, y: feet.y + HEAD_HEIGHT}, 0, 0);
        const saysOneOf = (said: {text: string}[], lines: PetLine[]) =>
            lines.some(line => said[0]?.text.includes(line.text));
        expect(isRainedOn(PET_FLOOR)).toBe(true);

        const fond = behave(identity("Rex", {curiosity: TOP_LEVEL, bravery: TOP_LEVEL}));
        keepToItself(fond);
        fond.nextWeatherAt = 0;
        expect(saysOneOf(liveMoving(fond, 0.2), PET_LINES.weatherRemarks!.rainLiked)).toBe(true);
        expect(fond.action).toBe(A.Romp);
        // Wherever it runs meanwhile, it rains.
        for (let beat = 0; beat < 20 && fond.action == A.Romp; ++beat)
        {
            expect(isRainedOn(fond.path[fond.path.length - 1] ?? fond.at)).toBe(true);
            liveMoving(fond, 0.2);
        }

        const wary = behave(identity("Rex", {curiosity: 0, bravery: 0}));
        keepToItself(wary);
        wary.nextShelterAt = 0;
        expect(saysOneOf(liveMoving(wary, 0.2), PET_LINES.weatherRemarks!.rainDisliked)).toBe(true);
        expect(wary.action).toBe(A.Flee);
        for (let beat = 0; beat < 100 && wary.path.length > 0; ++beat)
            liveMoving(wary, 0.2);
        expect(isRainedOn(wary.at)).toBe(false);
    });

    it("is told to an agent doing whatever it does, in words of its own", async () => {
        const owner = await join("an-owner", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(owner, petSignal(owner.user, "petAAAA1"))).toBe(true);
        const words = new Set<string>();
        for (const action of Object.values(PetActionEnumMap))
        {
            show("petAAAA1", {action});
            const doing = (AgentPetUtil.describePets(getRoom(), owner.user, OWNER_SPOT)[0] as {doing?: string}).doing;
            expect(doing, `action ${action}`).toBeTruthy();
            words.add(doing!);
        }
        expect(words.size).toBe(Object.values(PetActionEnumMap).length);
    });
});

describe("a pet spoken to", () => {
    const EAST: Vec3 = {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z};
    const WEST: Vec3 = {x: PET_FLOOR.x - 2, y: STANDING_Y, z: PET_FLOOR.z};
    const ANSWER = "One moment, please!";
    let speaker: ConnectedUser, first: string, second: string;

    beforeEach(async () => {
        speaker = await join("a-first", EAST);
        await join("a-second", WEST);
        [first, second] = ["a-first", "a-second"].map(id => harness.getPlayerObject(id)!.objectId);
    });

    function quiet(needs: Partial<PetNeeds> = {}): PetBehavior
    {
        const b = behave(identity(), needs);
        keepToItself(b);
        return b;
    }

    it("turns to them a moment later, says its answer once it has one, and stays turned to them for as long as that is up",
        () => {
        const b = quiet();
        PetBehaviorUtil.attend(b, surroundings(), first);
        PetBehaviorUtil.update(b, surroundings(), 0.2);
        expect(b.action).not.toBe(A.Chat);
        live(b, REACTION_SECONDS);
        expect([b.action, b.targetId, b.standFacing]).toEqual([A.Chat, first, 90]);

        PetBehaviorUtil.answer(b, surroundings(), first, {text: ANSWER, mood: 0});
        expect(live(b, 0.2)).toEqual([{text: ANSWER, tone: PetSpeechToneEnumMap.Answer}]);
        const upFor = Math.max(PLAYER_MESSAGE_EXPIRATION_MS, BUBBLE_READS * PetBehaviorUtil.getReadTime(ANSWER)) / 1000;
        moveTo(speaker, {x: PET_FLOOR.x, y: STANDING_Y, z: PET_FLOOR.z + 2});
        live(b, upFor - 0.4);
        expect([b.action, b.targetId, b.standFacing, b.saying]).toEqual([A.Chat, first, 180, ANSWER]);
        live(b, 0.4);
        expect(b.action).not.toBe(A.Chat);

        // An answer that comes before it has turned to them is said once it has; and out of battery it hears nobody.
        const quick = quiet();
        PetBehaviorUtil.answer(quick, surroundings(), first, {text: ANSWER, mood: 0});
        expect(quick.saying).toBe("");
        expect(live(quick, REACTION_SECONDS)).toEqual([{text: ANSWER, tone: PetSpeechToneEnumMap.Answer}]);
        const flat = quiet({energy: 0});
        PetBehaviorUtil.attend(flat, surroundings(), first);
        expect(flat.heard).toEqual([]);
    });

    it("by two people, or typed to by the second, turns to them only a while after its answer to the first, and answers each",
        () => {
        const turnsAfter = Math.max(PET_NEXT_SPEAKER_MS, PetBehaviorUtil.getReadTime(ANSWER));
        for (const spoken of [true, false])
        {
            const speaks = (b: PetBehavior) => (spoken ? PetBehaviorUtil.attend : PetBehaviorUtil.waitFor)(b,
                surroundings(), second);
            const b = quiet();
            PetBehaviorUtil.attend(b, surroundings(), first);
            live(b, REACTION_SECONDS);
            PetBehaviorUtil.answer(b, surroundings(), first, {text: ANSWER, mood: 0});
            live(b, 0.2);
            const answeredAt = Date.now();
            while (Date.now() - answeredAt < turnsAfter + 400)
            {
                if (!spoken || Date.now() == answeredAt)
                    speaks(b);
                live(b, 0.2);
                if (Date.now() - answeredAt < turnsAfter)
                    expect([b.targetId, b.saying]).toEqual([first, ANSWER]);
            }
            expect([b.action, b.targetId]).toEqual([A.Chat, second]);
            PetBehaviorUtil.answer(b, surroundings(), second, {text: "Now, what was it?", mood: 0});
            live(b, 0.4);
            expect([b.saying, b.addressee]).toEqual(["Now, what was it?", second]);
        }
    });

    it("stands turned to whoever types it a line from its next beat and for as long as they type, then waits for its answer",
        () => {
        const TELL_SECONDS = PET_TYPING_WAIT_MS / 2000;
        const b = quiet();
        for (let told = 0; told < 6; ++told)
        {
            PetBehaviorUtil.waitFor(b, surroundings(), first);
            live(b, 0.2);
            expect([b.action, b.targetId]).toEqual([A.Chat, first]);
            live(b, TELL_SECONDS - 0.2);
            expect(b.action).toBe(A.Chat);
        }
        // One who has said their line comes before one who only types.
        PetBehaviorUtil.attend(b, surroundings(), second);
        for (let elapsed = 0; elapsed < REACTION_SECONDS; elapsed += 0.2)
        {
            PetBehaviorUtil.waitFor(b, surroundings(), first);
            live(b, 0.2);
        }
        expect([b.action, b.targetId]).toEqual([A.Chat, second]);
        expect(b.actionUntil - Date.now()).toBeGreaterThan(PET_ANSWER_WAIT_MS - 1000 * REACTION_SECONDS - 400);

        // Told no more, it stands only a moment longer.
        const left = quiet();
        PetBehaviorUtil.waitFor(left, surroundings(), first);
        live(left, 0.2);
        expect(left.action).toBe(A.Chat);
        live(left, PET_TYPING_WAIT_MS / 1000 + 0.2);
        expect(left.action).not.toBe(A.Chat);
    });

    it.skipIf(SLEEP_AT > 1)("asleep, sleeps on while someone types it a line, and wakes to answer them once they say it", () => {
        const b = quiet({fatigue: 1});
        live(b, 0.4);
        PetBehaviorUtil.waitFor(b, surroundings(), first);
        live(b, 0.4);
        expect(b.action).toBe(A.Sleep);
        PetBehaviorUtil.attend(b, surroundings(), first);
        live(b, REACTION_SECONDS);
        expect([b.action, b.targetId]).toEqual([A.Chat, first]);
        expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Woken);
    });

    it.skipIf(PET_PANIC_START > 1)("in a panic, turns to them at once, scared, till its answer has been read, and then panics "
        + "on", () => {
        // (Its horror is kept from fading, so that only the talk keeps it from its panic.)
        const b = quiet();
        const beat = () => {
            b.needs.horror = 1;
            live(b, 0.2);
        };
        beat();
        expect(b.action).toBe(A.Panic);
        PetBehaviorUtil.attend(b, surroundings(), first);
        beat();
        expect([b.action, b.targetId, b.path]).toEqual([A.Chat, first, []]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Scared);
        PetBehaviorUtil.answer(b, surroundings(), first, {text: ANSWER, mood: -1});
        beat();
        expect(b.saying).toBe(ANSWER);
        while (Date.now() + 200 < b.sayingUntil)
        {
            beat();
            expect(b.action).toBe(A.Chat);
        }
        beat();
        expect(b.action).toBe(A.Panic);
    });

    it("by its name, answers where it stands, never going to them, whichever word comes first", () => {
        // (Its owner's browser may hear the line before it is told the line is for the pet, or after.)
        for (const heardFirst of [true, false])
        {
            const b = quiet();
            const hears = () => PetBehaviorUtil.hear(b, surroundings(), "a-first", "Rex, how are you?");
            if (heardFirst)
                hears();
            PetBehaviorUtil.attend(b, surroundings(), first);
            if (!heardFirst)
                hears();
            liveMoving(b, REACTION_SECONDS);
            PetBehaviorUtil.answer(b, surroundings(), first, {text: ANSWER, mood: 1});
            expect(liveMoving(b, 2).map(line => line.text)).toEqual([ANSWER]);
            expect(b.action).toBe(A.Chat);
            expect(b.at).toEqual(PET_FLOOR);
        }
    });
});

describe("what pets say", () => {
    // Everything of a kind any pet has to say.
    const toAnyone = [...PET_LINES.talks.flat(), ...PET_LINES.readingTalks.flat(),
        ...Object.values(PET_LINES.objectRemarks).flat(), ...Object.values(PET_LINES.readingObjectRemarks).flat(),
        ...Object.values(PET_LINES.pictureRemarks ?? {}).flat(), ...Object.values(PET_LINES.pictureTemplates ?? {}).flat(),
        ...Object.values(PET_LINES.editRemarks).flat(), ...(PET_LINES.cheers ?? []),
        ...Object.values(PET_LINES.weatherRemarks ?? {}).flat(), ...PET_LINES.strangerRemarks,
        ...PET_LINES.readingPersonRemarks, ...(PET_LINES.residentRemarks ?? [])];

    it("is never longer than a bubble takes, however they say it, pictures no control but a battery and a wrench, and spells "
        + "out no robot's sound, which their voice makes", () => {
        const spelled = new RegExp(String.raw`\b${PET_ROBOT_SOUND}\b`, "i");
        for (const line of PetLineMap.getAllLines())
        {
            const controls = [...line.text.matchAll(/<control name="(\w+)"\/>/g)].map(match => match[1]);
            expect(controls.every(control => control == "battery" || control == "wrench"), line.text).toBe(true);
            for (const said of [line, ...Array.from({length: 20}, () => PetLineMap.vary(line))])
            {
                expect(MessageLinkUtil.getVisibleLength(said.text), said.text).toBeLessThanOrEqual(PET_MESSAGE_MAX_LENGTH);
                expect(said.text).not.toMatch(spelled);
                expect(said.mood).toBe(line.mood);
            }
        }
        // Those made for any picture, with each picture's own words in.
        for (const said of Object.keys(PET_LINES.pictures ?? {}).flatMap(PetLineMap.getPictureRemarks))
            expect(MessageLinkUtil.getVisibleLength(said.text), said.text).toBeLessThanOrEqual(PET_MESSAGE_MAX_LENGTH);
    });

    it("calls them by the model printed on them, as they are told they are, and never calls an owner their human", () => {
        const modelNames = /\bAI[-\d][\w-]*/g;
        const said = PetLineMap.getAllLines().flatMap(line => line.text.match(modelNames) ?? []);
        expect(new Set(said)).toEqual(new Set([PET_MODEL_NAME]));
        const told = PetChatUtil.getInstructions(petSignal(ADMIN, "petAAAA1"), PetNeedsUtil.getFresh());
        expect(told.match(modelNames)).toEqual([PET_MODEL_NAME]);
        expect([...toAnyone, ...PET_LINES.ownerRemarks].map(line => line.text)
            .filter(text => /\b(my|your|its|their)( \w+)? humans?\b/i.test(text))).toEqual([]);
    });

    it("links only pages the site has, one a line and at the end of a chat", () => {
        const links = (line: PetLine) => MessageLinkUtil.parse(line.text).filter(segment => segment.kind == "link");
        const linking = PetLineMap.getAllLines().filter(line => line.text.includes("<link"));
        expect(linking.length).toBeGreaterThan(0);
        for (const line of linking)
        {
            expect(links(line), line.text).toHaveLength(1);
            const {href} = links(line)[0] as {href: string};
            expect(href.startsWith(`${SITE_URL}/`)).toBe(true);
            expect(fs.existsSync(path.join(PUBLIC_DIR, new URL(href).pathname.slice(1))), href).toBe(true);
        }
        for (let topic = 0; topic < PetLineMap.getNumSmallTalks(); ++topic)
            expect(PetLineMap.getSmallTalk(topic).slice(0, -1).flatMap(links)).toEqual([]);
    });

    it("presumes an owner of its own, or of whoever hears it, only in a line marked so, which none that is nobody's says", () => {
        for (const line of toAnyone.filter(line => /\b(my|your) owner\b/i.test(line.text)))
            expect(line.owned, line.text).toBe(true);
        const saidByRoomsPet = evenDraws(200).flatMap(draw => holdDraw(draw, () => [
            ...PetLineMap.getSmallTalk(PetLineMap.pickSmallTalk(false)!), PetLineMap.pickPersonRemark(false, "Sam", false)!,
            ...Object.keys(PET_LINES.objectRemarks).map(objectType => PetLineMap.pickObjectRemark(objectType, false)!),
            ...(Object.keys(PET_LINES.editRemarks) as (keyof typeof PET_LINES.editRemarks)[]).flatMap(kind =>
                [PetLineMap.pickEditRemark(kind, false)!, PetLineMap.pickCheer(kind, false)!])]));
        expect(saidByRoomsPet.filter(line => line.owned)).toEqual([]);
    });

    it("says of a thing near it what its picture shows, as often as its word is on the picture", async () => {
        await harness.loadRoom(HUB_ID);
        const picture = Object.keys(PET_LINES.pictures!).find(path => PET_LINES.pictures![path].sort == "object")!;
        const prop = new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName, ObjectTypeConfigMap.getIndexByType("Prop"),
            "a-prop", new ObjectTransform({...PET_FLOOR, y: PET_FLOOR.y + HEAD_HEIGHT}, {x: 0, y: 0, z: 1}, {...UNIT_VEC3}),
            {[ObjectMetadataKeyEnumMap.ImagePath]: new EncodableByteString(picture)});
        // (No word about a writing, which would come before either.)
        PetLineMap.use({...PET_LINES, readingObjectRemarks: {}});
        onTestFinished(() => PetLineMap.use(PET_LINES));
        for (const draw of drawsAbout(PICTURE_REMARK_CHANCE))
        {
            const b = behave();
            keepToItself(b);
            b.nextRemarkAt = 0;
            holdDraw(draw, () => PetBehaviorUtil.update(b, {...surroundings(), objectById: {[prop.objectId]: prop}}, 0.2));
            const pool = (draw < PICTURE_REMARK_CHANCE) ? PetLineMap.getPictureRemarks(picture) : PET_LINES.objectRemarks.Prop;
            expect(pool.some(line => b.saying.includes(line.text)), `${draw}: ${b.saying}`).toBe(true);
        }
    });

    it("chats in what browsers fetch, as the server has it, which the client's bundle carries none of", () => {
        // Written by the game's build (see PetLinesBuilder): one left stale here would have browsers chat out of step.
        const written = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, "app/assets", PET_LINES_ASSET_PATH), "utf8"));
        expect(written).toEqual(JSON.parse(JSON.stringify(PET_LINES)));
        const shared = fs.readFileSync(path.resolve(__dirname, "../../../src/shared/object/maps/petLineMap.ts"), "utf8");
        expect(shared).not.toContain(PET_LINES.talks[0][0].text);
    });
});

describe("a pet's way, as the room is told it", () => {
    const standing = (feet: Vec3) => PetBodyUtil.getStandingPos(feet);

    it("is a stretch at a time: none while it stands turning, then as far as the next corner it turns at", () => {
        const north = {x: PET_FLOOR.x, y: 0, z: PET_FLOOR.z - 2};
        const northEast = {x: PET_FLOOR.x + 2, y: 0, z: PET_FLOOR.z - 2};
        const farEast = {x: PET_FLOOR.x + 4, y: 0, z: PET_FLOOR.z - 2};
        // It faces north: its way goes north, turns east at a right angle, and goes on east.
        const b = behave();
        b.path = [north, northEast, farEast];
        b.speed = 1;
        ++b.pathRevision;
        const sync = PetPathSyncUtil.create(standing(b.at));
        PetBehaviorUtil.steer(b, 0.001);
        expect(b.turning).toBe(false);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toEqual([{pos: standing(north), speed: 1}]);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toBeUndefined();

        // At the corner it stands and turns, where the room has it stand already: nothing more is told.
        PetPathSyncUtil.advance(sync, 2);
        b.at = {...north};
        vi.setSystemTime(Date.now() + 2000);
        expect(PetBehaviorUtil.steer(b, 0.001)).toEqual({x: 0, y: 0, z: 0});
        expect(b.turning).toBe(true);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(north))).toBeUndefined();

        // Turned, it goes on, and the rest, which runs straight, is told whole.
        b.facing = 90;
        expect(PetBehaviorUtil.steer(b, 0.001).x).toBeGreaterThan(0);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(north))?.map(waypoint => waypoint.pos))
            .toEqual([standing(northEast), standing(farEast)]);
    });

    it("is where its body has been, once physics has it off that way: there in a beat at first, then point by point, as fast "
        + "as it went", () => {
        const STEP = TRAIL_STEP_SECONDS;
        const b = behave();
        const start = standing(b.at);
        const up = (height: number) => ({...start, y: start.y + height});
        const sync = PetPathSyncUtil.create(start);
        // A beat of its body's steps, each as long as one is kept for and leaving it so high: what the room is told of it.
        const throwUp = (heights: number[]) => {
            for (const height of heights)
            {
                PetPathSyncUtil.trace(sync, up(height), STEP);
                PetPathSyncUtil.advance(sync, STEP);
            }
            return PetPathSyncUtil.takeWaypoints(sync, b, up(heights[heights.length - 1]));
        };
        expect(PetPathSyncUtil.takeWaypoints(sync, b, start)).toBeUndefined();
        expect(throwUp([0.2, 0.5, 0.9, 1.2])).toEqual([{pos: up(1.2), speed: expect.closeTo(1.2 / (4 * STEP), 6), carried: true}]);
        expect(throwUp([1.3, 1.2, 0.9, 0.6])).toEqual([[1.3, 0.1], [1.2, 0.1], [0.9, 0.3], [0.6, 0.3]].map(([height, rise]) =>
            ({pos: up(height), speed: expect.closeTo(rise / STEP, 6), carried: true})));
        // Lying still there, nothing more is told of it.
        expect(throwUp([0.6, 0.6, 0.6, 0.6])).toBeUndefined();
        expect(sync.shownAt.y).toBeCloseTo(up(0.6).y, 6);
    });
});

describe("where a pet can go", () => {
    // A platform of blocks so many layers high, in open floor (each at a place of its own), and a walker's way from
    // the floor beside it to its top, where a pet can stand.
    function findWayOnto(layers: number, walker: typeof PET_WALKER, z: number): unknown
    {
        const voxels = getRoom().voxelGrid.voxels;
        for (let x = 24.25; x < 26; x += VOXEL_CELL_SIZE)
        {
            for (let dz = -0.75; dz < 1; dz += VOXEL_CELL_SIZE)
            {
                const voxel = VoxelQueryUtil.getVoxel(voxels, VoxelQueryUtil.getVoxelRowFromWorldZ(z + dz),
                    VoxelQueryUtil.getVoxelColFromWorldX(x))!;
                for (let layer = 0; layer < layers; ++layer)
                    voxel.blockLayerMask |= 1 << layer;
            }
        }
        const start = VoxelPathUtil.findStandingVertexNear(voxels, {x: 22, y: 0, z}, 0, undefined, PET_WALKER);
        const goal = VoxelPathUtil.findStandingVertexNear(voxels, {x: 25, y: layers * COLLISION_LAYER_HEIGHT, z}, 0,
            undefined, PET_WALKER);
        expect(start).toBeDefined();
        expect(goal).toBeDefined();
        return VoxelPathUtil.findPath(voxels, start!, goal!, undefined, walker);
    }

    beforeEach(async () => {
        await harness.loadRoom(HUB_ID);
    });

    it("finds a way up a wall as high as it climbs, and none up one a block higher", () => {
        expect(findWayOnto(PET_CLIMB_LAYERS, PET_WALKER, 12)).toBeDefined();
        expect(findWayOnto(PET_CLIMB_LAYERS + 1, PET_WALKER, 18)).toBeUndefined();
    });

    it.skipIf(PLAYER_WALKER.climbLayers < 1 || PLAYER_WALKER.climbLayers >= PET_CLIMB_LAYERS)(
        "leaves a player, who climbs less, at the foot of a wall it climbs", () => {
        expect(findWayOnto(PET_CLIMB_LAYERS, PLAYER_WALKER, 12)).toBeUndefined();
        expect(findWayOnto(PLAYER_WALKER.climbLayers, PLAYER_WALKER, 18)).toBeDefined();
    });

    describe.skipIf(NO_ROOM_FOR_LEDGES)("by an edge higher than it goes down of its own accord", () => {
        // A furious pet, and one it hates, of whichever sign and id makes it so; none where it hates no such pet.
        const GRUFF = identity("Grr", {sociability: 0, zodiac: 0});
        const FOE = Array.from({length: 100}, (_, i) => `petB${String(i).padStart(4, "0")}`).flatMap(objectId =>
            Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => ({objectId, ownerUserID: "someone",
                identity: identity("Arf", {sociability: 0, zodiac}), shown: PetShownStateUtil.decode("")})))
            .find(pet => PetAffinityUtil.hates("petAAAA1", GRUFF.traits, pet.objectId, pet.identity.traits));
        const furious = (at: Vec3) => {
            const b = behave(GRUFF, {anger: 1}, "an-owner", at);
            keepToItself(b);
            return b;
        };

        // Its life with its foe so far east of it, the draws by which it sets on it held low, until it is as told: whether
        // it comes to be, in a couple of seconds.
        function comesTo(b: PetBehavior, foeOff: number, isSo: () => boolean): boolean
        {
            const pets = [{...FOE!, at: {...b.at, x: b.at.x + foeOff}}];
            for (let beat = 0; beat < 10; ++beat)
            {
                vi.setSystemTime(Date.now() + 200);
                holdDraw(0, () => PetBehaviorUtil.update(b, {...surroundings(), pets}, 0.2));
                if (isSo())
                    return true;
                const velocity = PetBehaviorUtil.steer(b, 0.2);
                b.at = {x: b.at.x + velocity.x * 0.2, y: b.at.y, z: b.at.z + velocity.z * 0.2};
            }
            return false;
        }

        // (It sees its foe, a charge at it crosses the whole of the gap, a strike lands from where a charge stops, and
        // backing off takes the whole of its body over the edge.)
        const FOE_APART = 3;
        it.skipIf(FOE == undefined || ATTACK_ANGER > 1 || ATTACK_SIGHT < FOE_APART || FOE_APART - PET_CHARGE_STOP_DISTANCE < 1.5
            || HIT_DISTANCE < PET_CHARGE_STOP_DISTANCE || BACK_OFF_DISTANCE < 1)(
            "sets on no pet across it, nor backs off over it from one it has struck", () => {
            for (const {layers, goesDown} of LEDGES)
            {
                const charging = furious(raiseFloor(layers, east => east > 0.5 && east < 1.5));
                expect(comesTo(charging, FOE_APART, () => charging.action == A.Attack), `${layers} layers`).toBe(goesDown);

                const striking = furious(raiseFloor(layers, east => east < -0.5));
                expect(comesTo(striking, PET_CHARGE_STOP_DISTANCE, () => striking.hits > 0)).toBe(true);
                expect(striking.path.length > 0, `${layers} layers`).toBe(goesDown);
            }
        });

        it("gives up the way it is on as soon as the floor along it is gone", () => {
            for (const {layers, goesDown} of LEDGES)
            {
                const b = behave(identity(), {}, "an-owner", raiseFloor(layers));
                b.nextWanderAt = Date.now();
                // (The draw for the farthest place it may wander to.)
                holdDraw(0.999, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
                expect(b.action).toBe(A.Wander);
                expect(b.path.length).toBeGreaterThan(0);
                // All of the floor but where it stands.
                raiseFloor(layers, (east, south) => Math.max(Math.abs(east), Math.abs(south)) > 0.5);
                live(b, 0.2);
                expect(b.path.length > 0, `${layers} layers`).toBe(goesDown);
            }
        });

        it("goes over it at nothing it does, several of them living together on both sides of it, among people they like, "
            + "and startled now and then", async () => {
            seedRandom(1);
            // An island of floor with a gap all round it, half of them on it and half across: each half's owner is on the
            // other side.
            const GAP_FROM = 4, GAP_TO = 7;
            const isGap = (east: number, south: number) => {
                const off = Math.max(Math.abs(east), Math.abs(south));
                return off > GAP_FROM && off < GAP_TO;
            };
            const floor = raiseFloor(MAX_NPC_DROP_LAYERS + 1, isGap);
            const spot = (east: number, south: number) => ({x: floor.x + east, y: floor.y, z: floor.z + south});
            for (const [id, at] of [["on-it", spot(1, 1)], ["across", spot(8, 1)]] as const)
                await join(id, {...at, y: at.y + STANDING_Y});
            const pets = Array.from({length: 8}, (_, i) => {
                const level = (shift: number) => Math.floor(Math.random() * PET_TRAIT_LEVELS + shift) % PET_TRAIT_LEVELS;
                return behave(identity(`Rex ${i}`, {dependence: level(0), sociability: level(1), aggressiveness: level(2),
                    bravery: level(0), curiosity: level(1), zodiac: Math.floor(Math.random() * NUM_ZODIAC_SIGNS)}),
                    {anger: Math.random()}, (i % 2 == 0) ? "across" : "on-it",
                    (i % 2 == 0) ? spot(i - 3, -2) : spot(i - 3, 8), `petAAAA${i}`);
            });
            // Any part of its body over floor keeps a pet up.
            const isUp = ({x, z}: Vec3) => [-0.5, 0, 0.5].some(dx => [-0.5, 0, 0.5].some(dz =>
                !isGap(x + dx * PET_HITBOX_WIDTH - floor.x, z + dz * PET_HITBOX_WIDTH - floor.z)));
            const fell: string[] = [];
            for (let beat = 0; beat < 600; ++beat)
            {
                vi.setSystemTime(Date.now() + 200);
                const around = surroundings();
                const seen = pets.map(pet => ({objectId: pet.objectId, ownerUserID: pet.ownerUserID, identity: pet.identity,
                    at: pet.at, shown: PetBehaviorUtil.getShownState(pet)}));
                for (const pet of pets)
                {
                    const s = {...around, pets: seen.filter(other => other.objectId != pet.objectId)};
                    if (beat % 60 == 0)
                        PetBehaviorUtil.expose(pet, s, spot(4 - 8 * Math.random(), 4 - 8 * Math.random()), PET_BLAST_FRIGHT);
                    if (beat % 60 == 30)
                        PetBehaviorUtil.hear(pet, s, pet.ownerUserID, pet.identity.name);
                    PetBehaviorUtil.update(pet, s, 0.2);
                    for (let step = 0; step < 4; ++step)
                    {
                        const velocity = PetBehaviorUtil.steer(pet, 0.05);
                        pet.at = {x: pet.at.x + velocity.x * 0.05, y: pet.at.y, z: pet.at.z + velocity.z * 0.05};
                        if (!isUp(pet.at))
                            fell.push(`action ${pet.action} at beat ${beat}`);
                    }
                }
            }
            expect(fell).toEqual([]);
        });
    });
});

describe("how a pet looks", () => {
    const C = PetCompositionConstants;
    const isLabel = (i: number) => i >= C.firstLabelIndex && i < C.firstLabelIndex + C.numLabels;

    it("rusts on more of its tin the more rust it shows, the most as scrap, never all of it, nor ever the labels its name is on", () => {
        const parts = PetCompositionUtil.buildParts();
        const ages: number[] = [];
        for (let rust = 0; rust < PET_RUST_LEVELS; ++rust)
        {
            PetCompositionUtil.pose(parts, rust, PET_RUST_LEVELS, PET_BATTERY_LEVELS, FaceExpressionEnumMap.Neutral, false, false);
            ages.push(parts[C.baseIndex].rust!);
            parts.forEach((part, i) => {
                if (part.materialId == INSTANCED_TIN_MATERIAL_ID)
                    expect(part.rust).toBe(isLabel(i) ? -1 : ages[rust]);
            });
        }
        expect(ages[0]).toBe(-1);
        expect(ages[ages.length - 1]).toBeLessThan(1);
        ages.slice(1).forEach((age, i) => expect(age).toBeGreaterThan(ages[i]));
        // As scrap, no less rusty than it ever was, but for its labels, and still short of rusted through.
        PetCompositionUtil.poseScrap(parts);
        const scrapAge = parts[C.baseIndex].rust!;
        expect(scrapAge).toBeGreaterThanOrEqual(ages[ages.length - 1]);
        expect(scrapAge).toBeLessThan(1);
        parts.forEach((part, i) => {
            if (part.materialId == INSTANCED_TIN_MATERIAL_ID)
                expect(part.rust).toBe(isLabel(i) ? -1 : scrapAge);
        });
    });

    it("is painted the color it was generated with, and prints in an ink that shows on it", () => {
        const colors = ColorPaletteMap[PET_COLOR_PALETTE_NAME].map(hex => ColorUtil.hexToRGB(hex));
        // One stored with no color chosen is the first.
        expect(PetIdentityUtil.getBodyColor(PetIdentityUtil.decode(""))).toEqual(colors[0]);
        const derive = PetTypeConfigUtil.getComponents().instancedMeshComposer!.deriveParts!;
        colors.forEach((color, colorIndex) => {
            const parts = PetCompositionUtil.buildParts();
            const pet = new AddObjectSignal(HUB_ID, "an-owner", "An Owner", ObjectTypeConfigMap.getIndexByType("Pet"), "petAAAA1",
                new ObjectTransform({...PET_FLOOR}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}),
                {[ObjectMetadataKeyEnumMap.PetIdentity]: new EncodableByteString(PetIdentityUtil.encode(
                    {...identity(), colorIndex}))});
            derive(pet, parts);
            expect(parts[C.baseIndex].color).toEqual(color);
            expect(parts[C.headIndex].color).toEqual(color);
        });
        // What is printed shows on a body of any color, the palette's or not: in dark ink wherever that stands this far
        // off the body's own brightness (of the way from black to white) at the least, and elsewhere in light ink,
        // which then does.
        const brightness = (c: Vec3) => (0.299 * c.x + 0.587 * c.y + 0.114 * c.z) / 255;
        const printsToShow = (color: Vec3) => {
            const ink = PetCompositionUtil.getPrintInk(color);
            const darkShows = brightness(color) - brightness(C.inkColor) >= C.minPrintContrast;
            expect(ink).toEqual(darkShows ? C.inkColor : C.lightInkColor);
            expect(Math.abs(brightness(ink) - brightness(color))).toBeGreaterThanOrEqual(C.minPrintContrast);
        };
        colors.forEach(printsToShow);
        const channel = fc.integer({min: 0, max: 255});
        fc.assert(fc.property(fc.record({x: channel, y: channel, z: channel}), printsToShow));
    });
});

describe("coming into a room after their owner", () => {
    const boxesOverlap = (a: Vec3, b: Vec3) => Math.abs(a.x - b.x) < 2 * PetBodyUtil.getBox(a).halfSize.x
        && Math.abs(a.z - b.z) < 2 * PetBodyUtil.getBox(a).halfSize.z;

    it("a pet waits for the spot to clear, then comes in beside it, and the next beside that one", async () => {
        const owner = await join("an-owner");
        const arrival = harness.getPlayerObject(owner.user.id)!.transform;
        const entrance = PetEntranceUtil.create(getRoom(), arrival, ["petAAAA1", "petAAAA2", "petAAAA3"], Date.now());
        // Its owner stands on the spot, having been put down there.
        expect(PetEntranceUtil.isFree(getRoom(), entrance.spot.pos)).toBe(false);
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, Date.now() + PET_ENTRANCE_PATIENCE_MS - 1)).toBeUndefined();

        // Each comes in where the last one would have, had it not stood there still.
        const taken: Vec3[] = [];
        for (const petId of ["petAAAA1", "petAAAA2", "petAAAA3"])
        {
            vi.setSystemTime(Date.now() + PET_ENTRANCE_PATIENCE_MS);
            const next = PetEntranceUtil.takeNext(getRoom(), entrance, Date.now());
            expect(next?.petId).toBe(petId);
            expect(PetEntranceUtil.isFree(getRoom(), next!.pos)).toBe(true);
            expect(taken.some(pos => boxesOverlap(pos, next!.pos))).toBe(false);
            taken.push(next!.pos);
            // (A pet of the room's stands in for it, which nobody has to have paid for.)
            const body = petSignal(ADMIN, petId, identity("Rex", {}, 1), PetBodyUtil.getFeet(next!.pos), SERVER_PET_TYPE_INDEX);
            expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, body)).toBe(true);
        }
        expect(entrance.waiting).toEqual([]);
    });

    it.skipIf(NO_ROOM_FOR_LEDGES)("with someone on the spot, a pet looks for room over no edge higher than it goes down", async () => {
        const owner = await join("an-owner");
        for (const {layers, goesDown} of LEDGES)
        {
            // All that is left of the spot's floor is under them, with a gap all round it.
            const at = raiseFloor(layers, (east, south) => {
                const off = Math.max(Math.abs(east), Math.abs(south));
                return off > 0.5 && off < 1.5;
            });
            moveTo(owner, {...at, y: at.y + STANDING_Y});
            const found = PetEntranceUtil.findFreeNearby(getRoom(), PetBodyUtil.getStandingPos(at), 4);
            expect(found != undefined, `${layers} layers`).toBe(goesDown);
        }
    });

    it("a pet whose owner came in by a door is put behind it, to walk straight out of it, and on to wherever it is bound", async () => {
        await harness.loadRoom(HUB_ID);
        const door = getObjects(ObjectTypeConfigMap.getIndexByType("Door"))[0];
        const behind = DoorEntranceUtil.getArrivalTransform(getRoom(), door);
        const entrance = PetEntranceUtil.create(getRoom(), behind, ["petAAAA1", "petAAAA2"], Date.now());
        const spot = entrance.spot.pos;
        // Not while its owner is still behind the door, where it would set out inside them: unless they stay there.
        const owner = await join("an-owner", behind.pos);
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, Date.now() + PET_ENTRANCE_PATIENCE_MS - 1)).toBeUndefined();
        const impatient = PetEntranceUtil.create(getRoom(), behind, ["petAAAA9"], Date.now());
        expect(PetEntranceUtil.takeNext(getRoom(), impatient, Date.now() + PET_ENTRANCE_PATIENCE_MS)?.way)
            .toEqual([PetBodyUtil.getFeet(spot)]);
        moveTo(owner, STRANGER_SPOT);
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, Date.now()))
            .toEqual({petId: "petAAAA1", pos: entrance.from, way: [PetBodyUtil.getFeet(spot)]});

        // With someone standing on the spot for too long, the next goes out by the spot all the same, and then aside.
        const body = petSignal(ADMIN, "petBBBB1", identity("Rex", {}, 1), PetBodyUtil.getFeet(spot), SERVER_PET_TYPE_INDEX);
        expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, body)).toBe(true);
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, Date.now())).toBeUndefined();
        const next = PetEntranceUtil.takeNext(getRoom(), entrance, Date.now() + PET_ENTRANCE_PATIENCE_MS)!;
        expect(next.pos).toEqual(entrance.from);
        expect(next.way).toHaveLength(2);
        expect(next.way[0]).toEqual(PetBodyUtil.getFeet(spot));
        expect(PetEntranceUtil.isFree(getRoom(), PetBodyUtil.getStandingPos(next.way[1]))).toBe(true);
    });

    it("on its way in a pet does nothing else, and gives up before long where it can't get there", async () => {
        await harness.loadRoom(HUB_ID);
        const spot = {x: PET_FLOOR.x, y: 0, z: PET_FLOOR.z - 1};
        // (Far gone in a fright, which would have it run about.)
        const b = behave(identity(), {horror: 1});
        PetBehaviorUtil.enter(b, [spot], Date.now());
        let nearest = Infinity;
        for (let beat = 0; beat < 100 && b.enteringUntil > 0; ++beat)
        {
            expect(b.action).toBe(A.Idle);
            liveMoving(b, 0.1, 0.1);
            nearest = Math.min(nearest, Math.hypot(b.at.x - spot.x, b.at.z - spot.z));
        }
        expect(nearest).toBeLessThan(0.3);
        const stuck = behave();
        PetBehaviorUtil.enter(stuck, [spot], Date.now());
        live(stuck, PET_ENTERING_TIMEOUT_MS / 1000 - 0.5);
        expect(stuck.enteringUntil).toBeGreaterThan(0);
        live(stuck, 1);
        expect(stuck.enteringUntil).toBe(0);
    });
});

describe("owning a pet", () => {
    it(`is bought for $${PET_PRICE_DOLLARS} as it is generated: listed on its user's player, and written to their row with what it cost`, async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS + 4);
        const other = await join("another", STRANGER_SPOT);
        forget(other);

        expect(add(user, petSignal(user.user, "petAAAA1", identity("Rex", {bravery: TOP_LEVEL})))).toBe(true);
        expect(getRoom().objectById["petAAAA1"]).toBeDefined();
        expect(dollarsOf(user)).toBe(4);
        expect(recordsOf(user).map(record => record.petId)).toEqual(["petAAAA1"]);
        expect(recordsOf(user)[0].identity).toEqual(identity("Rex", {bravery: TOP_LEVEL}));
        expect(recordsOf(user)[0].needs).toEqual(PetNeedsUtil.getFresh());
        // The room sees the pet, and whose it is.
        expect(getPendingSignals(other, "addObjectSignal").map((signal: AddObjectSignal) => signal.objectId)).toEqual(["petAAAA1"]);
        expect(getPendingSignals(other, "setObjectMetadataSignal").some((signal: SetObjectMetadataSignal) =>
            signal.metadataKey == PETS_KEY)).toBe(true);

        // The pet and its price reach the row as one write.
        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(vi.mocked(DBPetUtil.savePets)).toHaveBeenCalledTimes(1);
        expect(vi.mocked(DBPetUtil.savePets)).toHaveBeenCalledWith(user.user.id,
            harness.getPlayerMetadata(user.user.id)![PETS_KEY], -PET_PRICE_DOLLARS);
        expect(storedRecordsOf(user.user.id).map(record => record.petId)).toEqual(["petAAAA1"]);
    });

    it("is refused whoever has too few dollars, gives it no name, is not its owner, or has as many as anyone may", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS - 1);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(false);
        expect(recordsOf(user)).toEqual([]);
        expect(dollarsOf(user)).toBe(PET_PRICE_DOLLARS - 1);

        user.socketUserContext.inventory[DOLLAR] = 100 * PET_PRICE_DOLLARS;
        expect(add(user, petSignal(user.user, "petAAAA1", identity("")))).toBe(false);
        expect(add(user, petSignal(new User("another", "another", UserTypeEnumMap.Member, "", ""), "petAAAA1"))).toBe(false);
        // A pet that follows its user has no health of its own to keep, and an id as a record takes.
        expect(add(user, petSignal(user.user, "petAAAA1", identity("Rex", {}, 1)))).toBe(false);
        expect(add(user, petSignal(user.user, "not-a-pet-id"))).toBe(false);
        // Past the room's side.
        expect(add(user, petSignal(user.user, "petAAAA1", identity(), {...PET_FLOOR, x: -1}))).toBe(false);
        expect(dollarsOf(user)).toBe(100 * PET_PRICE_DOLLARS);

        // In rows of eight, well apart.
        for (let i = 0; i < MAX_PETS_PER_USER; ++i)
        {
            expect(add(user, petSignal(user.user, `petAAA${String(i).padStart(2, "0")}`, identity(),
                {x: 8.5 + 1.5 * (i % 8), y: 0, z: 22.5 + 1.5 * Math.floor(i / 8)}))).toBe(true);
        }
        expect(add(user, petSignal(user.user, "petAAAAz", identity(), {x: 8.5, y: 0, z: 27.5}))).toBe(false);
        expect(recordsOf(user)).toHaveLength(MAX_PETS_PER_USER);
        expect(dollarsOf(user)).toBe((100 - MAX_PETS_PER_USER) * PET_PRICE_DOLLARS);
    });

    // Pets of ids as long as a record's, the first kept in the record a guest has from before; which a record holds only
    // while its stored format does (see PetRecordUtil).
    const guestPetIds = ["1", "2"].map(n => n.padStart(PET_ID_LENGTH, "p"));
    const guestRecord = PetRecordUtil.encode([{petId: guestPetIds[0], identity: identity("Rex"),
        needs: PetNeedsUtil.getFresh()}]);
    const recordHoldsPets = isDeepStrictEqual(PetRecordUtil.decode(guestRecord),
        [{petId: guestPetIds[0], needs: PetNeedsUtil.getFresh(), identity: identity("Rex")}]);
    it.skipIf(!recordHoldsPets)("is refused a guest, who must sign in for one, while a pet their record lists still comes in "
        + "after them", async () => {
        const guest = await join("a-guest", OWNER_SPOT, {userType: UserTypeEnumMap.Guest,
            playerMetadata: {[PETS_KEY]: guestRecord}}, 10 * PET_PRICE_DOLLARS);
        expect(add(guest, petSignal(guest.user, guestPetIds[1], identity("Max")))).toBe(false);
        expect(recordsOf(guest).map(record => record.petId)).toEqual([guestPetIds[0]]);
        expect(dollarsOf(guest)).toBe(10 * PET_PRICE_DOLLARS);

        expect(add(guest, petSignal(guest.user, guestPetIds[0], identity("Rex")))).toBe(true);
        expect(dollarsOf(guest)).toBe(10 * PET_PRICE_DOLLARS);
    });

    it("leaves with its user and comes in after them for nothing, as who their record says it is", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        await DBUserWriteQueueUtil.settle(user.user.id);
        await harness.disconnectUser(user);
        expect(getRoom().objectById["petAAAA1"]).toBeUndefined();
        expect(storedRecordsOf(user.user.id).map(record => record.petId)).toEqual(["petAAAA1"]);

        const back = harness.reconnectUser(user);
        await harness.joinRoom(back, HUB_ID);
        moveTo(back, OWNER_SPOT);
        expect(recordsOf(back).map(record => record.petId)).toEqual(["petAAAA1"]);
        back.socketUserContext.inventory[DOLLAR] = 0;
        // Under another name it is nobody's pet.
        expect(add(back, petSignal(back.user, "petAAAA1", identity("Max")))).toBe(false);
        expect(add(back, petSignal(back.user, "petAAAA1"))).toBe(true);
        expect(dollarsOf(back)).toBe(0);
        expect(recordsOf(back)).toHaveLength(1);
    });

    it("is told how it is by its user's reports, which add and remove no pet, and by nothing else its user sets", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0.4, energy: 0.6},
            petZZZZ9: PetNeedsUtil.getFresh()})).toBe(true);
        expect(recordsOf(user).map(record => record.petId)).toEqual(["petAAAA1"]);
        expect(Math.abs(recordsOf(user)[0].needs.health - 0.4)).toBeLessThan(FINE_STEP);
        expect(Math.abs(recordsOf(user)[0].needs.energy - 0.6)).toBeLessThan(FINE_STEP);

        // A whole record of their own making is refused: pets for nothing.
        const forged = PetRecordUtil.encode([{petId: "petZZZZ9", identity: identity("Free"), needs: PetNeedsUtil.getFresh()}]);
        const player = harness.getPlayerObject(user.user.id)!;
        expect(ObjectUpdateUtil.canSetObjectMetadata(user.user, getRoom(),
            new SetObjectMetadataSignal(HUB_ID, player.objectId, PETS_KEY, forged))).toBe(false);
        expect(recordsOf(user).map(record => record.petId)).toEqual(["petAAAA1"]);
    });

    it("is sold by its owner taking it away, for what it is worth in the health it is in, and by nobody else", async () => {
        const user = await join("someone", OWNER_SPOT, {}, 2 * PET_PRICE_DOLLARS);
        const other = await join("another", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(add(user, petSignal(user.user, "petAAAA2", identity("Max"), OTHER_PET_FLOOR))).toBe(true);
        expect(remove(other, "petAAAA1")).toBe(false);
        expect(getRoom().objectById["petAAAA1"]).toBeDefined();

        // In full health, for its sale price.
        expect(remove(user, "petAAAA1")).toBe(true);
        expect(dollarsOf(user)).toBe(PET_SALE_PRICE_DOLLARS);
        expect(recordsOf(user).map(record => record.petId)).toEqual(["petAAAA2"]);
        // In poor health, for as much less.
        expect(report(user, {petAAAA2: {...PetNeedsUtil.getFresh(), health: 0.2}})).toBe(true);
        expect(remove(user, "petAAAA2")).toBe(true);
        expect(PetSaleUtil.getPrice(0.2)).toBe(Math.round(0.2 * PET_SALE_PRICE_DOLLARS));
        expect(dollarsOf(user)).toBe(PET_SALE_PRICE_DOLLARS + PetSaleUtil.getPrice(0.2));
        expect(recordsOf(user)).toEqual([]);

        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(vi.mocked(DBPetUtil.savePets)).toHaveBeenLastCalledWith(user.user.id, "", PetSaleUtil.getPrice(0.2));
        expect(storedRecordsOf(user.user.id)).toEqual([]);
    });

    it("forgets its owner once sold, an answer of its still on its way included", async () => {
        const user = await join("a-talker", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        const key = ChatMemoryUtil.getPetKey(user.user.id, "petAAAA1");
        const open = () => ChatMemoryUtil.open(user.user.id, key, Date.now(), false);
        const kept = () => harness.getStoredChatMemory(user.user.id);
        ChatMemoryUtil.apply(await open(), [{scope: "target", line: undefined, text: "Likes frogs"}], Date.now());
        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(kept()).toEqual({[key]: expect.stringContaining("Likes frogs")});

        const onItsWay = await open();
        expect(remove(user, "petAAAA1")).toBe(true);
        await vi.waitFor(() => expect(kept()).toEqual({}));
        // What it noted for every helper and pet to share is still theirs.
        ChatMemoryUtil.apply(onItsWay, [{scope: "general", line: undefined, text: "Loves jazz"},
            {scope: "target", line: undefined, text: "Said goodbye"}], Date.now());
        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(kept()).toEqual({[CHAT_MEMORY_GENERAL_KEY]: "Loves jazz"});
    });

    it("dies once its user's report has it out of health: gone, unlisted, and left as scrap only its owner or an admin removes", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const stranger = await join("a-stranger", STRANGER_SPOT);
        const admin = await join("an-admin", {x: 24.5, y: STANDING_Y, z: 12.5}, {userType: UserTypeEnumMap.Admin});
        expect(add(user, petSignal(user.user, "petAAAA1", identity("Rex")))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);

        expect(getRoom().objectById["petAAAA1"]).toBeUndefined();
        expect(recordsOf(user)).toEqual([]);
        expect(dollarsOf(user)).toBe(0);
        const scraps = getObjects(SCRAP_TYPE_INDEX);
        expect(scraps).toHaveLength(1);
        expect(PetIdentityUtil.getObjectIdentity(scraps[0]).name).toBe("Rex");
        expect(scraps[0].sourceUserID).toBe(user.user.id);
        expect(Math.hypot(scraps[0].transform.pos.x - PET_FLOOR.x, scraps[0].transform.pos.z - PET_FLOOR.z)).toBeLessThan(1);

        expect(remove(stranger, scraps[0].objectId)).toBe(false);
        expect(remove(admin, scraps[0].objectId)).toBe(true);
        expect(getObjects(SCRAP_TYPE_INDEX)).toEqual([]);
        expect(dollarsOf(admin)).toBe(0);

        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(storedRecordsOf(user.user.id)).toEqual([]);
    });

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("leaves scrap in a restricted zone too, its owner's to take away there", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        addRestrictedZone(getRoom(), {rowMin: 0, rowMax: NUM_VOXEL_ROWS - 1, colMin: 0, colMax: NUM_VOXEL_COLS - 1});
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        const scraps = getObjects(SCRAP_TYPE_INDEX);
        expect(scraps).toHaveLength(1);
        expect(remove(user, scraps[0].objectId)).toBe(true);
        expect(dollarsOf(user)).toBe(0);
    });

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("leaves scrap on the room's roof too, which anyone may move there", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const stranger = await join("a-stranger", STRANGER_SPOT);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        const pet = getRoom().objectById["petAAAA1"], roof = {...PET_FLOOR, y: MAX_ROOM_Y};
        Object.assign(pet.transform.pos, PetBodyUtil.getStandingPos(roof));
        PhysicsManager.setObjectTransform(HUB_ID, "petAAAA1", pet.transform, true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        const scrap = getObjects(SCRAP_TYPE_INDEX)[0];
        expect(scrap.transform.pos).toEqual(roof);

        const further = {...roof, x: roof.x + 2};
        ServerObjectManager.onSetObjectTransformSignalReceived(stranger.socketUserContext, new SetObjectTransformSignal(HUB_ID,
            scrap.objectId, new ObjectTransform({...further}, scrap.transform.dir, scrap.transform.scale), true));
        expect(getRoom().objectById[scrap.objectId].transform.pos).toEqual(further);
    });

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("leaves scrap right on a lamp it stood on, which may still be moved under it", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const lyingAt = (pos: Vec3) => new ObjectTransform({...pos}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3});
        expect(add(user, new AddObjectSignal(HUB_ID, user.user.id, user.user.userName, LAMP_TYPE_INDEX, "a-lamp",
            lyingAt(PET_FLOOR), {}))).toBe(true);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        expect(getObjects(SCRAP_TYPE_INDEX)[0].transform.pos).toEqual(PET_FLOOR);

        const further = {...PET_FLOOR, x: PET_FLOOR.x + VOXEL_CELL_SIZE};
        ServerObjectManager.onSetObjectTransformSignalReceived(user.socketUserContext, new SetObjectTransformSignal(HUB_ID,
            "a-lamp", lyingAt(further), true));
        expect(getRoom().objectById["a-lamp"].transform.pos).toEqual(further);
    });

    // The roof is otherwise nearer to it than the floor below.
    it.skipIf(!PET_RECORDS_KEEP_NATURES || PET_WALKER.climbLayers >= PET_WALKER.bodyLayers)("leaves scrap indoors when it "
        + "dies there, on a beam too narrow for it under the ceiling", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        const pet = getRoom().objectById["petAAAA1"], beam = COLLISION_LAYER_MAX - PET_WALKER.bodyLayers - 1;
        for (const voxel of getRoom().voxelGrid.voxels)
        {
            if (voxel.row == VoxelQueryUtil.getVoxelRowFromWorldZ(PET_FLOOR.z))
                voxel.blockLayerMask |= 1 << beam;
        }
        Object.assign(pet.transform.pos, PetBodyUtil.getStandingPos({...PET_FLOOR, y: (beam + 1) * COLLISION_LAYER_HEIGHT}));
        PhysicsManager.setObjectTransform(HUB_ID, "petAAAA1", pet.transform, true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        expect(getObjects(SCRAP_TYPE_INDEX)[0].transform.pos.y).toBeLessThan(MAX_ROOM_Y);
    });

    // Scrap of someone's pet, as if left there long ago.
    function putScrap(objectId: string, owner: ConnectedUser, petId: string, reviving: boolean = false): void
    {
        getRoom().objectGroup.addObject(new AddObjectSignal(HUB_ID, owner.user.id, owner.user.userName, SCRAP_TYPE_INDEX,
            objectId, new ObjectTransform({...OTHER_PET_FLOOR}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3}),
            {[ObjectMetadataKeyEnumMap.PetState]: new EncodableByteString(PetScrapUtil.encodeState(petId, reviving))}));
    }

    const MAX_SCRAPS = ObjectCategoryConfigMap.getMaxCountPerRoom(PetScrapObjectTypeConfig.category);
    it.skipIf(MAX_SCRAPS < 2 || !PET_RECORDS_KEEP_NATURES)("leaves scrap in a room full of it too, in place of the oldest "
        + "not coming back to life, whose pet then forgets its owner", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const owner = await join("an-owner", STRANGER_SPOT);
        const petIds = Array.from({length: MAX_SCRAPS}, (_, i) => String(i).padStart(PET_ID_LENGTH, "p"));
        petIds.forEach((petId, i) => putScrap(`scrap${i}`, owner, petId, i == 0));
        const keyOf = (petId: string) => ChatMemoryUtil.getPetKey(owner.user.id, petId);
        harness.setStoredChatMemory(owner.user.id, Object.fromEntries(petIds.map(petId => [keyOf(petId), "Likes frogs"])));

        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        const left = [petIds[0], ...petIds.slice(2)];
        expect(getObjects(SCRAP_TYPE_INDEX).map(scrap => PetScrapUtil.getPetId(scrap))).toEqual([...left, "petAAAA1"]);
        await vi.waitFor(() => expect(Object.keys(harness.getStoredChatMemory(owner.user.id)!)).toEqual(left.map(keyOf)));
    });

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("forgets its owner once its scrap is taken away, unless they have it back already",
        async () => {
        const user = await join("a-loser", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        const [alive, dead] = ["petAAAA1", "petAAAA2"].map(petId => ChatMemoryUtil.getPetKey(user.user.id, petId));
        harness.setStoredChatMemory(user.user.id, {[alive]: "Likes frogs", [dead]: "Likes frogs"});
        // The first's left over from before it came back.
        putScrap("scrap1", user, "petAAAA1");
        putScrap("scrap2", user, "petAAAA2");
        expect(remove(user, "scrap1")).toBe(true);
        expect(remove(user, "scrap2")).toBe(true);
        await vi.waitFor(() => expect(Object.keys(harness.getStoredChatMemory(user.user.id)!)).toEqual([alive]));
    });
});

describe.skipIf(!PET_RECORDS_KEEP_NATURES)("bringing a pet back from its scrap", () => {
    // By when one asked for has come back to life, in flushes.
    const REVIVAL_FLUSHES = 1 + Math.ceil(PET_REVIVAL_MS / SIGNAL_BATCH_SEND_INTERVAL);

    // A user's pet, bought and dead: the id of the scrap it left.
    function buyAndLose(user: ConnectedUser, who: PetIdentity = identity()): string
    {
        expect(add(user, petSignal(user.user, "petAAAA1", who))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        return getObjects(SCRAP_TYPE_INDEX)[0].objectId;
    }

    function resurrect(user: ConnectedUser, scrapId: string): boolean
    {
        return PetServerUtil.onResurrectPetSignalReceived(user.socketUserContext, new ResurrectPetSignal(HUB_ID, scrapId));
    }

    it("gives its owner who it was, as good as new, for the price of a new one", async () => {
        const who = identity("Rex", {bravery: TOP_LEVEL});
        // Its owner stands on the spot throughout, which moves it nowhere else.
        const user = await join("someone", {...PET_FLOOR, y: STANDING_Y}, {}, 3 * PET_PRICE_DOLLARS);
        const scrapId = buyAndLose(user, who);
        const scrapPos = {...getRoom().objectById[scrapId].transform.pos};
        expect(resurrect(user, scrapId)).toBe(true);
        // Asked for again meanwhile, it isn't paid for twice.
        expect(resurrect(user, scrapId)).toBe(false);
        expect(dollarsOf(user)).toBe(PET_PRICE_DOLLARS);
        expect(recordsOf(user)).toEqual([{petId: "petAAAA1", identity: who, needs: PetNeedsUtil.getFresh()}]);
        await DBUserWriteQueueUtil.settle(user.user.id);
        expect(vi.mocked(DBPetUtil.savePets)).toHaveBeenLastCalledWith(user.user.id,
            harness.getPlayerMetadata(user.user.id)![PETS_KEY], -PET_PRICE_DOLLARS);

        for (let i = 0; i < REVIVAL_FLUSHES; ++i)
            flush();
        expect(getObjects(SCRAP_TYPE_INDEX)).toEqual([]);
        const pet = getRoom().objectById["petAAAA1"];
        expect(PetIdentityUtil.getObjectIdentity(pet)).toEqual(who);
        expect(pet.sourceUserID).toBe(user.user.id);
        expect(pet.transform.pos).toEqual(PetBodyUtil.getStandingPos(scrapPos));
    });

    it("is refused for nothing to anyone else, without the dollars, and past as many pets as anyone may have", async () => {
        const user = await join("someone", OWNER_SPOT, {}, 2 * PET_PRICE_DOLLARS - 1);
        const stranger = await join("a-stranger", STRANGER_SPOT, {}, PET_PRICE_DOLLARS);
        const scrapId = buyAndLose(user);
        expect(resurrect(stranger, scrapId)).toBe(false);
        expect(dollarsOf(stranger)).toBe(PET_PRICE_DOLLARS);
        expect(resurrect(user, scrapId)).toBe(false);
        expect(dollarsOf(user)).toBe(PET_PRICE_DOLLARS - 1);

        user.socketUserContext.inventory[DOLLAR] = PET_PRICE_DOLLARS;
        harness.getPlayerObject(user.user.id)!.metadata[PETS_KEY] = new EncodableByteString(PetRecordUtil.encode(
            Array.from({length: MAX_PETS_PER_USER}, (_, i) => ({petId: String(i).padStart(PET_ID_LENGTH, "p"),
                identity: identity(), needs: PetNeedsUtil.getFresh()}))));
        expect(resurrect(user, scrapId)).toBe(false);
        expect(dollarsOf(user)).toBe(PET_PRICE_DOLLARS);
        expect(getObjects(SCRAP_TYPE_INDEX).map(PetScrapUtil.isReviving)).toEqual([false]);
    });

    it("leaves it its owner's who goes before it stands", async () => {
        const user = await join("someone", OWNER_SPOT, {}, 2 * PET_PRICE_DOLLARS);
        await join("a-stranger", STRANGER_SPOT);
        expect(resurrect(user, buyAndLose(user))).toBe(true);
        await harness.disconnectUser(user);
        for (let i = 0; i < REVIVAL_FLUSHES; ++i)
            flush();
        expect(getObjects(SCRAP_TYPE_INDEX)).toEqual([]);
        expect(storedRecordsOf(user.user.id).map(record => record.petId)).toEqual(["petAAAA1"]);
    });
});

describe("what is put into a pet", () => {
    function inject(user: ConnectedUser, petId: string, injection: number): boolean
    {
        return PetServerUtil.onInjectPetSignalReceived(user.socketUserContext, new InjectPetSignal(HUB_ID, petId, injection));
    }

    it(`is a battery for $${PET_BATTERY_PRICE_DOLLARS} or a wrench for $${PET_WRENCH_PRICE_DOLLARS}, from anyone in the room, which the room is told of`, async () => {
        const owner = await join("an-owner", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const stranger = await join("a-stranger", STRANGER_SPOT, {}, PET_BATTERY_PRICE_DOLLARS + PET_WRENCH_PRICE_DOLLARS + 1);
        expect(add(owner, petSignal(owner.user, "petAAAA1"))).toBe(true);
        show("petAAAA1", {batteryLevel: 0, powerless: true, rust: PET_RUST_LEVELS - 1});
        forget(owner);
        forget(stranger);

        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Battery)).toBe(true);
        expect(dollarsOf(stranger)).toBe(PET_WRENCH_PRICE_DOLLARS + 1);
        expect(shownOf("petAAAA1").batteryLevel).toBe(PET_BATTERY_LEVELS);
        expect(shownOf("petAAAA1").powerless).toBe(false);
        // Full, it takes no second one, and nothing is paid for it.
        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Battery)).toBe(false);
        expect(dollarsOf(stranger)).toBe(PET_WRENCH_PRICE_DOLLARS + 1);

        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Wrench)).toBe(true);
        expect(dollarsOf(stranger)).toBe(1);
        expect(shownOf("petAAAA1").rust).toBeLessThan(PET_RUST_LEVELS - 1);
        // Out of dollars for another, though it would still help.
        expect(PetInjectionUtil.canInject(getRoom().objectById["petAAAA1"], PetInjectionEnumMap.Wrench)).toBe(true);
        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Wrench)).toBe(false);

        // Everyone hears of each, whoever plays the pet and whoever paid included.
        for (const listener of [owner, stranger])
        {
            expect(getPendingSignals(listener, "injectPetSignal").map((signal: InjectPetSignal) => signal.injection))
                .toEqual([PetInjectionEnumMap.Battery, PetInjectionEnumMap.Wrench]);
        }
    });

    it("is refused for no pet, for one in another state than it would help, and for anything but the two", async () => {
        const user = await join("someone", OWNER_SPOT, {}, 10 * PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        const before = dollarsOf(user);
        expect(inject(user, "no-such-pet", PetInjectionEnumMap.Battery)).toBe(false);
        expect(inject(user, harness.getPlayerObject(user.user.id)!.objectId, PetInjectionEnumMap.Battery)).toBe(false);
        expect(inject(user, "petAAAA1", PetInjectionEnumMap.Battery)).toBe(false);
        expect(inject(user, "petAAAA1", PetInjectionEnumMap.Wrench)).toBe(false);
        show("petAAAA1", {batteryLevel: 0});
        expect(inject(user, "petAAAA1", 7)).toBe(false);
        expect(dollarsOf(user)).toBe(before);
    });

    it("is refused, unpaid, while the pet's owner is offline", async () => {
        const owner = await join("an-owner", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        const stranger = await join("a-stranger", STRANGER_SPOT, {}, PET_BATTERY_PRICE_DOLLARS);
        expect(add(owner, petSignal(owner.user, "petAAAA1"))).toBe(true);
        show("petAAAA1", {batteryLevel: 0});

        setActivity(owner, SpeakerActivityEnumMap.Away);
        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Battery)).toBe(false);
        expect(dollarsOf(stranger)).toBe(PET_BATTERY_PRICE_DOLLARS);
        setActivity(owner, SpeakerActivityEnumMap.None);
        expect(inject(stranger, "petAAAA1", PetInjectionEnumMap.Battery)).toBe(true);
    });
});

describe("an admin's pets, which stay with the room", () => {
    it("are generated with a health of their own, by an admin alone, for the same price, and sold by it for what that health is worth", async () => {
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, 3 * PET_PRICE_DOLLARS);
        const member = await join("a-member", STRANGER_SPOT, {}, 3 * PET_PRICE_DOLLARS);
        const roomPet = (owner: User, petId: string, level: number, floor: Vec3 = PET_FLOOR, energyLevel: number = 1) =>
            petSignal(owner, petId, identity("Rex", {}, level, energyLevel), floor, SERVER_PET_TYPE_INDEX);

        expect(add(member, roomPet(member.user, "petAAAA1", 1))).toBe(false);
        // An admin's are the room's, each with a health and a charge to keep, and never the kind that follows its user.
        expect(add(admin, petSignal(admin.user, "petAAAA1"))).toBe(false);
        expect(add(admin, roomPet(admin.user, "petAAAA1", 0))).toBe(false);
        expect(add(admin, roomPet(admin.user, "petAAAA1", 1, PET_FLOOR, 0))).toBe(false);
        expect(add(admin, roomPet(admin.user, "petAAAA1", 1))).toBe(true);
        expect(add(admin, roomPet(admin.user, "petAAAA2", PET_FIXED_HEALTHS.length, OTHER_PET_FLOOR,
            PET_FIXED_ENERGIES.length))).toBe(true);
        expect(dollarsOf(admin)).toBe(PET_PRICE_DOLLARS);
        expect(recordsOf(admin)).toEqual([]);
        expect(ServerPetObjectTypeConfig.persistent).toBe(true);
        expect(PetObjectTypeConfig.persistent).toBe(false);

        // The server plays them: each shows itself in the health and the charge it is kept at, and takes nothing.
        for (let i = 0; i < 10; ++i)
            flush();
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")?.health).toBe(PET_FIXED_HEALTHS[0]);
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA2")?.health).toBe(1);
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")?.energy).toBe(PET_FIXED_ENERGIES[0]);
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA2")?.energy).toBe(1);
        expect(shownOf("petAAAA1").rust).toBe(PetShownStateUtil.getRust(PET_FIXED_HEALTHS[0]));
        expect(shownOf("petAAAA1").batteryLevel).toBe(1);
        expect(shownOf("petAAAA2").rust).toBe(0);
        for (const injection of [PetInjectionEnumMap.Battery, PetInjectionEnumMap.Wrench])
            expect(PetInjectionUtil.canInject(getRoom().objectById["petAAAA1"], injection)).toBe(false);

        expect(remove(member, "petAAAA1")).toBe(false);
        expect(remove(admin, "petAAAA1")).toBe(true);
        expect(dollarsOf(admin)).toBe(PET_PRICE_DOLLARS + PetSaleUtil.getPrice(PET_FIXED_HEALTHS[0]));
    });

    it("are pushed at once by a person who walks into them, which the room is told as soon", async () => {
        const member = await join("a-member", STRANGER_SPOT);
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN,
            petSignal(ADMIN, "petAAAA1", identity("Rex", {}, 3), PET_FLOOR, SERVER_PET_TYPE_INDEX));
        const pet = getRoom().objectById["petAAAA1"];
        flush();
        const rested = {...pet.transform.pos};
        // The person just east of it, their bodies overlapping a little.
        moveTo(member, {x: rested.x + 0.5 * PET_HITBOX_WIDTH + PLAYER_RADIUS_XZ - 0.15, y: STANDING_Y, z: rested.z});
        forget(member);

        flush();

        // Farther than a frame's step of the push would take a body at rest.
        const pushSpeed = PlayerObjectTypeConfig.components.spawnedByAny.collider.outgoingSoftCollisionForceLimit!.x;
        const pushedTo = rested.x - 0.25 * pushSpeed * FLUSH_SECONDS;
        expect(pet.transform.pos.x).toBeLessThan(pushedTo);
        const told = getPendingSignals(member, "setObjectPathSignal").filter((signal: SetObjectPathSignal) =>
            signal.objectId == "petAAAA1").flatMap((signal: SetObjectPathSignal) => signal.waypoints);
        expect(told.some(waypoint => waypoint.carried && waypoint.pos.x < pushedTo)).toBe(true);
    });

    it.skipIf(KEEPS_TO_PEOPLE < 0)("come to watch whoever gives a block another texture", async () => {
        seedRandom(1);
        const painter = await join("a-painter", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        setActivity(painter, SpeakerActivityEnumMap.Editing);
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, petSignal(ADMIN, "petAAAA1",
            identity("Rex", {dependence: KEEPS_TO_PEOPLE}, 1), PET_FLOOR, SERVER_PET_TYPE_INDEX));
        const isWatching = () => shownOf("petAAAA1").action == A.Watch
            && shownOf("petAAAA1").targetId == harness.getPlayerObject(painter.user.id)!.objectId;
        for (let i = 0; i < 40; ++i)
            flush();
        expect(isWatching()).toBe(false);

        const bufferState = EncodingUtil.startEncoding();
        new SetVoxelQuadTextureSignal(HUB_ID, VoxelQueryUtil.getVoxelQuadIndex(VoxelQueryUtil.getVoxelRowFromWorldZ(PET_FLOOR.z),
            VoxelQueryUtil.getVoxelColFromWorldX(PET_FLOOR.x + 4), "y", "+", 0), 3).encode(bufferState);
        await UserSignalDispatchUtil.dispatch(painter.socketUserContext, "setVoxelQuadTextureSignal",
            EncodingUtil.endEncoding(bufferState));
        // It may be at something of its own as it is told, and turns to this once done with that.
        for (let elapsed = 0; elapsed < PET_EDIT_SITE_LAPSE_MS && !isWatching(); elapsed += SIGNAL_BATCH_SEND_INTERVAL)
            flush();
        expect(isWatching()).toBe(true);
    });

    it("stay where they are when whoever generated them leaves", async () => {
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, PET_PRICE_DOLLARS);
        await join("a-member", STRANGER_SPOT);
        expect(add(admin, petSignal(admin.user, "petAAAA1", identity("Rex", {}, 2), PET_FLOOR, SERVER_PET_TYPE_INDEX))).toBe(true);
        await harness.disconnectUser(admin);
        expect(getRoom().objectById["petAAAA1"]).toBeDefined();
        for (let i = 0; i < 10; ++i)
            flush();
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")?.health).toBe(PET_FIXED_HEALTHS[1]);
    });

    it("are nobody's, whichever admin generated them: played, and seen by other pets, as no one's; while a pet that "
        + "follows its owner is theirs", async () => {
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, PET_PRICE_DOLLARS);
        const member = await join("a-member", STRANGER_SPOT, {}, PET_PRICE_DOLLARS);
        const created = vi.spyOn(PetBehaviorUtil, "create");
        expect(add(admin, petSignal(admin.user, "petAAAA1", identity("Rex", {}, 2), PET_FLOOR, SERVER_PET_TYPE_INDEX)))
            .toBe(true);
        expect(add(member, petSignal(member.user, "petAAAA2", identity("Bo"), OTHER_PET_FLOOR))).toBe(true);
        for (let i = 0; i < 5; ++i)
            flush();

        expect(created.mock.calls.filter(([objectId]) => objectId == "petAAAA1").map(([, ownerUserID]) => ownerUserID))
            .toEqual([""]);
        const seen = surroundings().pets;
        expect(seen.find(pet => pet.objectId == "petAAAA1")?.ownerUserID).toBe("");
        expect(seen.find(pet => pet.objectId == "petAAAA2")?.ownerUserID).toBe(member.user.id);
        expect(PetOwnerUtil.getOwnerUserID(getRoom().objectById["petAAAA1"])).toBe("");
        expect(PetOwnerUtil.getOwnerUserID(getRoom().objectById["petAAAA2"])).toBe(member.user.id);
    });

    it("are changed by any admin, and by nobody else, and played as who they then are; a pet that follows its owner never is",
        async () => {
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, PET_PRICE_DOLLARS);
        const otherAdmin = await join("another-admin", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        const member = await join("a-member", {x: 20.5, y: STANDING_Y, z: 12.5}, {}, PET_PRICE_DOLLARS);
        const was = identity("Rex", {}, 2, 1);
        expect(add(admin, petSignal(admin.user, "petAAAA1", was, PET_FLOOR, SERVER_PET_TYPE_INDEX))).toBe(true);
        expect(add(member, petSignal(member.user, "petAAAA2", identity("Bo"), OTHER_PET_FLOOR))).toBe(true);
        const change = (user: ConnectedUser, petId: string, who: PetIdentity) =>
            ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, new SetObjectMetadataSignal(HUB_ID,
                petId, ObjectMetadataKeyEnumMap.PetIdentity, PetIdentityUtil.encode(who)));
        const is: PetIdentity = {name: "Max", colorIndex: ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME) - 1,
            fixedHealthLevel: PET_FIXED_HEALTHS.length, fixedEnergyLevel: PET_FIXED_ENERGIES.length,
            traits: {dependence: 0, sociability: 0, aggressiveness: 0, bravery: 0, curiosity: 0, zodiac: NUM_ZODIAC_SIGNS - 1}};

        // Not by anyone but an admin; nor into one nameless or left to run down.
        expect(change(member, "petAAAA1", is)).toBe(false);
        for (const refused of [{...is, name: ""}, {...is, fixedHealthLevel: 0}, {...is, fixedEnergyLevel: 0}])
            expect(change(otherAdmin, "petAAAA1", refused)).toBe(false);
        expect(PetIdentityUtil.getObjectIdentity(getRoom().objectById["petAAAA1"])).toEqual(was);
        for (const user of [member, otherAdmin])
            expect(change(user, "petAAAA2", identity("Bob"))).toBe(false);

        expect(change(otherAdmin, "petAAAA1", is)).toBe(true);
        expect(PetIdentityUtil.getObjectIdentity(getRoom().objectById["petAAAA1"])).toEqual(is);
        for (let i = 0; i < 5; ++i)
            flush();
        const [health, energy] = [PetIdentityUtil.getFixedHealth(is)!, PetIdentityUtil.getFixedEnergy(is)!];
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")).toEqual(expect.objectContaining({health, energy}));
        expect(shownOf("petAAAA1")).toEqual(expect.objectContaining({rust: PetShownStateUtil.getRust(health),
            batteryLevel: PetShownStateUtil.getBatteryLevel(energy)}));
    });
});

describe("a room's places for the pets that follow their owners, shared among the owners in it", () => {
    const PLACES = ObjectCategoryConfigMap.getMaxCountPerRoom(PetObjectTypeConfig.category);
    // The fewest owners each of whom has room for less than anyone may own.
    const CROWD = Math.floor(PLACES / MAX_PETS_PER_USER) + 1;
    // Whether the room lets in a crowd beside so many others, one owner having room for all they may own until it is in,
    // and each in it for one.
    const crowdFits = (others: number) => CROWD >= 2 && CROWD <= Math.min(PEOPLE - others, PLACES);
    // The k-th owner's two letters, which keep their pets' ids as long as any pet's.
    const tagOf = (k: number) => String.fromCharCode(65 + Math.floor(k / 26), 65 + k % 26);
    // An owner's pets, by their number: ids of their own, and a name each.
    const petIdOf = (k: number, i: number) => `pet${tagOf(k)}${String(i).padStart(3, "0")}`;
    const whoOf = (k: number, i: number) => identity(`${tagOf(k)}${i}`);
    // Someone come in owning so many pets, none of them in the room yet, each owner at a spot of their own.
    const joinOwner = (k: number, count: number, dollars: number = 0) => join(`owner-${tagOf(k)}`,
        {x: 4.5 + 2 * (k % 12), y: STANDING_Y, z: 6.5 + 2 * (Math.floor(k / 12) % 6)}, {playerMetadata: {[PETS_KEY]:
            PetRecordUtil.encode(Array.from({length: count}, (_, i) => ({petId: petIdOf(k, i), identity: whoOf(k, i),
                needs: PetNeedsUtil.getFresh()})))}}, dollars);
    // One of their pets coming in after them, as their browser brings it in.
    const comeIn = (owner: ConnectedUser, k: number, i: number) => add(owner, petSignal(owner.user, petIdOf(k, i),
        whoOf(k, i), {x: 4.5 + 1.5 * (i % 16), y: 0, z: 22.5}));
    const inRoom = (k: number) => Object.keys(getRoom().objectById).filter(id => id.startsWith(`pet${tagOf(k)}`));

    it.skipIf(!crowdFits(2))("is an equal share each, all anyone may own while few enough owners are in, and no more than "
        + "the places hold", async () => {
        // Someone with no pets counts for nothing, nor does an admin, whose pets stay with the room.
        await join("nobody", STRANGER_SPOT);
        await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin});
        expect(PetShareUtil.getShare(getRoom())).toBe(MAX_PETS_PER_USER);
        for (let owners = 1; owners <= Math.min(2 * CROWD + 2, PEOPLE - 2, PLACES); ++owners)
        {
            await joinOwner(owners - 1, 1);
            const share = PetShareUtil.getShare(getRoom());
            if (owners < CROWD)
                expect(share).toBe(MAX_PETS_PER_USER);
            else
            {
                expect(share * owners).toBeLessThanOrEqual(PLACES);
                expect((share + 1) * owners).toBeGreaterThan(PLACES);
            }
        }
    });

    it.skipIf(!crowdFits(0))("keeps out a pet coming in past its owner's share, which comes in once the share grows",
        async () => {
        const owner = await joinOwner(0, MAX_PETS_PER_USER);
        const others: ConnectedUser[] = [];
        for (let k = 1; k < CROWD; ++k)
            others.push(await joinOwner(k, 1));
        const share = PetShareUtil.getShare(getRoom());
        expect(share).toBeLessThan(MAX_PETS_PER_USER);
        for (let i = 0; i < MAX_PETS_PER_USER; ++i)
            expect(comeIn(owner, 0, i)).toBe(i < share);
        // Coming in costs nothing, and those kept out are theirs still.
        expect(dollarsOf(owner)).toBe(0);
        expect(recordsOf(owner)).toHaveLength(MAX_PETS_PER_USER);

        await harness.disconnectUser(others[0]);
        expect(PetShareUtil.getShare(getRoom())).toBeGreaterThan(share);
        expect(comeIn(owner, 0, share)).toBe(true);
    });

    it.skipIf(!crowdFits(1))("sends out an owner's pets past their share as another owner comes in, those in longest "
        + "first, theirs still", async () => {
        const owner = await joinOwner(0, MAX_PETS_PER_USER);
        for (let k = 1; k < CROWD - 1; ++k)
            await joinOwner(k, 1);
        // One at a time, a flush apart, all of them while the share holds them all.
        for (let i = 0; i < MAX_PETS_PER_USER; ++i)
        {
            expect(comeIn(owner, 0, i)).toBe(true);
            flush();
        }
        expect(inRoom(0)).toHaveLength(MAX_PETS_PER_USER);
        const watcher = await join("a-watcher", STRANGER_SPOT);
        forget(watcher);

        await joinOwner(CROWD - 1, 1);
        const share = PetShareUtil.getShare(getRoom());
        expect(share).toBeLessThan(MAX_PETS_PER_USER);
        flush();
        const sentOut = Array.from({length: MAX_PETS_PER_USER - share}, (_, i) => petIdOf(0, i));
        expect(inRoom(0).sort()).toEqual(Array.from({length: share},
            (_, i) => petIdOf(0, MAX_PETS_PER_USER - share + i)).sort());
        expect(getPendingSignals(watcher, "removeObjectSignal").map((signal: RemoveObjectSignal) => signal.objectId)
            .sort()).toEqual(sentOut.sort());
        // Gone out to wait, not sold.
        expect(recordsOf(owner)).toHaveLength(MAX_PETS_PER_USER);
        expect(dollarsOf(owner)).toBe(0);
        flush();
        expect(inRoom(0)).toHaveLength(share);
    });

    it.skipIf(!crowdFits(0))("lets in a pet generated past its owner's share, and sends out the one of theirs in longest "
        + "instead", async () => {
        for (let k = 1; k < CROWD; ++k)
            await joinOwner(k, 1);
        const share = Math.floor(PLACES / CROWD);
        const owner = await joinOwner(0, share, PET_PRICE_DOLLARS);
        expect(PetShareUtil.getShare(getRoom())).toBe(share);
        for (let i = 0; i < share; ++i)
        {
            expect(comeIn(owner, 0, i)).toBe(true);
            flush();
        }

        expect(add(owner, petSignal(owner.user, "petNEW01", identity("New")))).toBe(true);
        expect(dollarsOf(owner)).toBe(0);
        flush();
        expect(getRoom().objectById["petNEW01"]).toBeDefined();
        expect(getRoom().objectById[petIdOf(0, 0)]).toBeUndefined();
        expect(PetShareUtil.countIn(getRoom(), owner.user.id)).toBe(share);
        expect(recordsOf(owner)).toHaveLength(share + 1);
    });
});

describe("pets for nothing", () => {
    // The pets of a type a user generated in the room.
    const petsOf = (userID: string, objectTypeIndex: number) => getObjects(objectTypeIndex)
        .filter(pet => pet.sourceUserID == userID);
    // As many pets as a record holds, and fewer of the room's own than a room keeps.
    const HELD = Math.floor(MAX_PETS_PER_USER);
    const SERVER_PET_PLACES = ObjectCategoryConfigMap.getMaxCountPerRoom(ServerPetObjectTypeConfig.category);
    const ROOM_PETS = Math.min(5, SERVER_PET_PLACES);
    const FEET_AT_OWNER_SPOT: Vec3 = {x: OWNER_SPOT.x, y: 0, z: OWNER_SPOT.z};

    // Each standing clear on the floor a little way off someone's feet, facing them, and none too near another pet.
    function expectPutDownAround(pets: AddObjectSignal[], feet: Vec3): void
    {
        const everyPet = [...getObjects(PET_TYPE_INDEX), ...getObjects(SERVER_PET_TYPE_INDEX)];
        for (const pet of pets)
        {
            const at = PetBodyUtil.getFeet(pet.transform.pos);
            const across = Math.hypot(at.x - feet.x, at.z - feet.z);
            expect(Math.abs(at.y - feet.y)).toBeLessThan(1e-6);
            expect(across).toBeGreaterThanOrEqual(PET_CHEAT_NEAREST);
            expect(across).toBeLessThanOrEqual(PET_CHEAT_FARTHEST);
            expect(PetBodyUtil.isClear(getRoom(), pet.transform.pos)).toBe(true);
            expect(Math.abs(NpcFacingUtil.getTurn(PetBodyUtil.getFacing(pet.transform.dir),
                NpcFacingUtil.getDegrees({x: feet.x - at.x, y: 0, z: feet.z - at.z})))).toBeLessThan(1);
            for (const other of everyPet.filter(other => other != pet))
            {
                const otherAt = PetBodyUtil.getFeet(other.transform.pos);
                expect(Math.hypot(otherAt.x - at.x, otherAt.z - at.z)).toBeGreaterThanOrEqual(PET_CHEAT_APART - 1e-9);
            }
        }
    }

    it.skipIf(HELD < 2 || !PET_RECORDS_KEEP_NATURES)("lists pets in the record of whoever is short of so many, for nothing and with none put in the "
        + "room: as many as they are short of or as their record holds, an admin's too", async () => {
        const user = await join("someone", OWNER_SPOT);
        const admin = await join("an-admin", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        expect(PetCheatUtil.giveOwn(user.socketUserContext, 1)).toBe(1);
        expect(recordsOf(user)).toHaveLength(1);
        // Theirs for nothing, and whoever plays their pets' to bring in: none is in the room.
        expect(dollarsOf(user)).toBe(0);
        expect(getObjects(PET_TYPE_INDEX)).toHaveLength(0);
        expect(recordsOf(admin)).toEqual([]);
        // With that many, no more; and never more than their record holds.
        expect(PetCheatUtil.giveOwn(user.socketUserContext, 1)).toBe(0);
        expect(PetCheatUtil.giveOwn(user.socketUserContext, HELD + 3)).toBe(HELD - 1);
        const records = recordsOf(user);
        expect(records).toHaveLength(HELD);
        // Each by an id and a name of its own, and none the room keeps as it is.
        expect(records.every(record => PetRecordUtil.isPetId(record.petId))).toBe(true);
        expect(new Set(records.map(record => record.petId)).size).toBe(HELD);
        expect(new Set(records.map(record => record.identity.name)).size).toBe(HELD);
        expect(records.every(record => !PetIdentityUtil.isKeptByRoom(record.identity))).toBe(true);
        await DBUserWriteQueueUtil.drain();
        expect(storedRecordsOf("someone").map(record => record.petId)).toEqual(records.map(record => record.petId));

        expect(PetCheatUtil.giveOwn(admin.socketUserContext, 1)).toBe(1);
        expect(recordsOf(admin)).toHaveLength(1);
    });

    it("puts down the room's own around a place, nobody's and each kept at a health and a charge: as many as the room "
        + "keeps fewer than so many", async () => {
        const user = await join("someone", OWNER_SPOT);
        forget(user);
        expect(PetCheatUtil.giveRoom(getRoom(), ROOM_PETS, OWNER_SPOT)).toBe(ROOM_PETS);
        const pets = getObjects(SERVER_PET_TYPE_INDEX);
        expect(pets).toHaveLength(ROOM_PETS);
        expectPutDownAround(pets, FEET_AT_OWNER_SPOT);
        expect(pets.map(pet => pet.sourceUserID)).toEqual(pets.map(() => ""));
        expect(pets.every(pet => PetIdentityUtil.isKeptByRoom(PetIdentityUtil.getObjectIdentity(pet)))).toBe(true);
        expect(new Set(pets.map(pet => PetIdentityUtil.getObjectIdentity(pet).name)).size).toBe(ROOM_PETS);
        expect(getObjects(PET_TYPE_INDEX)).toHaveLength(0);
        expect(recordsOf(user)).toEqual([]);
        // The room is told of them.
        expect(getPendingSignals(user, "addObjectSignal").map((signal: AddObjectSignal) => signal.objectId).sort())
            .toEqual(pets.map(pet => pet.objectId).sort());

        // With that many, none more; one short, that one.
        expect(PetCheatUtil.giveRoom(getRoom(), ROOM_PETS, OWNER_SPOT)).toBe(0);
        ServerObjectManager.removeObjectAsServer(getRoom(), ADMIN, new RemoveObjectSignal(HUB_ID, pets[0].objectId));
        expect(PetCheatUtil.giveRoom(getRoom(), ROOM_PETS, OWNER_SPOT)).toBe(1);
        expect(getObjects(SERVER_PET_TYPE_INDEX)).toHaveLength(ROOM_PETS);
        expectPutDownAround(getObjects(SERVER_PET_TYPE_INDEX), FEET_AT_OWNER_SPOT);
    });

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("takes away all of whoever asks's pets, for nothing: their own from their record and from the room, an admin's "
        + "the room's they generated too; nobody else's, nor the room's that are nobody's", async () => {
        const user = await join("someone", OWNER_SPOT);
        const admin = await join("an-admin", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        PetCheatUtil.giveOwn(user.socketUserContext, HELD);
        PetCheatUtil.giveOwn(admin.socketUserContext, 1);
        // One of the user's is in the room, as their browser brings it in, and any other only listed.
        const [first] = recordsOf(user);
        expect(add(user, petSignal(user.user, first.petId, first.identity))).toBe(true);
        // The room's: nobody's, and two the admin generated, out of the way of those.
        const nobodys = PetCheatUtil.giveRoom(getRoom(), Math.min(2, SERVER_PET_PLACES), OWNER_SPOT);
        const farSpots = [24.5, 26.5].map(x => ({x, y: 0, z: 26.5}));
        farSpots.forEach((spot, i) => expect(ServerObjectManager.addObjectAsServer(getRoom(), admin.user,
            petSignal(admin.user, `petAAAA${i}`, identity(["Rex", "Max"][i], {}, 3), spot, SERVER_PET_TYPE_INDEX))).toBe(true));

        expect(PetCheatUtil.despawn(user.socketUserContext)).toBe(HELD);
        expect(petsOf("someone", PET_TYPE_INDEX)).toHaveLength(0);
        expect(recordsOf(user)).toEqual([]);
        expect(dollarsOf(user)).toBe(0);
        expect(recordsOf(admin)).toHaveLength(1);
        expect(getObjects(SERVER_PET_TYPE_INDEX)).toHaveLength(nobodys + farSpots.length);

        expect(PetCheatUtil.despawn(admin.socketUserContext)).toBe(1 + farSpots.length);
        expect(recordsOf(admin)).toEqual([]);
        expect(petsOf("an-admin", SERVER_PET_TYPE_INDEX)).toHaveLength(0);
        expect(getObjects(SERVER_PET_TYPE_INDEX)).toHaveLength(nobodys);
        expect(PetCheatUtil.despawn(admin.socketUserContext)).toBe(0);
    });
});

describe("a cannon near a pet", () => {
    it("turns after nobody with only a pet there, and after whoever comes", async () => {
        // A ghost keeps the room played, and is nobody to a cannon.
        await join("a-ghost", {x: 30.5, y: STANDING_Y, z: 30.5}, {userType: UserTypeEnumMap.Admin,
            playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
        const fresh = CannonStateUtil.decode("");
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName,
            CANNON_TYPE_INDEX, "a-cannon", new ObjectTransform({x: 10.5, y: 0, z: 16.5}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3}),
            {[ObjectMetadataKeyEnumMap.CannonState]: new EncodableByteString(
                CannonStateUtil.encode({...fresh, phase: CannonPhaseEnumMap.Waiting, timeLeft: 0}))}));
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN,
            petSignal(ADMIN, "petAAAA1", identity("Rex", {}, 3), {x: 15.5, y: 0, z: 16.5}, SERVER_PET_TYPE_INDEX));
        const cannon = getRoom().objectById["a-cannon"];
        for (let i = 0; i < 100; ++i)
            flush();
        expect(CannonAimUtil.getAngleBetween(CannonStateUtil.getObjectState(cannon).aim, fresh.aim)).toBeLessThan(AIM_STEP);
        expect(CannonStateUtil.getObjectState(cannon).ballsLeft).toBe(fresh.ballsLeft);

        await join("someone", {x: 10.5, y: STANDING_Y, z: 23.5});
        for (let i = 0; i < 10; ++i)
            flush();
        expect(CannonAimUtil.getAngleBetween(CannonStateUtil.getObjectState(cannon).aim, fresh.aim)).toBeGreaterThan(AIM_STEP);
    });
});

describe("a user's record, whatever happens to their connection", () => {
    const stored = PetRecordUtil.encode([
        {petId: "petAAAA1", identity: identity("Rex"), needs: {...PetNeedsUtil.getFresh(), health: 0.75}},
        {petId: "petAAAA2", identity: identity("Max"), needs: PetNeedsUtil.getFresh()},
    ]);

    it("comes back with them, whichever of their old connection's end and their new one's start comes first", async () => {
        for (const reconnect of [harness.reconnectCaseA, harness.reconnectCaseB])
        {
            const user = await join("someone", OWNER_SPOT, {playerMetadata: {[PETS_KEY]: stored}});
            expect(recordsOf(user).map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
            const back = await reconnect(user);
            await harness.joinRoom(back, HUB_ID);
            expect(recordsOf(back).map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
            expect(storedRecordsOf("someone").map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
            await harness.disconnectUser(back);
            harness.reset();
            harness.seedHub(HUB_ID);
        }
    });

    it("is not written over by a player that arrived without it, their row having failed to be read, who can generate no pet", async () => {
        const user = harness.connectUser({id: "someone", userName: "someone", playerMetadata: {[PETS_KEY]: stored}});
        vi.mocked(DBUserUtil.lookUpUserById).mockResolvedValue({success: false, data: []} as any);
        await harness.joinRoom(user, HUB_ID);
        vi.mocked(DBUserUtil.lookUpUserById).mockRestore();
        moveTo(user, OWNER_SPOT);

        // They are in, with no pets to show, and nothing they hold is taken for all they have.
        expect(harness.getPlayerObject("someone")).toBeDefined();
        expect(recordsOf(user)).toEqual([]);
        expect(ServerUserManager.hasReadPlayerMetadata("someone")).toBe(false);
        expect(harness.getPlayerMetadata("someone")).toBeUndefined();
        user.socketUserContext.inventory[DOLLAR] = PET_PRICE_DOLLARS;
        expect(add(user, petSignal(user.user, "petAAAA9"))).toBe(false);
        expect(dollarsOf(user)).toBe(PET_PRICE_DOLLARS);

        const savesBefore = harness.savedPlayerMetadataRecords.length;
        await harness.disconnectUser(user);
        expect(harness.savedPlayerMetadataRecords.length).toBe(savesBefore);
        expect(harness.hasRecentDisconnectMetadata("someone")).toBe(false);
        expect(vi.mocked(DBPetUtil.savePets)).not.toHaveBeenCalled();
        expect(storedRecordsOf("someone").map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);

        // The next time the row is read, they have them again.
        const back = harness.reconnectUser(user);
        await harness.joinRoom(back, HUB_ID);
        expect(recordsOf(back).map(record => record.petId)).toEqual(["petAAAA1", "petAAAA2"]);
    });

    it("reaches their row in the order things happened, however long each write takes", async () => {
        const user = await join("someone", OWNER_SPOT, {}, 3 * PET_PRICE_DOLLARS);
        harness.setLatency(true, 0, 8);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(add(user, petSignal(user.user, "petAAAA2", identity("Max"), OTHER_PET_FLOOR))).toBe(true);
        expect(remove(user, "petAAAA1")).toBe(true);
        expect(report(user, {petAAAA2: {...PetNeedsUtil.getFresh(), health: 0.5}})).toBe(true);
        await harness.disconnectUser(user);
        await DBUserWriteQueueUtil.drain();
        harness.setLatency(false);

        const kept = storedRecordsOf("someone");
        expect(kept.map(record => record.petId)).toEqual(["petAAAA2"]);
        expect(Math.abs(kept[0].needs.health - 0.5)).toBeLessThan(FINE_STEP);
        expect(vi.mocked(DBPetUtil.savePets).mock.calls.map(call => call[2]))
            .toEqual([-PET_PRICE_DOLLARS, -PET_PRICE_DOLLARS, PET_SALE_PRICE_DOLLARS]);
    });

    it("is kept by a shutdown, for everyone still in a room", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), energy: 0.3}})).toBe(true);
        await harness.gracefulShutdown();
        const kept = storedRecordsOf("someone");
        expect(kept.map(record => record.petId)).toEqual(["petAAAA1"]);
        expect(Math.abs(kept[0].needs.energy - 0.3)).toBeLessThan(FINE_STEP);
    });
});

describe("a fan blowing up under a pet", () => {
    it("throws it up, surprised, and it steps out of the wind of its own accord", async () => {
        const at: Vec3 = {x: 14.5, y: 0, z: 16.5};
        // A ghost keeps the room played, and is nobody to a pet.
        await join("a-ghost", {x: 30.5, y: STANDING_Y, z: 30.5}, {userType: UserTypeEnumMap.Admin,
            playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
        expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName,
            ObjectTypeConfigMap.getIndexByType(FanObjectTypeConfig.objectType), "a-fan",
            new ObjectTransform({...at}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3}), {}))).toBe(true);
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN,
            petSignal(ADMIN, "petAAAA1", identity("Rex", {}, 3), at, SERVER_PET_TYPE_INDEX));
        const pet = getRoom().objectById["petAAAA1"];
        const floorY = PetBodyUtil.getStandingPos(at).y;
        const isOut = () => PhysicsManager.getPush(HUB_ID, PetBodyUtil.getBox(pet.transform.pos)).y == 0
            && Math.abs(pet.transform.pos.y - floorY) < 0.01;
        let highest = floorY;
        const expressions = new Set<number>();
        // (The longest it bounces, and a while to walk out.)
        for (let seconds = 0; seconds < PET_WIND_BOUNCE_MS / 1000 + 10 && (highest == floorY || !isOut()); seconds += FLUSH_SECONDS)
        {
            flush();
            highest = Math.max(highest, pet.transform.pos.y);
            expressions.add(shownOf("petAAAA1").expression);
        }
        expect(highest).toBeGreaterThan(floorY + COLLISION_LAYER_HEIGHT);
        expect(expressions.has(FaceExpressionEnumMap.Surprised)).toBe(true);
        expect(isOut()).toBe(true);
    });
});
