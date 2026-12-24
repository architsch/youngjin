/**
 * Integration tests: pets (see @docs/gameplay/pet.md) — who a pet is, what it shows and how it is, each kept through
 * its encoding and decoded from anything; a user's record of their pets, which a report changes only the needs of; what
 * a pet sells for and what goes into one; how one behaves (running down, out of battery, failing, kept at a fixed
 * health and charge, called by name, held still, panicking and calming down, blasted, attacked, frightened from afar,
 * shying away from a slight fright, held up by a fan's wind (by its stream's edge too) and getting out of it, wandering within its leash, noticing its owner's edits above a stranger's and going to speak of one in front of it,
 * stopping to look at what anyone begins to build near it, a doing of its own left for that or to go after whoever it
 * keeps to, looking again soon for someone to hug with nobody near,
 * reacting only a moment after, turning to its way before it goes, going up to someone (to hug them, or at their call)
 * straight for a little way off where they are now and round a wall between, and keeping that far off them, setting off on
 * any way from where it stands, its way told a stretch at a time and down as it falls, its body told as where it has been once physics has it
 * off that way, backing off from a pet it chats with right against it, hopping for joy at a happy moment of any kind, the
 * oftener the more sociable, staying turned to whom it speaks to while its words are up, keeping quiet between its doings, its words up long after they are read and its face
 * in their mood a while after, asleep with its eyes shut, its lines varied, seldom repeated and now and then on a
 * writing, turning to whoever types it a line, and turning to and answering whoever speaks to it, out of its sleep, a
 * fight or a fright too, which nothing takes it from till its answer has been read); ways that climb two blocks for a
 * pet and one for a player, up and down a stair, and farther the more curious it is; how it looks (its rust, its name's labels);
 * coming in after its owner, out of the door they came by; and,
 * through the real server modules: buying one, bringing it in again for nothing, reporting, selling, dying and its
 * scrap, injecting a battery and a wrench, an admin's room pets (their bodies stepped through all the time between two
 * flushes, and seen coming down as they fall), a room's places for pets shared among the owners in it,
 * a cannon that turns after no pet, a fan that throws a
 * pet up, and a user's record
 * surviving leaving, coming back, a row that can't be read and a shutdown.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fc from "fast-check";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { isDeepStrictEqual } from "util";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { getPendingSignals } from "../helpers/invariants";
import { PET_RECORDS_KEEP_NATURES } from "../helpers/petRecords";
import { drawsAbout, evenDraws, holdDraw } from "../helpers/randomDraws";
import DBPetUtil from "../../../src/server/db/util/dbPetUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import DollarBillFlightUtil from "../../../src/server/inventory/util/dollarBillFlightUtil";
import CannonUtil from "../../../src/server/object/util/cannonUtil";
import PetPlayUtil, { MAX_SUB_STEPS, SUB_STEP_SECONDS } from "../../../src/server/object/util/petPlayUtil";
import PetServerUtil from "../../../src/server/object/util/petServerUtil";
import PetShareServerUtil from "../../../src/server/object/util/petShareServerUtil";
import ServerObjectManager from "../../../src/server/object/serverObjectManager";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import ServerUserManager from "../../../src/server/user/serverUserManager";
import UserBudgetUtil from "../../../src/server/user/util/userBudgetUtil";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import ServerVoxelManager from "../../../src/server/voxel/serverVoxelManager";
import { InventoryItemTypeEnumMap } from "../../../src/shared/inventory/types/inventoryItemType";
import BufferState from "../../../src/shared/networking/types/bufferState";
import EncodableByteString from "../../../src/shared/networking/types/encodableByteString";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import ObjectCategoryConfigMap from "../../../src/shared/object/maps/objectCategoryConfigMap";
import ObjectTypeConfigMap from "../../../src/shared/object/maps/objectTypeConfigMap";
import PetLineMap, { LINES_BETWEEN_REPEATS, PET_LINES_ASSET_PATH, PET_NAME_SLOT, READING_REMARK_CHANCE,
    READING_TALK_CHANCE } from "../../../src/shared/object/maps/petLineMap";
// What pets chat in, as the server has it (a browser fetches it instead).
import { PET_LINES } from "../../../src/server/agent/data/petLines";
import PetChatUtil, { PET_ROBOT_SOUND } from "../../../src/server/agent/util/petChatUtil";
import { PET_MODEL_NAME } from "../../../src/client/object/util/petPlateDrawUtil";
import AgentPetUtil from "../../../src/server/agent/util/agentPetUtil";
import PetCheatUtil, { PET_CHEAT_APART, PET_CHEAT_FARTHEST, PET_CHEAT_NAMES,
    PET_CHEAT_NEAREST } from "../../../src/server/object/util/petCheatUtil";
import AddObjectSignal from "../../../src/shared/object/types/addObjectSignal";
import { CannonPhaseEnumMap } from "../../../src/shared/object/types/cannonPhase";
import InjectPetSignal from "../../../src/shared/object/types/injectPetSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import ObjectTransform from "../../../src/shared/object/types/objectTransform";
import ObjectWaypoint from "../../../src/shared/object/types/objectWaypoint";
import CannonObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/cannonObjectTypeConfig";
import { ENTRANCE_DOOR_OBJECT_ID } from "../../../src/shared/object/types/objectTypeConfig/doorObjectTypeConfig";
import FanObjectTypeConfig, { FAN_SETTINGS } from "../../../src/shared/object/types/objectTypeConfig/fanObjectTypeConfig";
import PetObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/petObjectTypeConfig";
import PetScrapObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/petScrapObjectTypeConfig";
import PlayerObjectTypeConfig, { PLAYER_EYE_HEIGHT, PLAYER_HEIGHT,
    PLAYER_RADIUS_XZ } from "../../../src/shared/object/types/objectTypeConfig/playerObjectTypeConfig";
import { CAMERA_FOV_DEGREES } from "../../../src/client/system/clientConstants";
import ServerPetObjectTypeConfig from "../../../src/shared/object/types/objectTypeConfig/serverPetObjectTypeConfig";
import { PetActionEnumMap } from "../../../src/shared/object/types/petAction";
import PetBehavior from "../../../src/shared/object/types/petBehavior";
import { PetEmotionEnumMap } from "../../../src/shared/object/types/petEmotion";
import { FaceExpressionEnumMap } from "../../../src/shared/object/types/faceExpression";
import PetIdentity from "../../../src/shared/object/types/petIdentity";
import { PetInjectionEnumMap } from "../../../src/shared/object/types/petInjection";
import PetNeeds from "../../../src/shared/object/types/petNeeds";
import PetShownState from "../../../src/shared/object/types/petShownState";
import { PetSpeechToneEnumMap } from "../../../src/shared/object/types/petSpeechTone";
import { PetUpsetEnumMap } from "../../../src/shared/object/types/petUpset";
import PetSighting from "../../../src/shared/object/types/petSighting";
import PetSurroundings from "../../../src/shared/object/types/petSurroundings";
import RemoveObjectSignal from "../../../src/shared/object/types/removeObjectSignal";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import SetObjectPathSignal, { PATH_SPEED_STEP } from "../../../src/shared/object/types/setObjectPathSignal";
import { SpeakerActivity, SpeakerActivityEnumMap } from "../../../src/shared/object/types/speakerActivity";
import AdminPrefsUtil from "../../../src/shared/object/util/adminPrefsUtil";
import CannonAimUtil from "../../../src/shared/object/util/cannonAimUtil";
import CannonStateUtil from "../../../src/shared/object/util/cannonStateUtil";
import ObjectUpdateUtil from "../../../src/shared/object/util/objectUpdateUtil";
import PetBehaviorUtil, { ATTACK_ANGER, ATTACK_CHANCE, ATTACK_SIGHT, BACK_OFF_DISTANCE, BACK_OFF_MS, BUBBLE_READS,
    CHAT_STAY_MS,
    COUNTER_CHANCE_BY_AGGRESSIVENESS, CRY_SADNESS, EDIT_NOTICE_DISTANCE, FOLLOW_RUN_SPEED, FOLLOW_SPEED, HIT_DISTANCE,
    PET_AFFECTION_BREAK_DISTANCE, PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE, PET_AFFECTION_MS,
    PET_AFFECTION_SIGHT, PET_AFFECTION_SLACK, PET_ANSWER_WAIT_MS, PET_APPROACH_DISTANCE, PET_APPROACH_SLACK,
    PET_ATTACK_DAMAGE_RATE, PET_ATTACK_FRIGHT, PET_ATTACK_REACH, PET_BLAST_DAMAGE_HOURS,
    PERSON_REMARK_DISTANCE, PET_BLAST_FRIGHT, PET_BOUNCE_FRIGHT, PET_BOUNCE_FRIGHT_SHARE,
    PET_CHARGE_STOP_DISTANCE, PET_CURIOSITY_PULL, PET_DYING_HOURS, PET_DYING_LEASH, PET_EDIT_KEEP_OFF,
    PET_EDIT_REACTION_MS, PET_EDIT_SITE_LAPSE_MS, PET_EDIT_VIEW_DISTANCE, PET_ENERGY_HOURS, PET_ENTERING_TIMEOUT_MS,
    PET_FOLLOW_DISTANCE, PET_FOLLOW_RUN_DISTANCE, PET_FOLLOW_STAGGER_MS, PET_FRIGHT_RADIUS_BY_BRAVERY, PET_GUST_FRIGHT,
    PET_HEALTH_HOURS, PET_HUG_DISTANCE, PET_HUG_SHARE_BY_DEPENDENCE, PET_HURRIED_TURN_RATE,
    PET_JOY_HOP_CHANCE_BY_SOCIABILITY,
    PET_LEASH_BY_DEPENDENCE, PET_LEASH_SLACK, PET_MAX_DEGREES_OFF_WAY, PET_MOOD_LINGER_MS,
    PET_OTHER_FLOOR_CHANCE_BY_CURIOSITY, PET_OWNER_PREFERENCE, PET_PANIC_START, PET_PANIC_STOP,
    PET_PLAY_JOIN_CHANCE_BY_SOCIABILITY, PET_POWERLESS_PACE,
    PET_MAX_EDIT_REACTORS, PET_MAX_WITH_PERSON, PET_REACTION_MS, PET_ROMP_CHANCE_BY_SOCIABILITY, PET_SHY_DISTANCE,
    PET_SHY_MS,
    PET_SIGHT_LINE_DEGREES, PET_START_MS,
    PET_TAG_DISTANCE, PET_TALK_MIN_SPACE, PET_TALK_SPACE, PET_TURN_RATE, PET_TYPING_WAIT_MS,
    PET_WIND_BOUNCE_MS, PET_WIND_BOUNCES, PET_WRENCH_HEALTH, REACHED_DISTANCE,
    SLEEP_AT, WATCH_SHARES } from "../../../src/shared/object/util/petBehaviorUtil";
import MessageLinkUtil from "../../../src/shared/object/util/messageLinkUtil";
import { FACED_PLAYER_DISTANCE } from "../../../src/shared/object/util/facedPlayerUtil";
import NpcFacingUtil from "../../../src/shared/object/util/npcFacingUtil";
import PetLine from "../../../src/shared/object/types/petLine";
import PetCompositionUtil from "../../../src/shared/graphics/mesh/composition/util/petCompositionUtil";
import PetCompositionConstants from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PetPathSyncUtil, { TRAIL_STEP_SECONDS } from "../../../src/shared/object/util/petPathSyncUtil";
import DoorEntranceUtil from "../../../src/shared/object/util/doorEntranceUtil";
import PetBodyUtil, { PET_WALKER } from "../../../src/shared/object/util/petBodyUtil";
import { FLEE_HORROR } from "../../../src/shared/object/util/petEmotionUtil";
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
import PetShareUtil from "../../../src/shared/object/util/petShareUtil";
import PetShownStateUtil, { FACING_STEP, PET_BATTERY_LEVELS,
    PET_RUST_LEVELS } from "../../../src/shared/object/util/petShownStateUtil";
import PetSurroundingsUtil from "../../../src/shared/object/util/petSurroundingsUtil";
import PetTypeConfigUtil from "../../../src/shared/object/util/petTypeConfigUtil";
import { NUM_ZODIAC_SIGNS } from "../../../src/shared/object/util/petZodiacUtil";
import { PET_BODY_HEIGHT, PET_BODY_WIDTH, PET_CLIMB_LAYERS, PET_DEFAULT_WIDTH_SCALE,
    PET_HITBOX_WIDTH } from "../../../src/shared/graphics/mesh/composition/types/compositionConstants/petCompositionConstants";
import PhysicsManager from "../../../src/shared/physics/physicsManager";
import Vec3 from "../../../src/shared/math/types/vec3";
import Room from "../../../src/shared/room/types/room";
import { COLLISION_LAYER_HEIGHT, GRAVITY_SPEED, HOUR_IN_MS, INSTANCED_TIN_MATERIAL_ID, PET_MESSAGE_MAX_LENGTH,
    PET_BATTERY_PRICE_DOLLARS, PET_PRICE_DOLLARS, PET_SALE_PRICE_DOLLARS, PET_WRENCH_PRICE_DOLLARS,
    PLAYER_MESSAGE_EXPIRATION_MS, ROOM_ALMOST_FULL_MARGIN,
    SIGNAL_BATCH_SEND_INTERVAL, SITE_URL, STOREY_FLOOR_COLLISION_LAYER, UNIT_VEC3,
    VOXEL_CELL_SIZE } from "../../../src/shared/system/sharedConstants";
import User from "../../../src/shared/user/types/user";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";
import AddVoxelBlockSignal from "../../../src/shared/voxel/types/update/addVoxelBlockSignal";
import SetVoxelQuadTextureSignal from "../../../src/shared/voxel/types/update/setVoxelQuadTextureSignal";
import VoxelPathUtil, { PLAYER_WALKER } from "../../../src/shared/voxel/util/voxelPathUtil";
import VoxelQueryUtil from "../../../src/shared/voxel/util/voxelQueryUtil";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
const PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetObjectTypeConfig.objectType);
const SERVER_PET_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(ServerPetObjectTypeConfig.objectType);
const SCRAP_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(PetScrapObjectTypeConfig.objectType);
const CANNON_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType(CannonObjectTypeConfig.objectType);
const PETS_KEY = ObjectMetadataKeyEnumMap.Pets;
const DOLLAR = InventoryItemTypeEnumMap.Dollar;
const FLUSH_SECONDS = SIGNAL_BATCH_SEND_INTERVAL / 1000;
const ADMIN = new User("an-admin", "Admin", UserTypeEnumMap.Admin, "", "");
const A = PetActionEnumMap;
const MIDDLE_LEVEL = 1;
const TOP_LEVEL = PET_TRAIT_LEVELS - 1;
// By when a pet has surely reacted to what it noticed, or to what startled it, in seconds: the longest it takes, and a
// beat.
const REACTION_SECONDS = PET_REACTION_MS[1] / 1000 + 0.2;
const START_SECONDS = PET_START_MS[1] / 1000 + 0.2;
const MOOD_LINGER_SECONDS = PET_MOOD_LINGER_MS.map(ms => ms / 1000);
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

// A fan the admin puts down on the floor there, blowing upward, at the default setting unless given another.
function addFloorFan(at: Vec3, setting?: (typeof FAN_SETTINGS)[number]): void
{
    expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, new AddObjectSignal(HUB_ID, ADMIN.id, ADMIN.userName,
        ObjectTypeConfigMap.getIndexByType(FanObjectTypeConfig.objectType), "a-fan",
        new ObjectTransform({...at}, {x: 0, y: 1, z: 0}, {...UNIT_VEC3}), (setting == undefined) ? {}
            : {[ObjectMetadataKeyEnumMap.ForceProperties]: new EncodableByteString(
                FanObjectTypeConfig.util.encodeForceProperties(setting))}))).toBe(true);
}

// Whether a wind lifts a pet with its middle there.
function isLiftedAt(pos: Vec3): boolean
{
    return PhysicsManager.getPush(HUB_ID, PetBodyUtil.getBox(pos)).y > 0;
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

// A pet as whoever plays it has it, standing on a floor of the hub. It goes up to nobody to follow or hug them until a
// scene says when (nextAffectionAt): the people of most scenes stand near enough for that.
function behave(who: PetIdentity = identity(), needs: Partial<PetNeeds> = {}, ownerUserID: string = "an-owner",
    floor: Vec3 = PET_FLOOR, objectId: string = "petAAAA1"): PetBehavior
{
    const b = PetBehaviorUtil.create(objectId, ownerUserID, who, {...PetNeedsUtil.getFresh(), ...needs}, {...floor}, 0,
        Date.now());
    b.nextAffectionAt = Infinity;
    return b;
}

function surroundings(): PetSurroundings
{
    return PetSurroundingsUtil.observe(getRoom(), Date.now());
}

// What a fright so far east of a pet rouses in it once it takes that in (see takeIn): undefined if it doesn't reach it.
function frighten(b: PetBehavior, distance: number, fright: {anger: number, horror: number, reach: number}):
    {anger: number, horror: number} | undefined
{
    PetBehaviorUtil.expose(b, surroundings(), {...b.at, x: b.at.x + distance}, fright);
    const felt = b.notices.find(notice => notice.kind == "fright");
    return (felt?.kind == "fright") ? {anger: felt.anger, horror: felt.horror} : undefined;
}

// The clock moves on until a pet takes in whatever has startled it, its needs otherwise as they were.
function takeIn(b: PetBehavior): void
{
    vi.setSystemTime(Date.now() + PET_START_MS[1]);
    PetBehaviorUtil.update(b, surroundings(), 0);
}

// Every line pets say in an emotion beside those of a pet at ease (see PetEmotionLines), with or without their words to
// their own owners.
function emotionLines(toOwners: boolean): PetLine[]
{
    return Object.values(PET_LINES.emotions ?? {}).flatMap(of => [...(of.talks ?? []).flat(), ...(of.thingRemarks ?? []),
        ...Object.values(of.objectRemarks ?? {}).flat(), ...Object.values(of.themeRemarks ?? {}).flat(),
        ...(toOwners ? of.ownerRemarks ?? [] : []), ...(of.strangerRemarks ?? []), ...(of.residentRemarks ?? [])]);
}

// A line every way it may come to be said, by a pet in each emotion and by one whose emotion is not told.
function saidEveryWay(line: PetLine): string[]
{
    return [undefined, ...Object.values(PetEmotionEnumMap)].flatMap(own => PetLineMap.getVariations(line, own));
}

// Horror from which any fright, however slight, makes a pet run but not panic, where there is any such (see CAN_FLEE).
const CAN_FLEE = FLEE_HORROR < Math.min(1, PET_PANIC_START);
const FLEEING_HORROR = 0.5 * (FLEE_HORROR + Math.min(1, PET_PANIC_START));
const SLIGHT_FRIGHT = {anger: 0, horror: 0, reach: 1};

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

// Time passes for a pet whose body goes where it steers it, as over open floor, a beat at a time. What it said meanwhile,
// each line once, with where it stood and which way it faced as it said it. ownerFocus: what its owner looks at while
// they edit, as their browser would have it.
function liveMoving(b: PetBehavior, seconds: number, beatSeconds: number = 0.2, ownerFocus?: Vec3):
    {text: string, tone: number, at: Vec3, facing: number}[]
{
    const STEPS_A_BEAT = 10;
    const said: {text: string, tone: number, at: Vec3, facing: number}[] = [];
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += beatSeconds)
    {
        vi.setSystemTime(Date.now() + 1000 * beatSeconds);
        PetBehaviorUtil.update(b, {...surroundings(), ownerFocus}, beatSeconds);
        for (let step = 0; step < STEPS_A_BEAT; ++step)
        {
            const velocity = PetBehaviorUtil.steer(b, beatSeconds / STEPS_A_BEAT);
            b.at = {x: b.at.x + velocity.x * beatSeconds / STEPS_A_BEAT, y: b.at.y,
                z: b.at.z + velocity.z * beatSeconds / STEPS_A_BEAT};
        }
        if (b.saying.length > 0 && said[said.length - 1]?.text != b.saying)
            said.push({text: b.saying, tone: b.tone, at: {...b.at}, facing: b.facing});
    }
    return said;
}

// A fan's wind bounces a pet this high wherever it lifts it, bringing it down every so many seconds.
const BOUNCE_HEIGHT = 3 * COLLISION_LAYER_HEIGHT;
const BOUNCE_SECONDS = 1.2;

// Time passes for a pet whose body goes where it steers it, as liveMoving has it, and which a fan's wind bounces wherever
// it lifts it (see isLiftedAt), on a floor of PET_FLOOR's height: until it sets off on a way while it stands in the wind,
// if untilSettingOff. How many times it had come down in the wind as it did, if it did; and what it said meanwhile, each
// line once.
function liveInWind(b: PetBehavior, seconds: number, untilSettingOff: boolean = false):
    {bouncesBeforeSettingOff: number | undefined, said: string[]}
{
    const BEAT_SECONDS = 0.2;
    const STEPS_A_BEAT = 10;
    const said: string[] = [];
    let windSeconds: number | undefined = undefined;
    let bouncesBeforeSettingOff: number | undefined = undefined;
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += BEAT_SECONDS)
    {
        const floor = {...b.at, y: PET_FLOOR.y};
        windSeconds = !isLiftedAt(PetBodyUtil.getStandingPos(floor)) ? undefined
            : (windSeconds == undefined) ? 0 : windSeconds + BEAT_SECONDS;
        b.at = (windSeconds == undefined) ? floor
            : {...floor, y: floor.y + BOUNCE_HEIGHT * Math.abs(Math.sin(Math.PI * windSeconds / BOUNCE_SECONDS))};
        const standing = b.path.length == 0;
        vi.setSystemTime(Date.now() + 1000 * BEAT_SECONDS);
        PetBehaviorUtil.update(b, surroundings(), BEAT_SECONDS);
        if (b.saying.length > 0 && said[said.length - 1] != b.saying)
            said.push(b.saying);
        if (standing && b.path.length > 0 && windSeconds != undefined && bouncesBeforeSettingOff == undefined)
        {
            bouncesBeforeSettingOff = Math.floor(windSeconds / BOUNCE_SECONDS + 1e-9);
            if (untilSettingOff)
                break;
        }
        for (let step = 0; step < STEPS_A_BEAT; ++step)
        {
            const velocity = PetBehaviorUtil.steer(b, BEAT_SECONDS / STEPS_A_BEAT);
            b.at = {x: b.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: b.at.y,
                z: b.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
        }
    }
    return {bouncesBeforeSettingOff, said};
}

// The clock moved on, then a flush, as SocketsServer's interval makes them.
function flush(): void
{
    vi.setSystemTime(Date.now() + SIGNAL_BATCH_SEND_INTERVAL);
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
        expect(PetIdentityUtil.sanitizeName("Mr\n\tBeep   Boop")).toBe("Mr Beep Boop");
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
        emotion: fc.constantFrom(...Object.values(PetEmotionEnumMap)),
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

    it("keeps how it is through its encoding, its health and its battery the finer, but for its sadness, which is "
        + "kept nowhere", () => {
        fc.assert(fc.property(fc.record({health: levelArb, energy: levelArb, anger: levelArb, horror: levelArb,
            fatigue: levelArb, sadness: levelArb}), needs => {
            const encoded = PetNeedsUtil.encode(needs);
            const decoded = PetNeedsUtil.decode(encoded);
            expect(Math.abs(decoded.health - needs.health)).toBeLessThan(FINE_STEP);
            expect(Math.abs(decoded.energy - needs.energy)).toBeLessThan(FINE_STEP);
            for (const key of ["anger", "horror", "fatigue"] as const)
                expect(Math.abs(decoded[key] - needs[key])).toBeLessThan(COARSE_STEP);
            // (A record keeps who a pet is right after its needs, so their encoding never grows by a character.)
            expect(encoded).toBe(PetNeedsUtil.encode({...needs, sadness: 0}));
            expect(decoded.sadness).toBe(0);
        }));
        expect(PetNeedsUtil.decode("")).toEqual(PetNeedsUtil.getFresh());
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
        // The healthier, never the cheaper (healths drawn as millionths, see fast-check's doubles near zero).
        const health = fc.integer({min: 0, max: 1_000_000}).map(millionths => millionths / 1_000_000);
        fc.assert(fc.property(health, health, (a, b) =>
            PetSaleUtil.getPrice(Math.max(a, b)) >= PetSaleUtil.getPrice(Math.min(a, b))));
    });

    it("takes a battery while a cell of its indicator is dark, and a wrench while it shows rust, each for its price", async () => {
        await harness.loadRoom(HUB_ID);
        ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, petSignal(ADMIN, "petAAAA1"));
        const pet = getRoom().objectById["petAAAA1"];
        const {Battery, Wrench} = PetInjectionEnumMap;
        expect(PetInjectionUtil.getPrice(Battery)).toBe(PET_BATTERY_PRICE_DOLLARS);
        expect(PetInjectionUtil.getPrice(Wrench)).toBe(PET_WRENCH_PRICE_DOLLARS);

        // As it is generated: charged and clean.
        expect(PetInjectionUtil.canInject(pet, Battery)).toBe(false);
        expect(PetInjectionUtil.canInject(pet, Wrench)).toBe(false);
        show("petAAAA1", {batteryLevel: PET_BATTERY_LEVELS - 1, rust: 1});
        expect(PetInjectionUtil.canInject(pet, Battery)).toBe(true);
        expect(PetInjectionUtil.canInject(pet, Wrench)).toBe(true);
        // Nothing helps a dead one, and nothing but a pet takes either.
        show("petAAAA1", {action: A.Dead});
        expect(PetInjectionUtil.canInject(pet, Battery)).toBe(false);
        expect(PetInjectionUtil.canInject(pet, Wrench)).toBe(false);
        expect(PetInjectionUtil.canInject(undefined, Battery)).toBe(false);
        expect(PetInjectionUtil.isInjection(2)).toBe(false);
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

    it(`out of battery only wanders, going and turning at about ${PET_POWERLESS_PACE * 100}% of its pace, shows it, and `
        + "asks for a battery until it is given one", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        const plea = {text: PetLineMap.getPowerlessLine().text, tone: PetSpeechToneEnumMap.Powerless};
        // Time passes for it as liveMoving has it: it only stands and wanders, going no faster than its share of its way's
        // speed, kept to a speed a way is told in, nor turning faster than its share of its rate, and says it needs a
        // battery and nothing else. How far it went, the most of that speed it went at, and whether it asked.
        const crawl = (b: PetBehavior, seconds: number) => {
            const STEP_SECONDS = 0.02;
            let travelled = 0, fastest = 0, asked = false;
            for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 0.2)
            {
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(b, surroundings(), 0.2);
                expect([A.Idle, A.Wander]).toContain(b.action);
                if (b.saying.length > 0)
                    expect({text: b.saying, tone: b.tone}).toEqual(plea);
                asked ||= b.saying.length > 0;
                const slow = PetBehaviorUtil.getSpeed(b);
                expect(Math.abs(slow - PET_POWERLESS_PACE * b.speed)).toBeLessThanOrEqual(PATH_SPEED_STEP / 2 + 1e-9);
                expect(Number.isInteger(slow / PATH_SPEED_STEP)).toBe(true);
                for (let step = 0; step < 10; ++step)
                {
                    const facing = b.facing;
                    const velocity = PetBehaviorUtil.steer(b, STEP_SECONDS);
                    const speed = Math.hypot(velocity.x, velocity.z);
                    expect(speed).toBeLessThanOrEqual(slow + 1e-9);
                    expect(Math.abs(NpcFacingUtil.getTurn(facing, b.facing)))
                        .toBeLessThanOrEqual(PET_POWERLESS_PACE * PET_TURN_RATE * STEP_SECONDS + 1e-9);
                    fastest = Math.max(fastest, speed / slow);
                    travelled += speed * STEP_SECONDS;
                    b.at = {x: b.at.x + velocity.x * STEP_SECONDS, y: b.at.y, z: b.at.z + velocity.z * STEP_SECONDS};
                }
            }
            return {travelled, fastest, asked};
        };

        // Beside its owner, it strolls off now and then: out of battery within its first second.
        const b = behave(identity("Rex", {curiosity: TOP_LEVEL}),
            {energy: 0.5 / (PET_ENERGY_HOURS * HOUR_IN_MS / 1000)}, owner.user.id);
        live(b, 1);
        expect(PetBehaviorUtil.isPowerless(b)).toBe(true);
        const shown = PetBehaviorUtil.getShownState(b);
        expect(shown.powerless).toBe(true);
        expect(shown.batteryLevel).toBe(0);
        const strolled = crawl(b, 120);
        expect(strolled.travelled).toBeGreaterThan(0);
        expect(strolled.fastest).toBeCloseTo(1, 9);
        expect(strolled.asked).toBe(true);

        // Far from its owner, it goes after them, as slowly and without a word on it.
        const ownerFeet = {x: OWNER_SPOT.x, y: 0, z: OWNER_SPOT.z};
        const c = behave(identity("Rex", {dependence: TOP_LEVEL}), {energy: 0}, owner.user.id,
            {x: OWNER_SPOT.x + 7, y: 0, z: OWNER_SPOT.z});
        expect(crawl(c, 60).fastest).toBeCloseTo(1, 9);
        expect(Math.hypot(c.at.x - ownerFeet.x, c.at.z - ownerFeet.z)).toBeLessThan(PET_LEASH_BY_DEPENDENCE[TOP_LEVEL] + 2);

        // Charged, it goes at its pace again.
        PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Battery);
        expect(b.needs.energy).toBe(1);
        expect(PetBehaviorUtil.isPowerless(b)).toBe(false);
        expect(PetBehaviorUtil.getShownState(b).batteryLevel).toBe(PET_BATTERY_LEVELS);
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

    // Two fierce pets that hate each other, where any two of some signs do; and how far apart they stand as one sets on
    // the other, within its sight.
    const FIERCE = {sociability: 0, aggressiveness: TOP_LEVEL};
    const GRR = identity("Grr", {...FIERCE, zodiac: 0});
    const ARF = Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => identity("Arf", {...FIERCE, zodiac})).find(who =>
        PetAffinityUtil.hates("petAAAA1", GRR.traits, "petAAAA2", who.traits)
        && PetAffinityUtil.hates("petAAAA2", who.traits, "petAAAA1", GRR.traits));
    const FOES_APART = 0.6 * ATTACK_SIGHT;

    // (A pet can be angry enough to set on one, and does, by the draw held low for it; the one set on fights back, by
    // the same; they start
    // farther apart than a charge stops; a strike lands from where one stops; and backing off takes one out of reach.)
    it.skipIf(ARF == undefined || ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0)
        || !(COUNTER_CHANCE_BY_AGGRESSIVENESS[TOP_LEVEL] > 0)
        || FOES_APART <= PET_CHARGE_STOP_DISTANCE || HIT_DISTANCE < PET_CHARGE_STOP_DISTANCE + REACHED_DISTANCE
        || PET_CHARGE_STOP_DISTANCE + BACK_OFF_DISTANCE <= HIT_DISTANCE)("goes by "
        + "turns at a pet that fights it back: each strike of either passes the go to the other, which charges in its turn "
        + "once the first has backed off, so that the two never close in at once, nor come nearer than a charge stops", () => {
        // The one angry, the other at peace.
        const a = behave(GRR, {anger: 1}, "an-owner", PET_FLOOR, "petAAAA1");
        const b = behave(ARF!, {}, "someone", {...PET_FLOOR, x: PET_FLOOR.x + FOES_APART}, "petAAAA2");
        keepToItself(b);
        const seenAs = (pet: PetBehavior) => ({objectId: pet.objectId, ownerUserID: pet.ownerUserID, identity: pet.identity,
            at: {...pet.at}, shown: PetBehaviorUtil.getShownState(pet)});
        const isClosingIn = (pet: PetBehavior): boolean => pet.charging && pet.path.length > 0;
        const BEAT_SECONDS = 0.2, STEPS_A_BEAT = 12, STRIKES = 6;
        // Who struck, in turn, once both were at each other: when, and how far east each stood.
        const strikes: {by: string, at: number, a: number, b: number}[] = [];
        let leastGap = Infinity;
        let closedInAtOnce = false;
        // (Played one after the other, as the server plays a room's: the second sees what the first has just come to
        // show, and the first still where it stood before it last moved.)
        let firstStood = {...a.at};
        for (let beat = 0; beat < 300 && strikes.length < STRIKES; ++beat)
        {
            vi.setSystemTime(Date.now() + 1000 * BEAT_SECONDS);
            const fighting = a.action == A.Attack && b.action == A.Attack;
            for (const pet of [a, b])
            {
                const seen = (pet == a) ? seenAs(b) : {...seenAs(a), at: firstStood};
                const hits = pet.hits;
                holdDraw(0, () => PetBehaviorUtil.update(pet, {...surroundings(), pets: [seen]}, BEAT_SECONDS));
                // (The fight lasts for as long as the scene.)
                if (pet.action == A.Attack)
                    pet.actionUntil = Infinity;
                if (fighting && pet.hits != hits)
                    strikes.push({by: pet.objectId, at: Date.now(), a: a.at.x, b: b.at.x});
            }
            closedInAtOnce ||= isClosingIn(a) && isClosingIn(b);
            firstStood = {...a.at};
            for (let step = 0; step < STEPS_A_BEAT; ++step)
            {
                for (const pet of [a, b])
                {
                    const velocity = PetBehaviorUtil.steer(pet, BEAT_SECONDS / STEPS_A_BEAT);
                    pet.at = {x: pet.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: pet.at.y,
                        z: pet.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
                }
                leastGap = Math.min(leastGap, b.at.x - a.at.x);
            }
        }
        expect([a.action, b.action]).toEqual([A.Attack, A.Attack]);
        expect(strikes).toHaveLength(STRIKES);
        expect(strikes.filter((strike, i) => strike.by == strikes[i - 1]?.by)).toEqual([]);
        // Each went in for its strike from where the other's had found it, and no sooner than that one backs off for.
        for (let i = 1; i < strikes.length; ++i)
        {
            const [last, strike] = [strikes[i - 1], strikes[i]];
            expect(strike.at - last.at, `strike ${i}`).toBeGreaterThanOrEqual(BACK_OFF_MS);
            expect((strike.by == a.objectId) ? strike.a - last.a : last.b - strike.b, `strike ${i}`).toBeGreaterThan(0);
        }
        expect(closedInAtOnce).toBe(false);
        expect(leastGap).toBeGreaterThanOrEqual(PET_CHARGE_STOP_DISTANCE - 1e-6);
    });

    it("chatting with a pet that stands right against it, backs off from it, facing it still, until the two stand apart", () => {
        // Two that don't mind each other, whatever their signs would make of it, the one about to begin a chat.
        const one = identity("Abe", {zodiac: 0});
        const other = Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => identity("Bea", {zodiac})).find(who =>
            !PetAffinityUtil.hates("petAAAA1", one.traits, "petAAAA2", who.traits)
            && !PetAffinityUtil.hates("petAAAA2", who.traits, "petAAAA1", one.traits))!;
        expect(other).toBeDefined();
        const a = behave(one, {}, "an-owner", PET_FLOOR, "petAAAA1");
        const b = behave(other, {}, "someone", {...PET_FLOOR, x: PET_FLOOR.x + 0.6 * PET_TALK_MIN_SPACE}, "petAAAA2");
        for (const pet of [a, b])
            pet.nextWanderAt = pet.nextRemarkAt = pet.nextTalkAt = Infinity;
        a.nextTalkAt = Date.now();

        const seenAs = (pet: PetBehavior) => ({objectId: pet.objectId, ownerUserID: pet.ownerUserID, identity: pet.identity,
            at: {...pet.at}, shown: PetBehaviorUtil.getShownState(pet)});
        const gap = () => Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z);
        const BEAT_SECONDS = 0.2, STEPS_A_BEAT = 12;
        let chatted = false;
        for (let seconds = 0; seconds < REACTION_SECONDS + 3; seconds += BEAT_SECONDS)
        {
            vi.setSystemTime(Date.now() + 1000 * BEAT_SECONDS);
            const [seenA, seenB] = [seenAs(a), seenAs(b)];
            PetBehaviorUtil.update(a, {...surroundings(), pets: [seenB]}, BEAT_SECONDS);
            PetBehaviorUtil.update(b, {...surroundings(), pets: [seenA]}, BEAT_SECONDS);
            chatted ||= a.action == A.SmallTalk && b.action == A.SmallTalk;
            for (let step = 0; step < STEPS_A_BEAT; ++step)
            {
                for (const pet of [a, b])
                {
                    const velocity = PetBehaviorUtil.steer(pet, BEAT_SECONDS / STEPS_A_BEAT);
                    pet.at = {x: pet.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: pet.at.y,
                        z: pet.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
                }
            }
            // Whichever moves, moves away from the other, and shows the room it faces it.
            for (const [pet, towardOther] of [[a, 90], [b, 270]] as const)
            {
                if (pet.path.length > 0)
                    expect(PetBehaviorUtil.getShownState(pet).facing).toBe(towardOther);
            }
        }
        expect(chatted).toBe(true);
        expect(gap()).toBeGreaterThanOrEqual(PET_TALK_MIN_SPACE);
        expect(gap()).toBeLessThan(PET_TALK_SPACE + 0.5);
        expect(a.path).toEqual([]);
        expect(b.path).toEqual([]);
        expect(a.facing).toBe(90);
        expect(b.facing).toBe(270);
    });

    it("hops for joy at a happy moment of any kind, the oftener the more sociable it is: while its glad words are read, "
        + "in a chat until its next line, and at no other line", () => {
        const shares: number[] = [];
        PET_JOY_HOP_CHANCE_BY_SOCIABILITY.forEach((chance, sociability) => {
            // At the first line of a chat it begins.
            const one = identity("Abe", {sociability, zodiac: 0});
            const other = Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => identity("Bea", {zodiac})).find(who =>
                !PetAffinityUtil.hates("petAAAA1", one.traits, "petAAAA2", who.traits))!;
            const s = {...surroundings(), pets: [{objectId: "petAAAA2", ownerUserID: "someone", identity: other,
                at: {...PET_FLOOR, x: PET_FLOOR.x + 2}, shown: PetShownStateUtil.decode("")}]};
            let glad = 0, hopped = 0;
            for (let i = 0; i < 1500; ++i)
            {
                const b = behave(one, {}, "an-owner", PET_FLOOR, "petAAAA1");
                b.nextWanderAt = b.nextRemarkAt = b.nextPersonRemarkAt = b.nextAffectionAt = Infinity;
                b.nextTalkAt = s.now;
                PetBehaviorUtil.update(b, s, 0.2);
                expect(b.action).toBe(A.SmallTalk);
                const hops = PetBehaviorUtil.getShownState(b).excited;
                if (PetLineMap.getSmallTalk(b.topic)[0].mood > 0)
                {
                    ++glad;
                    hopped += hops ? 1 : 0;
                }
                else
                    expect(hops).toBe(false);
            }
            expect(glad).toBeGreaterThan(200);
            expect(Math.abs(hopped / glad - chance)).toBeLessThan(0.12);
            shares.push(hopped / glad);

            // At its thanks for a battery, a moment after it is given one, until those words have been read.
            let thanked = 0;
            for (let i = 0; i < 400; ++i)
            {
                const b = behave(one, {energy: 0.5});
                b.nextWanderAt = b.nextRemarkAt = b.nextPersonRemarkAt = b.nextAffectionAt = b.nextTalkAt = Infinity;
                PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Battery);
                vi.setSystemTime(Date.now() + PET_REACTION_MS[1] + 1);
                PetBehaviorUtil.update(b, surroundings(), 0.2);
                expect(b.mood).toBeGreaterThan(0);
                expect(b.action).not.toBe(A.Romp);
                if (!PetBehaviorUtil.getShownState(b).excited)
                    continue;
                ++thanked;
                // (Whether it romps about for joy afterwards is another matter: see below.)
                b.gleeUntil = 0;
                vi.setSystemTime(b.sayingUntil);
                PetBehaviorUtil.update(b, surroundings(), 0.2);
                expect(PetBehaviorUtil.getShownState(b).excited).toBe(false);
            }
            expect(Math.abs(thanked / 400 - chance)).toBeLessThan(0.12);
        });
        shares.slice(1).forEach((share, i) => expect(share).toBeGreaterThan(shares[i]));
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

    it("goes to whoever says its name in a line someone else answers, whatever the letter case, but not for a word its name is only part of", async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 5, y: STANDING_Y, z: PET_FLOOR.z});
        const callerObjectId = harness.getPlayerObject(caller.user.id)!.objectId;
        for (const line of ["rex", "Come here, REX!", "rex?", "Hey Rex."])
        {
            const b = behave(identity("Rex"));
            PetBehaviorUtil.hear(b, surroundings(), caller.user.id, line);
            // A moment later, not at once.
            PetBehaviorUtil.update(b, surroundings(), 0.2);
            expect(b.action, line).not.toBe(A.Come);
            live(b, REACTION_SECONDS);
            expect(b.action, line).toBe(A.Come);
            expect(b.targetId, line).toBe(callerObjectId);
            expect(b.path.length, line).toBeGreaterThan(0);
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

    it("goes to nobody at its name in a line said to another player, whom the speaker faces close by", async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 5, y: STANDING_Y, z: PET_FLOOR.z});
        const {pos, dir} = harness.getPlayerObject(caller.user.id)!.transform;
        // A player's transform points behind it.
        const listener = await join("a-listener", {x: pos.x - 0.5 * FACED_PLAYER_DISTANCE * dir.x, y: pos.y,
            z: pos.z - 0.5 * FACED_PLAYER_DISTANCE * dir.z});
        const b = behave(identity("Rex"));
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "Look at Rex!");
        expect(b.calledBy).toBeUndefined();

        moveTo(listener, {x: pos.x + 0.5 * FACED_PLAYER_DISTANCE * dir.x, y: pos.y,
            z: pos.z + 0.5 * FACED_PLAYER_DISTANCE * dir.z});
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "Look at Rex!");
        expect(b.calledBy?.userID).toBe(caller.user.id);
    });

    it("takes what happens to it at once, and reacts to it only a moment later", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        const E = FaceExpressionEnumMap;

        // A blast costs it health there and then; it starts after.
        const blasted = behave();
        PetBehaviorUtil.takeBlast(blasted, surroundings());
        expect(blasted.needs.health).toBeLessThan(1);
        PetBehaviorUtil.update(blasted, surroundings(), 0.001);
        expect(blasted.expression).not.toBe(E.Surprised);
        live(blasted, START_SECONDS);
        expect(blasted.expression).toBe(E.Surprised);

        // A fright rouses it after, however near.
        const scared = behave();
        frighten(scared, 0, PET_BLAST_FRIGHT);
        PetBehaviorUtil.update(scared, surroundings(), 0.001);
        expect(scared.needs.horror).toBe(0);
        live(scared, START_SECONDS);
        expect(scared.needs.horror).toBeGreaterThan(0);

        // A battery charges it at once; its word for it comes after.
        const charged = behave(identity(), {energy: 0.5});
        PetBehaviorUtil.inject(charged, surroundings(), PetInjectionEnumMap.Battery);
        expect(charged.needs.energy).toBe(1);
        PetBehaviorUtil.update(charged, surroundings(), 0.001);
        expect(charged.saying).toBe("");
        expect(live(charged, REACTION_SECONDS)).toHaveLength(1);

        // What someone builds near it, it turns to watch at once; it starts at it after.
        const watching = behave(identity("Rex"), {}, owner.user.id);
        PetBehaviorUtil.noticeEdit(watching, surroundings(), "blockAdded", {x: PET_FLOOR.x + 2, y: 0.25, z: PET_FLOOR.z},
            "a-stranger");
        expect(watching.action).toBe(A.Watch);
        PetBehaviorUtil.update(watching, surroundings(), 0.001);
        expect(watching.expression).not.toBe(E.Surprised);
        live(watching, START_SECONDS);
        expect(watching.expression).toBe(E.Surprised);

        // Set on by another pet, it starts, and fights back or runs, after.
        const victim = behave();
        const attacker = {objectId: "petAAAA2", ownerUserID: "someone", identity: identity("Grr"),
            at: {x: PET_FLOOR.x + 0.5 * PET_ATTACK_REACH, y: 0, z: PET_FLOOR.z},
            shown: {...PetShownStateUtil.decode(""), action: A.Attack, targetId: victim.objectId}};
        PetBehaviorUtil.update(victim, {...surroundings(), pets: [attacker]}, 0.001);
        expect([A.Attack, A.Flee]).not.toContain(victim.action);
        for (let elapsed = 0; elapsed < START_SECONDS; elapsed += 0.2)
        {
            vi.setSystemTime(Date.now() + 200);
            PetBehaviorUtil.update(victim, {...surroundings(), pets: [attacker]}, 0.2);
        }
        expect([A.Attack, A.Flee]).toContain(victim.action);
    });

    it("turns to its way before it goes, standing meanwhile, faster in a fight or a fright and slower out of battery", () => {
        for (const action of [A.Attack, A.Panic, A.Flee, A.Shy])
            expect(PetBehaviorUtil.getTurnRate(action, false)).toBe(PET_HURRIED_TURN_RATE);
        for (const action of [A.Idle, A.Wander, A.SmallTalk, A.Come, A.Chat])
        {
            expect(PetBehaviorUtil.getTurnRate(action, false)).toBe(PET_TURN_RATE);
            expect(PetBehaviorUtil.getTurnRate(action, true)).toBe(PET_POWERLESS_PACE * PET_TURN_RATE);
        }

        // It faces north; its way lies due south, right behind it.
        const b = behave();
        b.path = [{x: PET_FLOOR.x, y: 0, z: PET_FLOOR.z + 3}];
        const STEP_SECONDS = 0.05;
        let stoodSeconds = 0;
        while (stoodSeconds < 10 && Math.hypot(...Object.values(PetBehaviorUtil.steer(b, STEP_SECONDS))) == 0)
        {
            stoodSeconds += STEP_SECONDS;
            expect(b.turning).toBe(true);
            // The room is shown which way it turns.
            expect(PetBehaviorUtil.getShownState(b).facing).toBe(180);
        }
        expect(stoodSeconds).toBeGreaterThan((180 - PET_MAX_DEGREES_OFF_WAY) / PET_TURN_RATE - 2 * STEP_SECONDS);
        expect(stoodSeconds).toBeLessThan((180 - PET_MAX_DEGREES_OFF_WAY) / PET_TURN_RATE + 2 * STEP_SECONDS);
        // Then it goes, south, still turning the rest of the way.
        expect(b.turning).toBe(false);
        expect(PetBehaviorUtil.steer(b, STEP_SECONDS).z).toBeGreaterThan(0);
        expect(PetBehaviorUtil.getShownState(b).facing).toBeUndefined();
        expect(Math.abs(180 - b.facing)).toBeLessThanOrEqual(PET_MAX_DEGREES_OFF_WAY);
    });

    // The most dependent, east of its owner, as far off as it sees them from and a little off the grid's points, about to
    // go up to them: to hug them, by a draw held low (see HUGS).
    const HUGGER_OFF = {x: VOXEL_CELL_SIZE * Math.floor((PET_AFFECTION_SIGHT - 0.38) / VOXEL_CELL_SIZE) + 0.37, z: 0.11};
    function hugger(): PetBehavior
    {
        const b = behave(identity("Rex", {dependence: TOP_LEVEL}), {}, "an-owner",
            {x: OWNER_SPOT.x + HUGGER_OFF.x, y: 0, z: OWNER_SPOT.z + HUGGER_OFF.z});
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextPersonRemarkAt = Infinity;
        b.nextAffectionAt = Date.now();
        return b;
    }
    // Whether such a pet sees its owner from there, has a way to go to hug them, and may make what it goes up to them
    // for a hug.
    const HUGS = PET_HUG_SHARE_BY_DEPENDENCE[TOP_LEVEL] > 0 && Math.hypot(HUGGER_OFF.x, HUGGER_OFF.z) <= PET_AFFECTION_SIGHT
        && HUGGER_OFF.x > PET_HUG_DISTANCE + PET_APPROACH_SLACK;

    // Where a pet standing at one place stops on its way up to someone at another to hug them: a little way off them, on
    // the line from them to it.
    function approachPoint(from: Vec3, to: Vec3): Vec3
    {
        const distance = Math.hypot(from.x - to.x, from.z - to.z);
        return {x: to.x + (from.x - to.x) / distance * PET_HUG_DISTANCE, y: to.y,
            z: to.z + (from.z - to.z) / distance * PET_HUG_DISTANCE};
    }

    it.skipIf(!HUGS)("goes to hug someone straight at a little way off where they are now, wherever they walk, never "
        + "turning away from them", async () => {
        const owner = await join("an-owner");
        const b = hugger();
        let setOff = false;
        for (let beat = 0; beat < 150 && b.pressUntil == 0; ++beat)
        {
            // Its owner strolls north, across its way.
            moveTo(owner, {x: OWNER_SPOT.x, y: STANDING_Y, z: OWNER_SPOT.z - 0.1 * beat});
            const ownerAt = surroundings().people.find(person => person.userID == "an-owner")!.at;
            const from = {...b.at};
            holdDraw(0, () => liveMoving(b, 0.2));
            expect(b.action).toBe(A.Hug);
            if (b.pressUntil > 0)
                break;
            const to = approachPoint(from, ownerAt);
            // (Short of it by less than a beat's walk, it gets there within the beat, to hug them from the next.)
            if (b.path.length == 0)
                expect(Math.hypot(b.at.x - to.x, b.at.z - to.z), `beat ${beat}`).toBeLessThanOrEqual(PET_APPROACH_SLACK);
            else
            {
                expect(b.path).toHaveLength(1);
                expect(b.path[0].x).toBeCloseTo(to.x, 6);
                expect(b.path[0].z).toBeCloseTo(to.z, 6);
            }
            setOff = setOff || Math.hypot(b.at.x - from.x, b.at.z - from.z) > 0;
            if (setOff)
                expect(b.turning, `beat ${beat}`).toBe(false);
        }
        expect(b.pressUntil).toBeGreaterThan(0);
    });

    // How far off it whoever it hugs then stands: well within how far off them it stops; farther than that, but no
    // farther than it lets them get; and farther still, short of where it gives them up.
    const HUG_CLOSE = 0.5 * PET_HUG_DISTANCE;
    const HUG_LEFT_BE = PET_HUG_DISTANCE + 0.5 * PET_AFFECTION_SLACK;
    const HUG_GONE_AFTER = 0.5 * (PET_HUG_DISTANCE + PET_AFFECTION_SLACK + PET_AFFECTION_BREAK_DISTANCE);

    it.skipIf(!HUGS || PET_HUG_DISTANCE + PET_AFFECTION_SLACK >= PET_AFFECTION_BREAK_DISTANCE)(
        `hugging someone, stops ${PET_HUG_DISTANCE} units off them, turned to them: where it stands as they come `
        + `nearer, making no room for them, and as they go, until they are ${PET_AFFECTION_SLACK} units farther off, `
        + "when it goes all the way up to them again", async () => {
        const owner = await join("an-owner");
        const b = hugger();
        const ownerFeet = (): Vec3 => surroundings().people.find(person => person.userID == "an-owner")!.at;
        const apart = () => Math.hypot(b.at.x - ownerFeet().x, b.at.z - ownerFeet().z);
        const offFacing = () => Math.abs(NpcFacingUtil.getTurn(b.facing,
            NpcFacingUtil.getDegrees({x: ownerFeet().x - b.at.x, y: 0, z: ownerFeet().z - b.at.z})));
        const expectStopped = () => {
            expect(apart()).toBeGreaterThanOrEqual(PET_HUG_DISTANCE - 0.01);
            expect(apart()).toBeLessThanOrEqual(PET_HUG_DISTANCE + PET_APPROACH_SLACK);
            expect(b.path).toEqual([]);
        };
        // They go to so far off it, on the side they are on.
        const standOff = (distance: number): void => moveTo(owner, {x: b.at.x - distance, y: STANDING_Y, z: b.at.z});
        let nearest = Infinity;
        for (let beat = 0; beat < 150 && b.pressUntil == 0; ++beat)
        {
            holdDraw(0, () => liveMoving(b, 0.2));
            nearest = Math.min(nearest, apart());
        }
        expect(b.action).toBe(A.Hug);
        expect(b.pressUntil).toBeGreaterThan(0);
        // Long enough for all it does here.
        b.pressUntil = Date.now() + 60_000;
        liveMoving(b, 1);
        expect(nearest).toBeGreaterThanOrEqual(PET_HUG_DISTANCE - 0.01);
        expectStopped();
        expect(offFacing()).toBeLessThan(5);

        // They step up to it, and then off it, no farther than it lets them get: it stays where it stands, facing them
        // still.
        const stood = {...b.at};
        for (const off of [HUG_CLOSE, HUG_LEFT_BE])
        {
            standOff(off);
            for (let beat = 0; beat < 15; ++beat)
            {
                liveMoving(b, 0.2);
                expect([b.at, b.path, b.backingOff], `${off} off, beat ${beat}`).toEqual([stood, [], false]);
                expect(offFacing(), `${off} off, beat ${beat}`).toBeLessThan(10);
            }
        }

        // Farther off than that, it goes after them, all the way up to them.
        standOff(HUG_GONE_AFTER);
        for (let beat = 0; beat < 150 && (b.path.length > 0 || apart() > PET_HUG_DISTANCE + PET_APPROACH_SLACK); ++beat)
            liveMoving(b, 0.2);
        expect(b.action).toBe(A.Hug);
        expectStopped();
    });

    it("comes up to someone no nearer than lets the upper half of its screen show in their first-person view, looking "
        + "level, over the chat bar along the bottom of a desktop window", () => {
        // The chat bar's height (see Chat) over a desktop window's.
        const CHAT_BAR_SHARE = 64 / 800;
        const eye = 0.5 * PLAYER_HEIGHT + PLAYER_EYE_HEIGHT;
        const screenHeight = PetCompositionConstants.screenSize.y * PET_DEFAULT_WIDTH_SCALE;
        const screenMiddle = PET_BODY_HEIGHT - PetCompositionConstants.screenTop - 0.5 * screenHeight;
        // (At the nearest it stops, from their eye to the face of its screen.)
        const toScreen = PET_APPROACH_DISTANCE - PET_APPROACH_SLACK - 0.5 * PET_BODY_WIDTH;
        const lowestSeen = eye - toScreen * Math.tan(0.5 * CAMERA_FOV_DEGREES * Math.PI / 180) * (1 - 2 * CHAT_BAR_SHARE);
        expect(lowestSeen).toBeLessThanOrEqual(screenMiddle);
    });

    it(`called by its name, comes up to whoever called it, ${PET_APPROACH_DISTANCE} units off them, and stands turned to them`, async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 6, y: STANDING_Y, z: PET_FLOOR.z + 0.3});
        const callerFeet = surroundings().people.find(person => person.userID == caller.user.id)!.at;
        const apart = (b: PetBehavior) => Math.hypot(b.at.x - callerFeet.x, b.at.z - callerFeet.z);
        const b = behave(identity("Rex"));
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = Infinity;
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "Rex!");
        let nearest = Infinity;
        for (let beat = 0; beat < 50 && (b.stayUntil == 0 || b.path.length > 0); ++beat)
        {
            liveMoving(b, 0.2);
            nearest = Math.min(nearest, apart(b));
        }
        expect(b.action).toBe(A.Come);
        expect(b.stayUntil).toBeGreaterThan(0);
        expect(nearest).toBeGreaterThanOrEqual(PET_APPROACH_DISTANCE - 0.01);
        expect(apart(b)).toBeLessThanOrEqual(PET_APPROACH_DISTANCE + PET_APPROACH_SLACK);
        liveMoving(b, 1);
        expect(b.action).toBe(A.Come);
        expect(Math.abs(NpcFacingUtil.getTurn(b.facing,
            NpcFacingUtil.getDegrees({x: callerFeet.x - b.at.x, y: 0, z: callerFeet.z - b.at.z})))).toBeLessThan(5);
    });

    // (A wall a cell thick stands between where it stops to hug them and where it sets off from, a cell clear of it.)
    it.skipIf(!HUGS || HUGGER_OFF.x < PET_HUG_DISTANCE + 3 * VOXEL_CELL_SIZE)("goes round a wall between it and whoever "
        + "it hugs, setting off from where it stands, never through it", async () => {
        const voxels = getRoom().voxelGrid.voxels;
        const wallCol = VoxelQueryUtil.getVoxelColFromWorldX(OWNER_SPOT.x + PET_HUG_DISTANCE + VOXEL_CELL_SIZE);
        for (let row = VoxelQueryUtil.getVoxelRowFromWorldZ(OWNER_SPOT.z - 3.5);
            row <= VoxelQueryUtil.getVoxelRowFromWorldZ(OWNER_SPOT.z + 4); ++row)
        {
            for (let layer = 0; layer < STOREY_FLOOR_COLLISION_LAYER; ++layer)
                VoxelQueryUtil.getVoxel(voxels, row, wallCol)!.blockLayerMask |= 1 << layer;
        }
        await join("an-owner");
        const b = hugger();
        b.facing = 270;
        holdDraw(0, () => live(b, 0.2));
        expect(b.action).toBe(A.Hug);
        // Off for the wall's end, straight to the farthest point of its way it can walk straight to, not first to the
        // point of the grid nearest it.
        expect(b.path.length).toBeGreaterThan(1);
        expect(Math.hypot(b.path[0].x - b.at.x, b.path[0].z - b.at.z)).toBeGreaterThan(VOXEL_CELL_SIZE);
        for (let beat = 0; beat < 150 && b.pressUntil == 0; ++beat)
        {
            const from = {...b.at};
            liveMoving(b, 0.2);
            expect(VoxelQueryUtil.isLineClear(voxels, {...from, y: 0.25}, {...b.at, y: 0.25}), `beat ${beat}`).toBe(true);
        }
        expect(b.pressUntil).toBeGreaterThan(0);
    });

    it.skipIf(!CAN_FLEE)("sets off on any way from where it stands, never back to the point of the grid nearest it first", () => {
        // A little east of a point of the grid, frightened by something west of it, it flees east.
        const b = behave(identity(), {horror: FLEEING_HORROR}, "an-owner", {x: PET_FLOOR.x + 0.2, y: 0, z: PET_FLOOR.z});
        frighten(b, -0.1 * PET_FRIGHT_RADIUS_BY_BRAVERY[MIDDLE_LEVEL], SLIGHT_FRIGHT);
        takeIn(b);
        expect(b.action).toBe(A.Flee);
        expect(b.path[0].x).toBeGreaterThan(b.at.x);
    });

    it("is told to its room a stretch at a time: none while it stands turning, then as far as the next corner it turns at", () => {
        const standing = (feet: Vec3) => PetBodyUtil.getStandingPos(feet);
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

    it("is told to its room going as fast as it goes, and told again at once as its battery runs out or is charged", () => {
        const standing = (feet: Vec3) => PetBodyUtil.getStandingPos(feet);
        const north = {x: PET_FLOOR.x, y: 0, z: PET_FLOOR.z - 2};
        // It faces north, its way.
        const b = behave();
        b.path = [north];
        b.speed = 1;
        ++b.pathRevision;
        const sync = PetPathSyncUtil.create(standing(b.at));
        expect(PetBehaviorUtil.steer(b, 1).z).toBeCloseTo(-1, 9);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toEqual([{pos: standing(north), speed: 1}]);

        // Out of battery on its way, it goes on along it at about its share of that speed, which its room is told at
        // once, and plays as fast, the speed coming through the signal as it was told.
        b.needs.energy = 0;
        const slow = PetBehaviorUtil.getSpeed(b);
        expect(Math.abs(slow - PET_POWERLESS_PACE)).toBeLessThanOrEqual(PATH_SPEED_STEP / 2);
        expect(PetBehaviorUtil.steer(b, 1).z).toBeCloseTo(-slow, 9);
        const told = PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))!;
        expect(told).toEqual([{pos: standing(north), speed: slow}]);
        const bufferState = EncodingUtil.startEncoding();
        new SetObjectPathSignal(HUB_ID, b.objectId, told).encode(bufferState);
        const received = SetObjectPathSignal.decode(new BufferState(new Uint8Array(EncodingUtil.endEncoding(bufferState))));
        expect((received as SetObjectPathSignal).waypoints[0].speed).toBe(slow);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toBeUndefined();

        PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Battery);
        expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toEqual([{pos: standing(north), speed: 1}]);
    });

    describe("its body, where physics has it off its way", () => {
        const standing = (feet: Vec3) => PetBodyUtil.getStandingPos(feet);
        const BEAT = 0.2, STEP = 0.05;
        // A beat of its body's steps, each leaving it at one of the places given, with the room playing on meanwhile:
        // where that leaves it.
        function step(sync: ReturnType<typeof PetPathSyncUtil.create>, places: Vec3[]): Vec3
        {
            for (const place of places)
            {
                PetPathSyncUtil.trace(sync, place, STEP);
                PetPathSyncUtil.advance(sync, STEP);
            }
            return places[places.length - 1];
        }

        it("is told to its room as where it has been: there in a beat at first, then point by point, as fast as it went", () => {
            const b = behave();
            const start = standing(b.at);
            const up = (height: number) => ({...start, y: start.y + height});
            const sync = PetPathSyncUtil.create(start);
            expect(PetPathSyncUtil.takeWaypoints(sync, b, start)).toBeUndefined();

            // Something throws it up: at first the room is told only where that has left it, to bring it there in the
            // beat's time, and to turn it nowhere for that.
            let at = step(sync, [up(0.2), up(0.5), up(0.9), up(1.2)]);
            let told = PetPathSyncUtil.takeWaypoints(sync, b, at)!;
            expect(told.map(waypoint => waypoint.pos)).toEqual([up(1.2)]);
            expect(told[0].carried).toBe(true);
            expect(told[0].speed).toBeCloseTo(1.2 / BEAT, 6);

            // From then on every place its body was at, each reached as fast as its body got there: up a little more,
            // and down again past where the room had it a beat before.
            at = step(sync, [up(1.3), up(1.2), up(0.9), up(0.6)]);
            told = PetPathSyncUtil.takeWaypoints(sync, b, at)!;
            expect(told.map(waypoint => waypoint.pos)).toEqual([up(1.3), up(1.2), up(0.9), up(0.6)]);
            expect(told.every(waypoint => waypoint.carried)).toBe(true);
            [0.1, 0.1, 0.3, 0.3].forEach((rise, i) => expect(told[i].speed).toBeCloseTo(rise / STEP, 6));

            // A beat on, the room has it where its body was then; and lying still there, nothing more is told of it.
            at = step(sync, [at, at, at, at]);
            expect(Math.abs(sync.shownAt.y - at.y)).toBeLessThan(1e-6);
            expect(PetPathSyncUtil.takeWaypoints(sync, b, at)).toBeUndefined();
            at = step(sync, [at, at, at, at]);
            expect(PetPathSyncUtil.takeWaypoints(sync, b, at)).toBeUndefined();
        });

        it("going its way by itself is none of that, however fast; held up on it, it is, and then goes on from there", () => {
            const b = behave();
            b.facing = 90;
            const end = {x: PET_FLOOR.x + 12, y: 0, z: PET_FLOOR.z};
            b.path = [end];
            b.speed = 4.5;
            ++b.pathRevision;
            const sync = PetPathSyncUtil.create(standing(b.at));
            PetBehaviorUtil.steer(b, 0.001);
            expect(PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))).toEqual([{pos: standing(end), speed: 4.5}]);

            // Each beat takes it far more than it may be off its way, along it.
            const walk = () => {
                const places: Vec3[] = [];
                for (let i = 0; i < BEAT / STEP; ++i)
                {
                    b.at = {...b.at, x: b.at.x + b.speed * STEP};
                    places.push(standing(b.at));
                }
                return step(sync, places);
            };
            for (let beat = 0; beat < 5; ++beat)
                expect(PetPathSyncUtil.takeWaypoints(sync, b, walk())).toBeUndefined();

            // Something holds it up where it is, while the room has it go on: a beat behind is no matter, two are.
            const held = standing(b.at);
            step(sync, [held, held, held, held]);
            expect(PetPathSyncUtil.takeWaypoints(sync, b, held)).toBeUndefined();
            step(sync, [held, held, held, held]);
            const told = PetPathSyncUtil.takeWaypoints(sync, b, held)!;
            expect(told.map(waypoint => waypoint.pos)).toEqual([held, standing(end)]);
            expect(told.map(waypoint => waypoint.carried)).toEqual([true, undefined]);
            // Back to where it is in a beat, at no rush, and then on along its way as fast as it goes.
            expect(told[0].speed).toBeCloseTo(2 * b.speed, 6);
            expect(told[1].speed).toBe(b.speed);

            // Let go, it goes on by itself, the room a beat behind it on the same way: nothing more to tell.
            for (let beat = 0; beat < 3; ++beat)
                expect(PetPathSyncUtil.takeWaypoints(sync, b, walk())).toBeUndefined();
        });

        it("on a way that climbs, is played at the pace it keeps across the floor", () => {
            const b = behave();
            b.facing = 90;
            const foot = {x: PET_FLOOR.x + 2, y: 0, z: PET_FLOOR.z};
            const top = {x: PET_FLOOR.x + 2.5, y: PET_CLIMB_LAYERS * COLLISION_LAYER_HEIGHT, z: PET_FLOOR.z};
            b.path = [foot, top];
            b.speed = 1;
            ++b.pathRevision;
            const sync = PetPathSyncUtil.create(standing(b.at));
            PetBehaviorUtil.steer(b, 0.001);
            const told = PetPathSyncUtil.takeWaypoints(sync, b, standing(b.at))!;
            expect(told.map(waypoint => waypoint.pos)).toEqual([standing(foot), standing(top)]);
            expect(told[0].speed).toBe(1);
            expect(told[1].speed).toBeCloseTo(Math.hypot(0.5, top.y) / 0.5, 6);
        });

        it("falling, is told coming down at once on a way just set, which starts on the floor it comes down on; on the way "
            + "it was on, it may yet land on a floor between, and is told across first", () => {
            const b = behave();
            const floor = standing(b.at);
            const end = standing({...b.at, x: b.at.x + 3});
            // Its body falls from as high as a body falls in a few steps of its trail, the room still having it up there.
            const top = {...floor, y: floor.y + 8 * GRAVITY_SPEED * TRAIL_STEP_SECONDS};
            const sync = PetPathSyncUtil.create(top);
            const fall = (from: number, to: number) => {
                for (let i = from; i <= to; ++i)
                {
                    PetPathSyncUtil.trace(sync, {...top, y: top.y - i * GRAVITY_SPEED * TRAIL_STEP_SECONDS}, TRAIL_STEP_SECONDS);
                    PetPathSyncUtil.advance(sync, TRAIL_STEP_SECONDS);
                }
                return {...top, y: top.y - to * GRAVITY_SPEED * TRAIL_STEP_SECONDS};
            };
            let at = fall(1, 2);
            b.path = [{...b.at, x: b.at.x + 3}];
            b.speed = 1;
            ++b.pathRevision;
            const told = PetPathSyncUtil.takeWaypoints(sync, b, at)!.filter(waypoint => !waypoint.carried);
            // Down to its floor, walking on only as far as it does in the time a body takes to fall that far; then on.
            expect(told.map(waypoint => waypoint.pos.y)).toEqual([floor.y, floor.y]);
            expect(Math.hypot(told[0].pos.x - at.x, told[0].pos.z - at.z))
                .toBeCloseTo(b.speed * (at.y - floor.y) / GRAVITY_SPEED, 6);
            expect(told[1]).toEqual({pos: end, speed: b.speed});

            // Told the same way again as it falls on, at another speed.
            at = fall(3, 4);
            b.speed = 2;
            const retold = PetPathSyncUtil.takeWaypoints(sync, b, at)!.filter(waypoint => !waypoint.carried);
            expect(retold[0].pos.y).toBe(at.y);
        });

        it("has it turned toward the next place it goes to by itself, and nowhere for a place it is carried to", () => {
            const from = standing(PET_FLOOR);
            const thrown = {pos: {...from, y: from.y + 1, z: from.z + 1}, speed: 6, carried: true};
            const east = {pos: {...from, x: from.x + 3}, speed: 1};
            expect(PetPathSyncUtil.follow([thrown], 0, {...from}, 0.01).facing).toBeUndefined();
            expect(PetPathSyncUtil.follow([thrown, east], 0, {...from}, 0.01).facing).toBe(90);
            expect(PetPathSyncUtil.follow([east], 0, {...from}, 0.01).facing).toBe(90);
            // It gets where it is carried all the same.
            const pos = {...from};
            expect(PetPathSyncUtil.follow([thrown], 0, pos, 10).next).toBe(1);
            expect(pos).toEqual(thrown.pos);
        });
    });

    it("stays turned to whoever it has a word for, wherever they go, and then keeps quiet a while", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const b = behave(identity("Rex", {sociability: 0}), {}, owner.user.id);
        b.nextPersonRemarkAt = 0;
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = Infinity;
        PetBehaviorUtil.update(b, surroundings(), 0.2);
        expect(b.action).toBe(A.PersonRemark);
        expect(b.standFacing).toBe(90);
        moveTo(owner, {x: PET_FLOOR.x, y: STANDING_Y, z: PET_FLOOR.z + 2});
        live(b, 0.2);
        expect(b.action).toBe(A.PersonRemark);
        expect(b.standFacing).toBe(180);

        // Its word said, it has no other for a good while, though one is due.
        live(b, PetBehaviorUtil.getReadTime(b.saying) / 1000);
        expect(b.action).toBe(A.Idle);
        expect(b.quietUntil).toBeGreaterThan(Date.now());
        b.nextPersonRemarkAt = 0;
        live(b, 1);
        expect(b.action).toBe(A.Idle);
        vi.setSystemTime(b.quietUntil);
        live(b, 0.2);
        expect(b.action).toBe(A.PersonRemark);
    });

    // An answer, how long it takes to read, and how long it is up (see PetBehaviorUtil's speak).
    const ANSWER = "Hello there!";
    const ANSWER_READ_MS = PetBehaviorUtil.getReadTime(ANSWER);
    const ANSWER_UP_MS = Math.max(BUBBLE_READS * ANSWER_READ_MS, PLAYER_MESSAGE_EXPIRATION_MS);

    it("spoken to, turns to them a moment later, says its answer once it has one, and stays turned to them a while", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        const b = behave();
        PetBehaviorUtil.attend(b, surroundings(), speakerObjectId);
        PetBehaviorUtil.update(b, surroundings(), 0.2);
        expect(b.action).not.toBe(A.Chat);
        live(b, REACTION_SECONDS);
        expect(b.action).toBe(A.Chat);
        expect(b.targetId).toBe(speakerObjectId);
        expect(b.standFacing).toBe(90);
        expect(b.path).toEqual([]);

        // Its answer is shown as one, to whoever it answers.
        PetBehaviorUtil.answer(b, surroundings(), speakerObjectId, {text: ANSWER, mood: 1});
        expect(live(b, 0.2)).toEqual([{text: ANSWER, tone: PetSpeechToneEnumMap.Answer}]);
        const said = Date.now();
        expect(PetBehaviorUtil.getShownState(b).targetId).toBe(speakerObjectId);
        expect(b.expression).toBe(FaceExpressionEnumMap.Happy);
        // (A romp for joy it may go on after a glad talk is another matter: see below.)
        b.gleeUntil = 0;
        moveTo(speaker, {x: PET_FLOOR.x, y: STANDING_Y, z: PET_FLOOR.z + 2});
        live(b, 0.2);
        expect(b.standFacing).toBe(180);
        // Left alone, it stays so a while after its answer has been read, and then goes back to its own doings.
        live(b, (said + ANSWER_READ_MS + CHAT_STAY_MS - Date.now()) / 1000 - 0.2);
        expect(b.action).toBe(A.Chat);
        live(b, 0.2);
        expect(b.action).not.toBe(A.Chat);

        // An answer that comes before it has turned to them is said once it has.
        const quick = behave();
        PetBehaviorUtil.answer(quick, surroundings(), speakerObjectId, {text: "Hi.", mood: 0});
        expect(quick.saying).toBe("");
        expect(live(quick, REACTION_SECONDS)).toContainEqual({text: "Hi.", tone: PetSpeechToneEnumMap.Answer});
        expect(quick.action).toBe(A.Chat);

        // Out of battery, nothing reaches it.
        const flat = behave(identity(), {energy: 0});
        PetBehaviorUtil.attend(flat, surroundings(), speakerObjectId);
        expect(flat.heard).toBeUndefined();
    });

    // (Two beats: the one its talk ends in, and one to turn in.)
    it.skipIf(ANSWER_UP_MS < ANSWER_READ_MS + CHAT_STAY_MS + 400)("its answer still up once it is back to its own doings, "
        + "stays turned to whoever it answered, wherever they go", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        const b = behave();
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = Infinity;
        b.nextRompAt = b.nextPlayAt = Infinity;
        PetBehaviorUtil.attend(b, surroundings(), speakerObjectId);
        live(b, REACTION_SECONDS);
        PetBehaviorUtil.answer(b, surroundings(), speakerObjectId, {text: ANSWER, mood: 0});
        expect(live(b, 0.2)).toEqual([{text: ANSWER, tone: PetSpeechToneEnumMap.Answer}]);
        live(b, (ANSWER_READ_MS + CHAT_STAY_MS) / 1000);
        expect(b.action).not.toBe(A.Chat);
        expect(b.saying).toBe(ANSWER);
        moveTo(speaker, {x: PET_FLOOR.x - 2, y: STANDING_Y, z: PET_FLOOR.z});
        live(b, 0.2);
        expect(b.standFacing).toBe(270);
        expect(PetBehaviorUtil.getShownState(b).facing).toBe(270);
    });

    it.skipIf(SLEEP_AT > 1)("asleep, wakes to answer whoever speaks to it, and shows it was woken while they talk", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        const asleep = behave(identity(), {fatigue: 1});
        live(asleep, 0.4);
        expect(asleep.action).toBe(A.Sleep);
        PetBehaviorUtil.attend(asleep, surroundings(), speakerObjectId);
        live(asleep, REACTION_SECONDS);
        expect(asleep.action).toBe(A.Chat);
        expect(asleep.targetId).toBe(speakerObjectId);
        expect(PetBehaviorUtil.getShownState(asleep).upset).toBe(PetUpsetEnumMap.Woken);
        PetBehaviorUtil.answer(asleep, surroundings(), speakerObjectId, {text: "Mm, hello.", mood: 0});
        expect(live(asleep, 0.2)).toEqual([{text: "Mm, hello.", tone: PetSpeechToneEnumMap.Answer}]);
        expect(asleep.action).toBe(A.Chat);
    });

    it("typed a line, stands turned to them from its next beat, wherever it was going, and stays so for as long as it "
        + "is told again, then waits on for its answer once they say it", async () => {
        const typist = await join("a-typist", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const typistObjectId = harness.getPlayerObject(typist.user.id)!.objectId;
        const TYPING_WAIT_SECONDS = PET_TYPING_WAIT_MS / 1000;
        // On a stroll as they begin.
        const b = behave();
        b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt = Infinity;
        b.nextWanderAt = Date.now();
        holdDraw(0.5, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
        expect(b.action).toBe(A.Wander);
        expect(b.path.length).toBeGreaterThan(0);
        b.nextWanderAt = Infinity;
        PetBehaviorUtil.waitFor(b, surroundings(), typistObjectId);
        live(b, 0.2);
        expect(b.action).toBe(A.Chat);
        expect(b.targetId).toBe(typistObjectId);
        expect(b.standFacing).toBe(90);
        expect(b.path).toEqual([]);
        // Told again every second, as long as they type, it stands on, turned to them wherever they go.
        for (let second = 0; second < 3 * TYPING_WAIT_SECONDS; ++second)
        {
            PetBehaviorUtil.waitFor(b, surroundings(), typistObjectId);
            live(b, 1);
            expect(b.action).toBe(A.Chat);
        }
        moveTo(typist, {x: PET_FLOOR.x, y: STANDING_Y, z: PET_FLOOR.z + 2});
        live(b, 0.2);
        expect(b.standFacing).toBe(180);
        // Their line said, it waits for its answer as long as for any.
        PetBehaviorUtil.attend(b, surroundings(), typistObjectId);
        expect(b.actionUntil).toBe(Date.now() + PET_ANSWER_WAIT_MS);
        PetBehaviorUtil.answer(b, surroundings(), typistObjectId, {text: "Hello there!", mood: 1});
        expect(live(b, 0.4)).toEqual([{text: "Hello there!", tone: PetSpeechToneEnumMap.Answer}]);

        // Told no more, it stands only a moment longer.
        const left = behave();
        left.nextWanderAt = Infinity;
        PetBehaviorUtil.waitFor(left, surroundings(), typistObjectId);
        live(left, 0.2);
        expect(left.action).toBe(A.Chat);
        live(left, TYPING_WAIT_SECONDS + 0.2);
        expect(left.action).not.toBe(A.Chat);

        // A line said before it has turned to its typist is waited on as long as any, once it has; and a line begun
        // before it has turned to one said turns it from its next beat all the same.
        const quick = behave();
        PetBehaviorUtil.waitFor(quick, surroundings(), typistObjectId);
        PetBehaviorUtil.attend(quick, surroundings(), typistObjectId);
        live(quick, 0.2);
        expect(quick.action).toBe(A.Chat);
        expect(quick.actionUntil).toBe(Date.now() + PET_ANSWER_WAIT_MS);
        const typedOn = behave();
        PetBehaviorUtil.attend(typedOn, surroundings(), typistObjectId);
        PetBehaviorUtil.waitFor(typedOn, surroundings(), typistObjectId);
        live(typedOn, 0.2);
        expect(typedOn.action).toBe(A.Chat);
        expect(typedOn.actionUntil).toBe(Date.now() + PET_ANSWER_WAIT_MS);

        // It leaves nobody it is turned to already for someone typing, nor its way to them at their call; and out of
        // battery it hears nothing.
        const other = await join("a-speaker", {x: PET_FLOOR.x - 2, y: STANDING_Y, z: PET_FLOOR.z});
        const otherObjectId = harness.getPlayerObject(other.user.id)!.objectId;
        const taken = behave();
        PetBehaviorUtil.attend(taken, surroundings(), otherObjectId);
        PetBehaviorUtil.waitFor(taken, surroundings(), typistObjectId);
        live(taken, REACTION_SECONDS);
        expect(taken.targetId).toBe(otherObjectId);
        PetBehaviorUtil.waitFor(taken, surroundings(), typistObjectId);
        live(taken, REACTION_SECONDS);
        expect(taken.targetId).toBe(otherObjectId);
        expect(taken.heard).toBeUndefined();
        // (Nor does it stand turned to the other the longer for it.)
        const takenUntil = taken.actionUntil;
        vi.setSystemTime(takenUntil - 1000);
        PetBehaviorUtil.waitFor(taken, surroundings(), typistObjectId);
        expect(taken.actionUntil).toBe(takenUntil);
        const coming = behave(identity("Rex"));
        PetBehaviorUtil.hear(coming, surroundings(), typist.user.id, "Rex!");
        live(coming, REACTION_SECONDS);
        expect(coming.action).toBe(A.Come);
        PetBehaviorUtil.waitFor(coming, surroundings(), typistObjectId);
        live(coming, 0.4);
        expect(coming.action).toBe(A.Come);
        expect(coming.heard).toBeUndefined();
        const flat = behave(identity(), {energy: 0});
        PetBehaviorUtil.waitFor(flat, surroundings(), typistObjectId);
        expect(flat.heard).toBeUndefined();
    });

    it.skipIf(SLEEP_AT > 1)("asleep, sleeps on while someone types it a line", async () => {
        const typist = await join("a-typist", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const typistObjectId = harness.getPlayerObject(typist.user.id)!.objectId;
        const asleep = behave(identity(), {fatigue: 1});
        live(asleep, 0.4);
        PetBehaviorUtil.waitFor(asleep, surroundings(), typistObjectId);
        live(asleep, 0.4);
        expect(asleep.action).toBe(A.Sleep);
        expect(asleep.heard).toBeUndefined();
    });

    it.skipIf(PET_PANIC_START > 1)("in a panic, turns at once to whoever speaks to it, or types it a line, and stands "
        + "turned to them, scared, till its answer has been read, or for as long as they type; and then panics on", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        // Its horror is kept from fading, so that only the talk keeps it from its panic. What it said meanwhile.
        const panicking = (b: PetBehavior, seconds: number): string[] => {
            const said: string[] = [];
            for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 0.2)
            {
                b.needs.horror = 1;
                said.push(...live(b, 0.2).map(line => line.text));
            }
            return said;
        };
        const b = behave();
        panicking(b, 0.2);
        expect(b.action).toBe(A.Panic);
        PetBehaviorUtil.attend(b, surroundings(), speakerObjectId);
        panicking(b, 0.2);
        expect(b.action).toBe(A.Chat);
        expect(b.targetId).toBe(speakerObjectId);
        expect(b.path).toEqual([]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Scared);
        expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fright);
        // Its answer as late as it is ever waited for, it says it, and panics on only once that has been read.
        panicking(b, PET_ANSWER_WAIT_MS / 1000 - 0.4);
        expect(b.action).toBe(A.Chat);
        PetBehaviorUtil.answer(b, surroundings(), speakerObjectId, {text: "Help!", mood: -1});
        expect(panicking(b, 0.2)).toEqual(["Help!"]);
        while (Date.now() + 200 < b.sayingUntil)
        {
            panicking(b, 0.2);
            expect(b.action).toBe(A.Chat);
            expect(b.expression).toBe(FaceExpressionEnumMap.Scared);
            expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fright);
        }
        panicking(b, 0.2);
        expect(b.action).toBe(A.Panic);

        // Told again and again that someone types it a line, it stands turned to them as long as they type.
        const TELL_SECONDS = PET_TYPING_WAIT_MS / 2000;
        const typedTo = behave();
        panicking(typedTo, 0.2);
        expect(typedTo.action).toBe(A.Panic);
        for (let told = 0; told < 6; ++told)
        {
            PetBehaviorUtil.waitFor(typedTo, surroundings(), speakerObjectId);
            panicking(typedTo, TELL_SECONDS);
            expect(typedTo.action).toBe(A.Chat);
            expect(typedTo.targetId).toBe(speakerObjectId);
        }
        panicking(typedTo, PET_TYPING_WAIT_MS / 1000 + 0.2);
        expect(typedTo.action).toBe(A.Panic);
    });

    // (It must take in a fright while it waits for its answer.)
    it.skipIf(!CAN_FLEE || PET_START_MS[1] + 400 >= PET_ANSWER_WAIT_MS)("running from a fright, stops at once to answer "
        + "whoever speaks to it, scared, runs from no fright until its answer has been read, and then from the next", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        // Something just west of it, which frightens it enough to run, though not to panic.
        const frightened = (b: PetBehavior) => {
            b.needs.horror = FLEEING_HORROR;
            frighten(b, -0.1 * PET_FRIGHT_RADIUS_BY_BRAVERY[MIDDLE_LEVEL], SLIGHT_FRIGHT);
            takeIn(b);
        };
        const b = behave();
        frightened(b);
        expect(b.action).toBe(A.Flee);
        expect(b.path.length).toBeGreaterThan(0);
        PetBehaviorUtil.attend(b, surroundings(), speakerObjectId);
        live(b, 0.2);
        expect(b.action).toBe(A.Chat);
        expect(b.path).toEqual([]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Scared);
        expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fright);
        // Frightened again while it waits for its answer, it stays.
        frightened(b);
        live(b, 0.2);
        expect(b.action).toBe(A.Chat);
        expect(b.path).toEqual([]);
        PetBehaviorUtil.answer(b, surroundings(), speakerObjectId, {text: "Eek!", mood: -1});
        expect(live(b, 0.2).map(line => line.text)).toEqual(["Eek!"]);
        while (Date.now() + 200 < b.sayingUntil)
        {
            live(b, 0.2);
            expect(b.action).toBe(A.Chat);
            expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fright);
        }
        live(b, 0.2);
        frightened(b);
        expect(b.action).toBe(A.Flee);
    });

    it.skipIf(ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0))("in a fight, breaks off at once to answer whoever speaks to it, "
        + "still furious, and fights on once its answer has been read; set on meanwhile, it fights back or runs only then",
        async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x - 2, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        // A pet it hates, of whichever sign and id makes it so, right against it; and anger enough to set on it, kept from
        // fading.
        const one = identity("Grr", {sociability: 0, zodiac: 0});
        const foe = Array.from({length: 100}, (_, i) => `petB${String(i).padStart(4, "0")}`).flatMap(objectId =>
            Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => ({objectId, ownerUserID: "someone",
                identity: identity("Arf", {sociability: 0, zodiac}), at: {...PET_FLOOR, x: PET_FLOOR.x + PET_CHARGE_STOP_DISTANCE},
                shown: PetShownStateUtil.decode("")})))
            .find(pet => PetAffinityUtil.hates("petAAAA1", one.traits, pet.objectId, pet.identity.traits))!;
        expect(foe).toBeDefined();
        const withFoe = () => ({...surroundings(), pets: [foe]});
        const b = behave(one, {anger: 1}, "an-owner", PET_FLOOR, "petAAAA1");
        // (Angry all the while, and the draw by which it sets on its foe held low.)
        const fighting = (seconds: number): string[] => {
            const said: string[] = [];
            for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 0.2)
            {
                b.needs.anger = 1;
                vi.setSystemTime(Date.now() + 200);
                holdDraw(0, () => PetBehaviorUtil.update(b, withFoe(), 0.2));
                if (b.saying.length > 0 && said[said.length - 1] != b.saying)
                    said.push(b.saying);
            }
            return said;
        };
        fighting(0.2);
        expect(b.action).toBe(A.Attack);
        expect(b.targetId).toBe(foe.objectId);
        PetBehaviorUtil.attend(b, withFoe(), speakerObjectId);
        fighting(0.2);
        expect(b.action).toBe(A.Chat);
        expect(b.targetId).toBe(speakerObjectId);
        expect(b.path).toEqual([]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Angry);
        expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fight);
        fighting(PET_ANSWER_WAIT_MS / 1000 - 0.4);
        expect(b.action).toBe(A.Chat);
        PetBehaviorUtil.answer(b, withFoe(), speakerObjectId, {text: "Not now!", mood: -1});
        expect(fighting(0.2)).toEqual(["Not now!"]);
        while (Date.now() + 200 < b.sayingUntil)
        {
            fighting(0.2);
            expect(b.action).toBe(A.Chat);
            expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.Fight);
        }
        fighting(0.2);
        expect(b.action).toBe(A.Attack);
        expect(b.targetId).toBe(foe.objectId);

        // Set on by another pet while it talks, it shows it is in a fight, and reacts only once its answer has been read.
        const setOn = behave();
        const attacker = {objectId: "petAAAA3", ownerUserID: "someone", identity: identity("Grr"),
            at: {x: PET_FLOOR.x + 0.5 * PET_ATTACK_REACH, y: 0, z: PET_FLOOR.z},
            shown: {...PetShownStateUtil.decode(""), action: A.Attack, targetId: setOn.objectId}};
        const attacked = (seconds: number) => {
            for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 0.2)
            {
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(setOn, {...surroundings(), pets: [attacker]}, 0.2);
            }
        };
        PetBehaviorUtil.attend(setOn, surroundings(), speakerObjectId);
        live(setOn, REACTION_SECONDS);
        expect(setOn.action).toBe(A.Chat);
        attacked(START_SECONDS);
        expect(setOn.action).toBe(A.Chat);
        expect(PetBehaviorUtil.getShownState(setOn).upset).toBe(PetUpsetEnumMap.Fight);
        PetBehaviorUtil.answer(setOn, surroundings(), speakerObjectId, {text: "Ow!", mood: -1});
        attacked(0.2);
        expect(setOn.saying).toBe("Ow!");
        while (Date.now() + 200 < setOn.sayingUntil)
        {
            attacked(0.2);
            expect(setOn.action).toBe(A.Chat);
        }
        attacked(0.2);
        expect([A.Attack, A.Flee]).toContain(setOn.action);
    });

    it("spoken to by its name, turns to them and answers where it stands, never going to them, whichever word comes first", async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 5, y: STANDING_Y, z: PET_FLOOR.z});
        const callerObjectId = harness.getPlayerObject(caller.user.id)!.objectId;
        const line = "Rex, how are you?";
        // Its owner's browser may hear the line before it is told the line is for the pet, or after; the server tells
        // itself the line's listener first.
        for (const first of ["line", "listener"])
        {
            const b = behave(identity("Rex"));
            b.nextWanderAt = Infinity;
            if (first == "line")
                PetBehaviorUtil.hear(b, surroundings(), caller.user.id, line);
            PetBehaviorUtil.attend(b, surroundings(), callerObjectId);
            if (first == "listener")
                PetBehaviorUtil.hear(b, surroundings(), caller.user.id, line);
            const said: string[] = [];
            for (let beat = 0; beat < (REACTION_SECONDS + 3) / 0.2; ++beat)
            {
                if (beat == Math.ceil(REACTION_SECONDS / 0.2))
                    PetBehaviorUtil.answer(b, surroundings(), callerObjectId, {text: "Never better!", mood: 1});
                for (const {text} of liveMoving(b, 0.2))
                {
                    if (said[said.length - 1] != text)
                        said.push(text);
                }
                expect(b.action, first).not.toBe(A.Come);
                expect(b.at, first).toEqual(PET_FLOOR);
            }
            expect(b.action, first).toBe(A.Chat);
            expect(said, first).toEqual(["Never better!"]);
        }

        // On its way to them already, at a line someone else answered, it stops where it is to answer them.
        const coming = behave(identity("Rex"));
        PetBehaviorUtil.hear(coming, surroundings(), caller.user.id, "Rex!");
        live(coming, REACTION_SECONDS);
        expect(coming.action).toBe(A.Come);
        PetBehaviorUtil.answer(coming, surroundings(), callerObjectId, {text: "Yes?", mood: 0});
        expect(live(coming, REACTION_SECONDS)).toContainEqual({text: "Yes?", tone: PetSpeechToneEnumMap.Answer});
        expect(coming.action).toBe(A.Chat);
        expect(coming.path).toEqual([]);
    });

    it("spoken to by its name from across the room, answers from there, turned to them a while", async () => {
        const caller = await join("a-caller", {x: PET_FLOOR.x + 15, y: STANDING_Y, z: PET_FLOOR.z});
        const callerObjectId = harness.getPlayerObject(caller.user.id)!.objectId;
        const b = behave(identity("Rex"));
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "Rex, how are you?");
        PetBehaviorUtil.attend(b, surroundings(), callerObjectId);
        live(b, REACTION_SECONDS + 2);
        expect(b.action).toBe(A.Chat);
        expect(b.standFacing).toBe(90);
        PetBehaviorUtil.answer(b, surroundings(), callerObjectId, {text: "Never better!", mood: 1});
        expect(live(b, 2)).toEqual([{text: "Never better!", tone: PetSpeechToneEnumMap.Answer}]);
        expect(b.action).toBe(A.Chat);
        expect(b.at).toEqual(PET_FLOOR);
    });

    it("dying, keeps close to its owner, or to what they look at while they edit (as close as it would watch them build "
        + "from), however little it depends on them", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        const ownerFeet = {x: OWNER_SPOT.x, y: 0, z: OWNER_SPOT.z};
        const dying = PET_DYING_HOURS / PET_HEALTH_HOURS - 0.01;
        // Back within its leash, give or take what it lets slip before it goes after them.
        const near = (at: Vec3, to: Vec3) => Math.hypot(at.x - to.x, at.z - to.z) <= PET_DYING_LEASH + 2;
        const start = {x: OWNER_SPOT.x + 7, y: 0, z: OWNER_SPOT.z};
        const quiet = (b: PetBehavior) => { b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = Infinity; };

        const b = behave(identity("Rex", {dependence: 0}), {health: dying}, owner.user.id, start);
        quiet(b);
        liveMoving(b, 40);
        expect(near(b.at, ownerFeet)).toBe(true);
        // Healthy, it would let them get farther.
        expect(PetBehaviorUtil.getLeash(b.identity.traits)).toBeGreaterThan(PET_DYING_LEASH + 2);

        const editLeash = PET_EDIT_VIEW_DISTANCE[1] + PET_LEASH_SLACK;
        const focus = {x: OWNER_SPOT.x + 12, y: 0, z: OWNER_SPOT.z};
        const c = behave(identity("Rex", {dependence: 0}), {health: dying}, owner.user.id, {...ownerFeet});
        quiet(c);
        liveMoving(c, 40, 0.2, focus);
        expect(Math.hypot(c.at.x - focus.x, c.at.z - focus.z)).toBeLessThanOrEqual(editLeash);
        expect(near(c.at, ownerFeet)).toBe(false);
    });

    // Where a stroll sets off for, from a place a unit from someone, over and over, each a pet's first: the farthest any
    // of its ends lies from them.
    function farthestWander(who: PetIdentity, ownerUserID: string, from: Vec3, person: Vec3): number
    {
        let farthest = 0;
        for (const draw of evenDraws(10))
        {
            const b = behave(who, {}, ownerUserID, from);
            b.nextWanderAt = 0;
            // Nothing else on its mind.
            b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt = Infinity;
            holdDraw(draw, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
            if (b.action != A.Wander || b.path.length == 0)
                continue;
            const end = b.path[b.path.length - 1];
            farthest = Math.max(farthest, Math.hypot(end.x - person.x, end.z - person.z));
        }
        return farthest;
    }

    it("keeps near anyone playing, its owner or not, the nearer the more it depends on people, a room's pet too; and goes "
        + "where it likes if it depends on them least, or with nobody playing", async () => {
        const stranger = await join("a-stranger", OWNER_SPOT);
        const feet = {x: OWNER_SPOT.x, y: 0, z: OWNER_SPOT.z};
        const from = {x: OWNER_SPOT.x + 1, y: 0, z: OWNER_SPOT.z};
        for (let dependence = 1; dependence < PET_TRAIT_LEVELS; ++dependence)
        {
            for (let curiosity = 0; curiosity < PET_TRAIT_LEVELS; ++curiosity)
            {
                const who = identity("Rex", {dependence, curiosity, sociability: 0});
                const farthest = farthestWander(who, "an-owner", from, feet);
                expect(farthest).toBeGreaterThan(0);
                expect(farthest).toBeLessThanOrEqual(PetBehaviorUtil.getLeash(who.traits) + 0.001);
            }
            expect(PET_LEASH_BY_DEPENDENCE[dependence]).toBeLessThan(PET_LEASH_BY_DEPENDENCE[dependence - 1]);
        }
        // One a room keeps, nobody's, keeps near them just the same.
        const kept = identity("Rex", {dependence: TOP_LEVEL, curiosity: 0, sociability: 0}, 1);
        expect(farthestWander(kept, "", from, feet)).toBeLessThanOrEqual(PetBehaviorUtil.getLeash(kept.traits) + 0.001);
        // The least dependent, farther than any leash.
        const free = identity("Rex", {dependence: 0, curiosity: TOP_LEVEL, sociability: 0});
        expect(PetBehaviorUtil.getLeash(free.traits)).toBe(Infinity);
        expect(farthestWander(free, "an-owner", from, feet)).toBeGreaterThan(PET_LEASH_BY_DEPENDENCE[MIDDLE_LEVEL]);

        // Nobody playing (in edit mode, with a page over the game, or away), it goes where it likes.
        const who = identity("Rex", {dependence: TOP_LEVEL, curiosity: TOP_LEVEL, sociability: 0});
        for (const activity of [SpeakerActivityEnumMap.Editing, SpeakerActivityEnumMap.Reading, SpeakerActivityEnumMap.Away])
        {
            setActivity(stranger, activity);
            expect(farthestWander(who, "an-owner", from, feet), activity).toBeGreaterThan(PetBehaviorUtil.getLeash(who.traits));
        }
    });

    it(`keeps to its owner ${PET_OWNER_PREFERENCE * 100}% of the time where others play too, and else to anyone, `
        + "never to a ghost, nor to anyone editing, reading or away", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x + 3, y: STANDING_Y, z: PET_FLOOR.z});
        const stranger = await join("a-stranger", {x: PET_FLOOR.x - 3, y: STANDING_Y, z: PET_FLOOR.z});
        await join("a-ghost", {x: PET_FLOOR.x, y: STANDING_Y, z: PET_FLOOR.z + 2}, {userType: UserTypeEnumMap.Admin,
            playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
        // Whom a pet keeps to at each of these draws.
        const keptTo = (draws: number[], who: PetIdentity = identity(), ownerUserID: string = owner.user.id) =>
            draws.map(draw => {
                const b = behave(who, {}, ownerUserID);
                holdDraw(draw, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
                return b.companion?.userID;
            });
        const draws = drawsAbout(PET_OWNER_PREFERENCE);
        expect(keptTo(draws)).toEqual(draws.map(draw => (draw < PET_OWNER_PREFERENCE) ? owner.user.id : stranger.user.id));
        // A pet a room keeps, nobody's, puts nobody first: whoever generated it no more than anyone else as near.
        expect(PetOwnerUtil.getOwnerUserID(petSignal(owner.user, "petAAAA1", identity("Rex", {}, 1), PET_FLOOR,
            SERVER_PET_TYPE_INDEX))).toBe("");
        expect(keptTo(drawsAbout(0.5), identity("Rex", {}, 1), "").sort())
            .toEqual([owner.user.id, owner.user.id, stranger.user.id, stranger.user.id].sort());

        for (const activity of [SpeakerActivityEnumMap.Editing, SpeakerActivityEnumMap.Reading, SpeakerActivityEnumMap.Away])
        {
            setActivity(owner, activity);
            expect(keptTo(draws), activity).toEqual(draws.map(() => stranger.user.id));
        }
        setActivity(owner, SpeakerActivityEnumMap.Typing);
        setActivity(stranger, SpeakerActivityEnumMap.Away);
        expect(keptTo(draws)).toEqual(draws.map(() => owner.user.id));
    });

    // How far off someone has got past the leash of the pet that keeps closest to people, and well past it; and how far
    // they then go all at once, to be past it again wherever within it the pet had got to.
    const PAST_LEASH = PET_LEASH_BY_DEPENDENCE[TOP_LEVEL] + PET_LEASH_SLACK;
    const WALKED_OFF = PAST_LEASH + 3;
    const FAR_OFF = 2 * PAST_LEASH + 1;

    // (The room holds them that far north of where the pet starts.)
    it.skipIf(!(FAR_OFF <= PET_FLOOR.z - 2))("goes after whoever it keeps to as they walk off, to somewhere within its "
        + "leash of them, at one pace however far off they are, and keeps near them once there", async () => {
        const stranger = await join("a-stranger", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const b = behave(identity("Rex", {dependence: TOP_LEVEL, curiosity: 0, sociability: 0}), {}, "an-owner");
        b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt = Infinity;
        liveMoving(b, 0.2);
        expect(b.companion?.userID).toBe(stranger.user.id);
        const leash = PetBehaviorUtil.getLeash(b.identity.traits);
        const apart = () => {
            const feet = surroundings().people.find(person => person.userID == stranger.user.id)!.at;
            return Math.hypot(b.at.x - feet.x, b.at.z - feet.z);
        };
        // They walk off east, a little past its leash, which it lets them get past by a little before it goes after them.
        for (let x = PET_FLOOR.x + 2; x <= PET_FLOOR.x + WALKED_OFF; x += 0.5)
        {
            moveTo(stranger, {x, y: STANDING_Y, z: PET_FLOOR.z});
            liveMoving(b, 0.2);
        }
        let following = 0;
        for (let beat = 0; beat < 60; ++beat)
        {
            liveMoving(b, 0.2);
            following = Math.max(following, (b.action == A.Wander && b.path.length > 0) ? b.speed : 0);
        }
        expect(apart()).toBeLessThanOrEqual(leash + PET_LEASH_SLACK);
        expect(following).toBeGreaterThan(0);
        // They are far off all at once, one way and then back: it goes after them as it did before, a while later the
        // longer the farther they are.
        evenDraws(8).forEach((draw, i) => {
            const to = {x: PET_FLOOR.x + WALKED_OFF, y: STANDING_Y, z: PET_FLOOR.z - (i % 2 == 0 ? FAR_OFF : 0)};
            moveTo(stranger, to);
            let farPace = 0;
            let end: Vec3 | undefined;
            for (let elapsed = 0; elapsed < REACTION_SECONDS + PET_FOLLOW_STAGGER_MS / 1000 + 0.4; elapsed += 0.2)
            {
                holdDraw(draw, () => liveMoving(b, 0.2));
                if (b.action != A.Wander || b.path.length == 0)
                    continue;
                farPace = Math.max(farPace, b.speed);
                end = b.path[b.path.length - 1];
            }
            expect(farPace).toBe(following);
            expect(Math.hypot(end!.x - to.x, end!.z - to.z)).toBeLessThanOrEqual(leash + 0.001);
            liveMoving(b, 15);
            expect(apart()).toBeLessThanOrEqual(leash + PET_LEASH_SLACK);
        });
    });

    // (The room holds them that far east of where the pet starts.)
    it.skipIf(!(PET_FLOOR.x + FAR_OFF <= 30))("on its way after whoever it keeps to, begins nothing of its own that is "
        + "due and turns to nothing built by it, until it is near them again", async () => {
        const stranger = await join("a-stranger", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const b = behave(identity("Rex", {dependence: TOP_LEVEL, curiosity: 0, sociability: 0}), {}, "an-owner");
        liveMoving(b, 0.2);
        expect(b.companion?.userID).toBe(stranger.user.id);
        moveTo(stranger, {x: PET_FLOOR.x + FAR_OFF, y: STANDING_Y, z: PET_FLOOR.z});
        const isOnItsWay = (): boolean => b.action == A.Wander && b.path.length > 0;
        for (let elapsed = 0; !isOnItsWay() && elapsed < REACTION_SECONDS + PET_FOLLOW_STAGGER_MS / 1000 + 0.4; elapsed += 0.2)
            liveMoving(b, 0.2);
        expect(isOnItsWay()).toBe(true);
        // All of its own due at every beat, and a block put down right by it by someone else.
        let beats = 0;
        for (; isOnItsWay() && beats < 300; ++beats)
        {
            b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
                = b.nextEmotionActAt = Date.now();
            b.quietUntil = 0;
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {...b.at}, "another");
            liveMoving(b, 0.2);
            expect(b.action).toBe(A.Wander);
        }
        expect(beats).toBeGreaterThan(1);
        expect(isOnItsWay()).toBe(false);
        // Near them, it stops; and turns to the next block put down by it.
        b.nextAffectionAt = Infinity;
        liveMoving(b, 0.2);
        expect(b.action).toBe(A.Idle);
        PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {...b.at}, "another");
        expect(b.action).toBe(A.Watch);
    });

    // Where something is built in these scenes: west of where the pet stands, on its floor, just within how far off a
    // pet notices a thing built from, or just beyond that; and the way a pet there turns to look at it.
    const BUILT: Vec3 = {x: PET_FLOOR.x - 0.999 * EDIT_NOTICE_DISTANCE, y: PET_FLOOR.y, z: PET_FLOOR.z};
    const BUILT_BEYOND: Vec3 = {...BUILT, x: PET_FLOOR.x - 1.001 * EDIT_NOTICE_DISTANCE};
    const TO_BUILT = NpcFacingUtil.getDegrees({x: -1, y: 0, z: 0});
    // A word to someone that takes a good while to read.
    const LONG_WORD = {text: "Rex! Look at me roll, all the way round the room and back again.", mood: 1};
    // Whether it is about to start at something.
    const isToStart = (b: PetBehavior): boolean => b.notices.some(notice => notice.kind == "start");
    // Whether the tables a pet is made by hold an entry for a level of dependence (the leash's is one of them).
    const isMade = (dependence: number): boolean => dependence >= 0 && dependence < PET_LEASH_BY_DEPENDENCE.length;
    // Someone by the pet, east or west of it: near enough for it to have a word for them or to go up to them, and within
    // the leash of the pet that keeps closest to people.
    const BY = 0.5 * Math.min(PERSON_REMARK_DISTANCE, PET_AFFECTION_SIGHT, ...PET_LEASH_BY_DEPENDENCE);
    const EAST_BY: Vec3 = {x: PET_FLOOR.x + BY, y: STANDING_Y, z: PET_FLOOR.z};
    const WEST_BY: Vec3 = {x: PET_FLOOR.x - BY, y: STANDING_Y, z: PET_FLOOR.z};

    // A pet that one of such a nature hates, itself at PET_FLOOR under the usual id: of whichever sign and id makes it
    // so, standing right against it; none where it hates no such pet.
    function foeOf(one: PetIdentity)
    {
        return Array.from({length: 100}, (_, i) => `petB${String(i).padStart(4, "0")}`).flatMap(objectId =>
            Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => ({objectId, ownerUserID: "someone",
                identity: identity("Arf", {sociability: 0, zodiac}),
                at: {...PET_FLOOR, x: PET_FLOOR.x + PET_CHARGE_STOP_DISTANCE}, shown: PetShownStateUtil.decode("")})))
            .find(pet => PetAffinityUtil.hates("petAAAA1", one.traits, pet.objectId, pet.identity.traits));
    }
    // A gruff pet, and one that depends on people most besides, each with a pet it hates.
    const GRUFF = identity("Grr", {sociability: 0, zodiac: 0});
    const GRUFF_FOE = foeOf(GRUFF);
    const CLINGING_GRUFF = identity("Grr", {sociability: 0, zodiac: 0, dependence: TOP_LEVEL});
    const CLINGING_GRUFF_FOE = foeOf(CLINGING_GRUFF);

    it("turns to watch whatever anyone does to the room near it, at once: whatever its nature, whoever they are and "
        + "whatever they did, with a start a moment later; but nothing done farther off than pets notice it from", () => {
        const kinds = Object.keys(PET_LINES.editRemarks) as (keyof typeof PET_LINES.editRemarks)[];
        for (let dependence = 0; dependence < PET_TRAIT_LEVELS && isMade(dependence); ++dependence)
        {
            for (const kind of kinds)
            {
                for (const byUserID of ["an-owner", "a-stranger"])
                {
                    const label = `dependence ${dependence}, ${kind} by ${byUserID}`;
                    const near = behave(identity("Rex", {dependence}));
                    PetBehaviorUtil.noticeEdit(near, surroundings(), kind, BUILT, byUserID);
                    expect([near.action, near.watch?.userID, near.standFacing, isToStart(near)], label)
                        .toEqual([A.Watch, byUserID, TO_BUILT, true]);
                    const far = behave(identity("Rex", {dependence}));
                    PetBehaviorUtil.noticeEdit(far, surroundings(), kind, BUILT_BEYOND, byUserID);
                    expect([far.action, far.standFacing, isToStart(far)], label).toEqual([A.Idle, undefined, false]);
                }
            }
        }
    });

    // (What someone builds stays known to a pet for as long as it would watch it.)
    it.skipIf(PET_EDIT_SITE_LAPSE_MS < PET_EDIT_REACTION_MS[1])("goes on watching what someone does near it until they "
        + "have done nothing that near it for a while, beginning nothing of its own that is due meanwhile, and then goes "
        + "back to that", async () => {
        // One that goes where it likes, and so keeps to nobody who builds; someone by it to go up to or have a word for,
        // both due all the while, and a stroll.
        await join("a-stranger", EAST_BY);
        const b = behave(identity("Rex", {dependence: 0}));
        b.nextWanderAt = b.nextPersonRemarkAt = b.nextAffectionAt = Date.now();
        const build = (at: Vec3): number => {
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", at, "a-builder");
            return Date.now();
        };
        // Watching still, up to the soonest it may have had enough of a thing built then.
        const watchOn = (built: number): void => {
            while (Date.now() + 200 < built + PET_EDIT_REACTION_MS[0])
            {
                live(b, 0.2);
                expect(b.action).toBe(A.Watch);
            }
        };
        watchOn(build(BUILT));
        // More built there starts that time anew; more built farther off does not.
        const last = build(BUILT);
        watchOn(last);
        build(BUILT_BEYOND);
        while (b.action == A.Watch && Date.now() < last + PET_EDIT_REACTION_MS[1])
            live(b, 0.2);
        expect([A.Hug, A.Follow]).toContain(b.action);
    });

    it.skipIf(SLEEP_AT > 1 || CRY_SADNESS > 1 || ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0) || !isMade(TOP_LEVEL)
        || GRUFF_FOE == undefined)(
        "leaves whatever it is at of its own to watch what someone builds near it: a word to someone, a stroll, its sleep, "
        + "a cry, a pet it has set on", async () => {
        const owner = await join("an-owner", EAST_BY);
        vi.spyOn(PetLineMap, "pickPersonRemark").mockReturnValue(LONG_WORD);
        const quiet = (needs: Partial<PetNeeds> = {}, who: PetIdentity = identity("Rex", {dependence: TOP_LEVEL})):
            PetBehavior => {
            const b = behave(who, needs, owner.user.id);
            keepToItself(b);
            return b;
        };
        const expectToWatch = (b: PetBehavior, s: PetSurroundings = surroundings()): void => {
            PetBehaviorUtil.noticeEdit(b, s, "blockAdded", BUILT, "a-builder");
            expect([b.action, b.path, b.standFacing, isToStart(b)]).toEqual([A.Watch, [], TO_BUILT, true]);
        };

        const talking = quiet();
        talking.nextPersonRemarkAt = Date.now();
        live(talking, 0.2);
        expect([talking.action, talking.saying]).toEqual([A.PersonRemark, LONG_WORD.text]);
        expectToWatch(talking);
        expect(talking.saying).toBe("");

        const strolling = quiet();
        strolling.nextWanderAt = Date.now();
        holdDraw(0.5, () => PetBehaviorUtil.update(strolling, surroundings(), 0.2));
        expect(strolling.action).toBe(A.Wander);
        expectToWatch(strolling);

        const asleep = quiet({fatigue: 1});
        live(asleep, 0.2);
        expect(asleep.action).toBe(A.Sleep);
        expectToWatch(asleep);

        const crying = quiet({sadness: 1});
        live(crying, 0.2);
        expect(crying.action).toBe(A.Cry);
        expectToWatch(crying);

        // (The draw by which it sets on its foe held low.)
        const foe = GRUFF_FOE!;
        const fighting = quiet({anger: 1}, GRUFF);
        holdDraw(0, () => PetBehaviorUtil.update(fighting, {...surroundings(), pets: [foe]}, 0.2));
        expect(fighting.action).toBe(A.Attack);
        expectToWatch(fighting, {...surroundings(), pets: [foe]});
    });

    it.skipIf(!CAN_FLEE || PET_PANIC_START >= 1 || !isMade(TOP_LEVEL))("leaves for it neither a fright it runs from or "
        + "panics at, nor a pet that has set on it, nor someone it hugs, follows or talks with; and over a fright, watches "
        + "the next thing they build", async () => {
        const owner = await join("an-owner", EAST_BY);
        const ownerObjectId = harness.getPlayerObject(owner.user.id)!.objectId;
        const quiet = (needs: Partial<PetNeeds> = {}): PetBehavior => {
            const b = behave(identity("Rex", {dependence: TOP_LEVEL}), needs, owner.user.id);
            keepToItself(b);
            return b;
        };
        // Something built near it, which it leaves be: at what it was at still, with no start to come.
        const expectToStay = (b: PetBehavior, action: number, s: PetSurroundings = surroundings()): void => {
            PetBehaviorUtil.noticeEdit(b, s, "blockAdded", BUILT, "a-builder");
            expect([b.action, b.watch, isToStart(b)]).toEqual([action, undefined, false]);
        };

        const panicking = quiet({horror: 1});
        PetBehaviorUtil.update(panicking, surroundings(), 0.001);
        expect(panicking.action).toBe(A.Panic);
        expectToStay(panicking, A.Panic);

        // (Set on a moment ago, and yet to fight back or run.)
        const setOn = quiet();
        const attacker = {objectId: "petAAAA3", ownerUserID: "someone", identity: identity("Grr"),
            at: {x: PET_FLOOR.x + 0.5 * PET_ATTACK_REACH, y: 0, z: PET_FLOOR.z},
            shown: {...PetShownStateUtil.decode(""), action: A.Attack, targetId: setOn.objectId}};
        PetBehaviorUtil.update(setOn, {...surroundings(), pets: [attacker]}, 0.001);
        expectToStay(setOn, A.Idle, {...surroundings(), pets: [attacker]});

        const share = PET_HUG_SHARE_BY_DEPENDENCE[TOP_LEVEL];
        for (const draw of drawsAbout(share))
        {
            const withThem = quiet();
            withThem.nextAffectionAt = Date.now();
            holdDraw(draw, () => live(withThem, 0.2));
            expect(withThem.action, `draw ${draw}`).toBe((draw < share) ? A.Hug : A.Follow);
            expectToStay(withThem, withThem.action);
        }

        const talking = quiet();
        PetBehaviorUtil.attend(talking, surroundings(), ownerObjectId);
        live(talking, REACTION_SECONDS);
        expect(talking.action).toBe(A.Chat);
        expectToStay(talking, A.Chat);

        // (Running from a fright, then over it.)
        const fleeing = quiet({horror: FLEEING_HORROR});
        PetBehaviorUtil.expose(fleeing, surroundings(), {...PET_FLOOR, x: PET_FLOOR.x + 1}, SLIGHT_FRIGHT);
        takeIn(fleeing);
        expect(fleeing.action).toBe(A.Flee);
        expectToStay(fleeing, A.Flee);
        fleeing.needs.horror = 0;
        vi.setSystemTime(Math.ceil(fleeing.actionUntil));
        PetBehaviorUtil.update(fleeing, surroundings(), 0);
        expect(fleeing.action).toBe(A.Idle);
        PetBehaviorUtil.noticeEdit(fleeing, surroundings(), "blockAdded", BUILT, "a-builder");
        expect([fleeing.action, fleeing.standFacing, isToStart(fleeing)]).toEqual([A.Watch, TO_BUILT, true]);
    });

    it("watching one person build, turns to what another builds only where that is the nearer to it", () => {
        const b = behave();
        const off = (share: number): Vec3 => ({...BUILT, x: PET_FLOOR.x + share * EDIT_NOTICE_DISTANCE});
        PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", off(-0.5), "a-builder");
        PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", off(0.75), "another");
        expect([b.action, b.watch?.userID, b.standFacing]).toEqual([A.Watch, "a-builder", TO_BUILT]);
        PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", off(0.25), "another");
        expect([b.action, b.watch?.userID, b.standFacing])
            .toEqual([A.Watch, "another", NpcFacingUtil.getDegrees({x: 1, y: 0, z: 0})]);
    });

    // Pets watching someone build already, as they show: so many.
    function petsWatching(builderObjectId: string, count: number): PetSighting[]
    {
        return Array.from({length: count}, (_, i) => ({objectId: `petB${String(i).padStart(4, "0")}`,
            ownerUserID: "someone", identity: identity("Arf"), at: {...PET_FLOOR, z: PET_FLOOR.z + 2 + i},
            shown: {...PetShownStateUtil.decode(""), action: A.Watch, targetId: builderObjectId}}));
    }

    it(`turns to watch nobody whom ${PET_MAX_EDIT_REACTORS} pets watch build already, though it does someone else who `
        + "builds by it; and gives up watching once as many others watch them, unless it was one of the first so many "
        + "of them by their ids", async () => {
        const builder = await join("a-builder", EAST_BY);
        const other = await join("another", WEST_BY);
        const full = petsWatching(harness.getPlayerObject(builder.user.id)!.objectId, PET_MAX_EDIT_REACTORS);
        // What one makes of a thing built by it, among those pets.
        const told = (pets: PetSighting[], byUserID: string): PetBehavior => {
            const b = behave();
            PetBehaviorUtil.noticeEdit(b, {...surroundings(), pets}, "blockAdded", BUILT, byUserID);
            return b;
        };
        expect(told(full.slice(1), builder.user.id).action).toBe(A.Watch);
        const refused = told(full, builder.user.id);
        expect([refused.action, refused.watch, isToStart(refused)]).toEqual([A.Idle, undefined, false]);
        const turned = told(full, other.user.id);
        expect([turned.action, turned.watch?.userID]).toEqual([A.Watch, other.user.id]);

        // Watching them, as that many more take to it: of a later id than all of them, it gives up; of an earlier one
        // than any, it goes on.
        for (const [ownId, stays] of [["petCCCC1", false], ["petAAAA1", true]] as const)
        {
            const b = behave(identity(), {}, "an-owner", PET_FLOOR, ownId);
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", BUILT, builder.user.id);
            expect(b.action).toBe(A.Watch);
            vi.setSystemTime(Date.now() + 200);
            PetBehaviorUtil.update(b, {...surroundings(), pets: full.slice(1)}, 0.2);
            expect(b.action, ownId).toBe(A.Watch);
            vi.setSystemTime(Date.now() + 200);
            PetBehaviorUtil.update(b, {...surroundings(), pets: full}, 0.2);
            expect(b.action == A.Watch, ownId).toBe(stays);
        }
    });

    it.skipIf(ATTACK_ANGER > 1 || !(ATTACK_CHANCE > 0) || CRY_SADNESS > 1 || !isMade(TOP_LEVEL)
        || CLINGING_GRUFF_FOE == undefined)("with "
        + "someone it hugs or follows, or watching someone build, begins no fight and has no cry until that is over, and at "
        + "a slight fright only starts", async () => {
        const owner = await join("an-owner", EAST_BY);
        const fierce = CLINGING_GRUFF;
        const foe = CLINGING_GRUFF_FOE!;
        const share = PET_HUG_SHARE_BY_DEPENDENCE[TOP_LEVEL];
        // Each of them begun at peace, with how long it lasts at the least and at the most.
        const scenes: {begin: (b: PetBehavior) => void, lasts: number[]}[] = [
            ...drawsAbout(share).map(draw => ({lasts: PET_AFFECTION_MS, begin: (b: PetBehavior): void => {
                b.nextAffectionAt = Date.now();
                holdDraw(draw, () => live(b, 0.2));
                expect(b.action, `draw ${draw}`).toBe((draw < share) ? A.Hug : A.Follow);
            }})),
            {lasts: PET_EDIT_REACTION_MS, begin: (b: PetBehavior): void => {
                PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", BUILT, "a-builder");
                expect(b.action).toBe(A.Watch);
            }}];
        for (const {begin, lasts} of scenes)
        {
            const begun = (): PetBehavior => {
                const b = behave(fierce, {}, owner.user.id);
                keepToItself(b);
                begin(b);
                return b;
            };
            // Furious and in tears, a pet it hates right by it: a beat of that.
            const b = begun();
            const action = b.action;
            const since = Date.now();
            const beat = (): void => {
                b.needs.anger = b.needs.sadness = 1;
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(b, {...surroundings(), pets: [foe]}, 0.2);
            };
            while (Date.now() + 200 < since + lasts[0])
            {
                beat();
                expect(b.action).toBe(action);
            }
            // Over, it turns on that pet (by the draw for that, held low).
            while (b.action == action && Date.now() < since + lasts[1])
                holdDraw(0, beat);
            holdDraw(0, beat);
            expect(b.action).toBe(A.Attack);

            const startled = begun();
            frighten(startled, -0.1 * PET_FRIGHT_RADIUS_BY_BRAVERY[MIDDLE_LEVEL], SLIGHT_FRIGHT);
            takeIn(startled);
            expect([startled.action, startled.expression]).toEqual([action, FaceExpressionEnumMap.Surprised]);
        }
    });

    it.skipIf(PetBehaviorUtil.getReadTime(LONG_WORD.text) <= PET_REACTION_MS[0] + 1000 || !(FAR_OFF <= PET_FLOOR.z - 2)
        || !isMade(TOP_LEVEL))("has a word of its own out before it goes after whoever it keeps to, who has got too far "
        + "off; and with that still to do, begins none", async () => {
        const owner = await join("an-owner", EAST_BY);
        await join("a-stranger", WEST_BY);
        vi.spyOn(PetLineMap, "pickPersonRemark").mockReturnValue(LONG_WORD);
        const farOff = {...EAST_BY, z: PET_FLOOR.z - FAR_OFF};
        const keeper = (): PetBehavior => {
            const b = behave(identity("Rex", {dependence: TOP_LEVEL}), {}, owner.user.id);
            keepToItself(b);
            // (Its owner, whom it keeps to before anyone, with the draw that chooses held low.)
            holdDraw(0, () => PetBehaviorUtil.update(b, surroundings(), 0));
            expect(b.companion?.userID).toBe(owner.user.id);
            return b;
        };
        // Whether it is on its way to somewhere within its leash of where they now are.
        const isAfterThem = (b: PetBehavior): boolean => {
            const end = b.path[b.path.length - 1];
            return b.action == A.Wander && end != undefined
                && Math.hypot(end.x - farOff.x, end.z - farOff.z) <= PetBehaviorUtil.getLeash(b.identity.traits) + 0.001;
        };

        const latest = (PET_REACTION_MS[1] + PET_FOLLOW_STAGGER_MS) / 1000 + 0.4;
        // (The draws held at which it takes that in soonest: well before its word has been read.)
        const talking = keeper();
        talking.nextPersonRemarkAt = Date.now();
        holdDraw(0, () => live(talking, 0.2));
        expect(talking.action).toBe(A.PersonRemark);
        const read = talking.actionUntil;
        moveTo(owner, farOff);
        while (Date.now() + 200 < read)
        {
            holdDraw(0, () => liveMoving(talking, 0.2));
            expect([talking.action, talking.path]).toEqual([A.PersonRemark, []]);
        }
        for (let elapsed = 0; elapsed < latest && !isAfterThem(talking); elapsed += 0.2)
            holdDraw(0, () => liveMoving(talking, 0.2));
        expect(isAfterThem(talking)).toBe(true);

        // (And latest: a word to the one still by it due all the while.)
        moveTo(owner, EAST_BY);
        const idle = keeper();
        moveTo(owner, farOff);
        idle.nextPersonRemarkAt = Date.now();
        const actions = new Set<number>();
        for (let elapsed = 0; elapsed < latest && !isAfterThem(idle); elapsed += 0.2)
        {
            holdDraw(0.999, () => liveMoving(idle, 0.2));
            actions.add(idle.action);
        }
        expect(isAfterThem(idle)).toBe(true);
        expect(actions.has(A.PersonRemark)).toBe(false);
    });

    // Its own doings, all but those a scene sets going, put off for good.
    function keepToItself(b: PetBehavior): void
    {
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
            = b.nextEmotionActAt = Infinity;
    }

    // Whether it is with someone it went up to: in a hug, or following them.
    const isWith = (b: PetBehavior): boolean => b.action == A.Hug || b.action == A.Follow;
    // A pet about to go up to someone, with nothing else of its own to do; and the draw at which it follows them, where
    // one of its nature may (see FOLLOWS).
    function affectionate(dependence: number = MIDDLE_LEVEL, ownerUserID: string = "an-owner"): PetBehavior
    {
        const b = behave(identity("Rex", {dependence}), {}, ownerUserID);
        keepToItself(b);
        b.nextAffectionAt = Date.now();
        return b;
    }
    const FOLLOW_DRAW = 0.999;
    const FOLLOWS = PET_HUG_SHARE_BY_DEPENDENCE[MIDDLE_LEVEL] <= FOLLOW_DRAW;
    // Someone as far east of the pet as it stops off whoever it hugs or follows, so that it is by them where it stands;
    // whom it sees.
    const IN_REACH = Math.min(PET_HUG_DISTANCE, PET_FOLLOW_DISTANCE);
    const EAST_IN_REACH: Vec3 = {x: PET_FLOOR.x + IN_REACH, y: STANDING_Y, z: PET_FLOOR.z};
    const SEES_IN_REACH = IN_REACH <= PET_AFFECTION_SIGHT;

    it("goes up to its owner where they are within its sight, and else to whoever plays nearest it on its floor; and "
        + "with nobody such, is as long in looking again as its nature has it from one time to the next", async () => {
        const upstairs = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;
        const spot = (east: number, south: number, floorY: number = 0): Vec3 => ({x: PET_FLOOR.x + east * PET_AFFECTION_SIGHT,
            y: floorY + STANDING_Y, z: PET_FLOOR.z + south * PET_AFFECTION_SIGHT});
        const owner = await join("an-owner", spot(0.9, 0));
        const stranger = await join("a-stranger", spot(-0.5, 0));
        const nearest = await join("another", spot(0, 0.25));
        const gone = (): PetBehavior => {
            const b = affectionate(MIDDLE_LEVEL, owner.user.id);
            live(b, 0.2);
            return b;
        };
        const expectWith = (user: ConnectedUser): void => {
            const b = gone();
            expect([isWith(b), b.targetId]).toEqual([true, harness.getPlayerObject(user.user.id)!.objectId]);
        };
        // Its owner, though the others are nearer; and with its owner farther off than it sees, the nearest of them.
        expectWith(owner);
        moveTo(owner, spot(1.01, 0));
        expectWith(nearest);
        // The nearest out of play, the other; and with that one on another floor, nobody.
        setActivity(nearest, SpeakerActivityEnumMap.Editing);
        expectWith(stranger);
        moveTo(stranger, spot(-0.5, 0, upstairs));
        const [soonest, latest] = PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE[MIDDLE_LEVEL];
        for (const draw of [0, 0.999])
        {
            const b = affectionate(MIDDLE_LEVEL, owner.user.id);
            holdDraw(draw, () => live(b, 0.2));
            expect([isWith(b), b.nextAffectionAt], `draw ${draw}`)
                .toEqual([false, Date.now() + (soonest + draw * (latest - soonest))]);
        }
    });

    // Pets with someone already, as they show: so many, hugging them or following them, under ids from that one on.
    function petsWith(personObjectId: string, count: number, firstId: number = 0): PetSighting[]
    {
        return Array.from({length: count}, (_, i) => ({objectId: `petB${String(firstId + i).padStart(4, "0")}`,
            ownerUserID: "someone", identity: identity("Arf"), at: {...PET_FLOOR, z: PET_FLOOR.z + 2 + i},
            shown: {...PetShownStateUtil.decode(""), action: (i % 2 == 0) ? A.Hug : A.Follow, targetId: personObjectId}}));
    }

    it(`goes up to nobody whom ${PET_MAX_WITH_PERSON} pets hug or follow already, but to the next it would; and leaves `
        + "whoever it is with once as many others are with them, unless it was one of the first so many of them by "
        + "their ids", async () => {
        const owner = await join("an-owner", EAST_BY);
        const stranger = await join("a-stranger", WEST_BY);
        const [ownerId, strangerId] = [owner, stranger].map(user => harness.getPlayerObject(user.user.id)!.objectId);
        const share = PET_HUG_SHARE_BY_DEPENDENCE[MIDDLE_LEVEL];
        // Whom one about to go up to someone is then with, among those pets.
        const goes = (pets: PetSighting[], draw: number): string | undefined => {
            const b = affectionate(MIDDLE_LEVEL, owner.user.id);
            holdDraw(draw, () => PetBehaviorUtil.update(b, {...surroundings(), pets}, 0));
            return isWith(b) ? b.targetId : undefined;
        };
        for (const draw of drawsAbout(share))
        {
            // Its owner, with one pet short of that many; and with that many, the other one, or nobody.
            expect(goes(petsWith(ownerId, PET_MAX_WITH_PERSON - 1), draw), `draw ${draw}`).toBe(ownerId);
            expect(goes(petsWith(ownerId, PET_MAX_WITH_PERSON), draw), `draw ${draw}`).toBe(strangerId);
            expect(goes([...petsWith(ownerId, PET_MAX_WITH_PERSON),
                ...petsWith(strangerId, PET_MAX_WITH_PERSON, PET_MAX_WITH_PERSON)], draw), `draw ${draw}`).toBeUndefined();

            // With its owner, as that many more come up to them: of a later id than all of them, it leaves; of an
            // earlier one than any, it stays.
            for (const [ownId, stays] of [["petCCCC1", false], ["petAAAA1", true]] as const)
            {
                const b = behave(identity("Rex", {dependence: MIDDLE_LEVEL}), {}, owner.user.id, PET_FLOOR, ownId);
                keepToItself(b);
                b.nextAffectionAt = Date.now();
                holdDraw(draw, () => live(b, 0.2));
                expect([isWith(b), b.targetId], `draw ${draw}`).toEqual([true, ownerId]);
                const others = petsWith(ownerId, PET_MAX_WITH_PERSON);
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(b, {...surroundings(), pets: others.slice(1)}, 0.2);
                expect(isWith(b), `draw ${draw}, ${ownId}`).toBe(true);
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(b, {...surroundings(), pets: others}, 0.2);
                expect(isWith(b), `draw ${draw}, ${ownId}`).toBe(stays);
            }
        }
    });

    it.skipIf(!SEES_IN_REACH)("makes it a hug as often as its dependence says, and else follows them about; and from "
        + "when it leaves them, is as long as its nature says in going up to anyone again, whatever else it has just done",
        async () => {
        await join("a-stranger", EAST_IN_REACH);
        PET_HUG_SHARE_BY_DEPENDENCE.slice(0, PET_TRAIT_LEVELS).forEach((share, dependence) => {
            const [soonest, latest] = PET_AFFECTION_INTERVAL_MS_BY_DEPENDENCE[dependence];
            for (const draw of drawsAbout(share))
            {
                const label = `dependence ${dependence}, at ${draw}`;
                const b = affectionate(dependence);
                holdDraw(draw, () => live(b, 0.2));
                expect(b.action, label).toBe((draw < share) ? A.Hug : A.Follow);
                // (Standing where it is, by them already, until its time with them is up.)
                const since = Date.now();
                while (isWith(b) && Date.now() < since + PET_AFFECTION_MS[1])
                    live(b, 0.2);
                expect(isWith(b), label).toBe(false);
                const next = b.nextAffectionAt - Date.now();
                expect(next, label).toBeGreaterThanOrEqual(soonest);
                expect(next, label).toBeLessThanOrEqual(latest);
                // (A romp for joy it may go on after a hug is another matter.)
                b.gleeUntil = 0;
                b.quietUntil = Infinity;
                vi.setSystemTime(Math.ceil(b.nextAffectionAt) - 1);
                PetBehaviorUtil.update(b, surroundings(), 0);
                expect(isWith(b), label).toBe(false);
                vi.setSystemTime(Date.now() + 1);
                PetBehaviorUtil.update(b, surroundings(), 0);
                expect(isWith(b), label).toBe(true);
            }
        });
    });

    it.skipIf(!SEES_IN_REACH)("keeps by whoever it hugs or follows to the end of its time with them, whatever of its own "
        + "is due and whichever pet asks it to chat, and only then begins any of that", async () => {
        await join("a-stranger", EAST_IN_REACH);
        const share = PET_HUG_SHARE_BY_DEPENDENCE[MIDDLE_LEVEL];
        for (const draw of drawsAbout(share))
        {
            const b = affectionate();
            holdDraw(draw, () => live(b, 0.2));
            const action = b.action;
            expect(isWith(b)).toBe(true);
            // A pet by it that asks it to chat, as it shows.
            const asker = {objectId: "petAAAA2", ownerUserID: "someone", identity: identity("Arf"),
                at: {...PET_FLOOR, z: PET_FLOOR.z + PET_TALK_MIN_SPACE},
                shown: {...PetShownStateUtil.decode(""), action: A.SmallTalk, targetId: b.objectId, turn: 1}};
            const beat = (): void => {
                b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
                    = b.nextEmotionActAt = Date.now();
                b.quietUntil = 0;
                vi.setSystemTime(Date.now() + 200);
                PetBehaviorUtil.update(b, {...surroundings(), pets: [asker]}, 0.2);
            };
            const since = Date.now();
            while (Date.now() + 200 < since + PET_AFFECTION_MS[0])
            {
                beat();
                expect(b.action, `draw ${draw}`).toBe(action);
            }
            while (b.action == action && Date.now() < since + PET_AFFECTION_MS[1])
                beat();
            expect([A.Idle, A.Hug, A.Follow], `draw ${draw}`).not.toContain(b.action);
        }
    });

    // How far ahead of it whoever it follows is: as it begins, farther than it stops off them, within its sight; then no
    // farther than it lets them get; and farther still, short of where it gives them up.
    const FOLLOW_BEGUN = 0.5 * (PET_FOLLOW_DISTANCE + PET_APPROACH_SLACK + PET_AFFECTION_SIGHT);
    const FOLLOW_LEFT_BE = PET_FOLLOW_DISTANCE + 0.5 * PET_AFFECTION_SLACK;
    const FOLLOW_GONE_AFTER = 0.5 * (PET_FOLLOW_DISTANCE + PET_AFFECTION_SLACK + PET_AFFECTION_BREAK_DISTANCE);
    // How fast it goes after someone so far ahead of it.
    const followSpeed = (ahead: number): number => (ahead > PET_FOLLOW_RUN_DISTANCE) ? FOLLOW_RUN_SPEED : FOLLOW_SPEED;

    it.skipIf(!FOLLOWS || PET_FOLLOW_DISTANCE + PET_APPROACH_SLACK >= PET_AFFECTION_SIGHT
        || PET_FOLLOW_DISTANCE + PET_AFFECTION_SLACK >= PET_AFFECTION_BREAK_DISTANCE)("following someone, comes up to "
        + `${PET_FOLLOW_DISTANCE} units off them, and goes after them again once they are ${PET_AFFECTION_SLACK} units `
        + "farther off, all the way and at a run where they are well ahead of it; and stays where it stands as they come "
        + "nearer", async () => {
        const stranger = await join("a-stranger", EAST_BY);
        const b = affectionate();
        const ahead = (distance: number): void => moveTo(stranger, {...EAST_BY, x: b.at.x + distance});
        const apart = (): number => {
            const feet = surroundings().people.find(person => person.userID == stranger.user.id)!.at;
            return Math.hypot(b.at.x - feet.x, b.at.z - feet.z);
        };
        // Up to them, it stands turned to them.
        const expectUpToThem = (): void => {
            for (let beat = 0; beat < 100 && (b.path.length > 0 || apart() > PET_FOLLOW_DISTANCE + PET_APPROACH_SLACK); ++beat)
                liveMoving(b, 0.2);
            expect([b.action, b.path]).toEqual([A.Follow, []]);
            expect(apart()).toBeGreaterThanOrEqual(PET_FOLLOW_DISTANCE - 0.01);
            expect(apart()).toBeLessThanOrEqual(PET_FOLLOW_DISTANCE + PET_APPROACH_SLACK);
            expect(b.standFacing).toBe(NpcFacingUtil.getDegrees({x: 1, y: 0, z: 0}));
        };
        ahead(FOLLOW_BEGUN);
        holdDraw(FOLLOW_DRAW, () => live(b, 0.2));
        expect([b.action, b.path.length > 0, b.speed]).toEqual([A.Follow, true, followSpeed(FOLLOW_BEGUN)]);
        // Long enough for all it does here.
        b.pressUntil = Date.now() + 60_000;
        expectUpToThem();

        // They walk up to it, halfway, and then on ahead, no farther than it lets them get: it stays where it stands.
        const stood = {...b.at};
        for (const distance of [0.5 * PET_FOLLOW_DISTANCE, FOLLOW_LEFT_BE])
        {
            ahead(distance);
            liveMoving(b, 1);
            expect([b.action, b.at, b.path], `${distance} ahead`).toEqual([A.Follow, stood, []]);
        }

        // Farther ahead than that, it goes after them.
        ahead(FOLLOW_GONE_AFTER);
        live(b, 0.2);
        expect([b.action, b.path.length > 0, b.speed]).toEqual([A.Follow, true, followSpeed(FOLLOW_GONE_AFTER)]);
        expectUpToThem();
    });

    it("leaves whoever it hugs or follows once they are out of play, or have got too far off", async () => {
        const stranger = await join("a-stranger", EAST_BY);
        const share = PET_HUG_SHARE_BY_DEPENDENCE[MIDDLE_LEVEL];
        for (const draw of drawsAbout(share))
        {
            const withThem = (): PetBehavior => {
                moveTo(stranger, EAST_BY);
                setActivity(stranger, SpeakerActivityEnumMap.None);
                const b = affectionate();
                holdDraw(draw, () => live(b, 0.2));
                expect(isWith(b), `draw ${draw}`).toBe(true);
                return b;
            };
            const editing = withThem();
            setActivity(stranger, SpeakerActivityEnumMap.Editing);
            live(editing, 0.2);
            expect(isWith(editing), `draw ${draw}`).toBe(false);

            const left = withThem();
            moveTo(stranger, {...EAST_BY, x: PET_FLOOR.x + 0.99 * PET_AFFECTION_BREAK_DISTANCE});
            live(left, 0.2);
            expect(isWith(left), `draw ${draw}`).toBe(true);
            moveTo(stranger, {...EAST_BY, x: PET_FLOOR.x + 1.01 * PET_AFFECTION_BREAK_DISTANCE});
            live(left, 0.2);
            expect(isWith(left), `draw ${draw}`).toBe(false);
        }
    });

    it("watches whoever it keeps to build, from across the room: out of their way, beside what they build, reacting to "
        + "what they do for as long as they go on; but not if it depends on people least", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        setActivity(owner, SpeakerActivityEnumMap.Editing);
        const b = behave(identity("Rex", {dependence: MIDDLE_LEVEL}), {}, owner.user.id, {x: 25, y: 0, z: 24});
        keepToItself(b);
        // A row of blocks, built a block every two seconds, watched from above it to the south.
        const viewFrom = {x: 10, y: 4, z: 13};
        const blockAt = (i: number): Vec3 => ({x: 6.25 + 0.5 * i, y: 0.25, z: 8.25});
        const degreesOf = (from: Vec3, to: Vec3) => NpcFacingUtil.getDegrees({x: to.x - from.x, y: 0, z: to.z - from.z});
        let arrived: number | undefined = undefined;
        let words = 0, hops = 0;
        for (let i = 0; i < 45; ++i)
        {
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", blockAt(i), owner.user.id, viewFrom);
            for (let beat = 0; beat < 10; ++beat)
            {
                words += liveMoving(b, 0.2).length;
                hops += (b.joyUntil > Date.now()) ? 1 : 0;
                const apart = Math.hypot(b.at.x - blockAt(i).x, b.at.z - blockAt(i).z);
                if (arrived == undefined && apart <= PET_EDIT_VIEW_DISTANCE[1] && b.path.length == 0)
                    arrived = i;
                if (arrived == undefined)
                    continue;
                expect(b.action, `block ${i}`).toBe(A.Watch);
                // (Moving to see again once they have built a little way off where it watches, and romping about there
                // now and then.)
                expect(apart, `block ${i}`).toBeLessThan(2 * PET_EDIT_VIEW_DISTANCE[1] + 3);
                // Standing where it watches from, out of their way: off the line they watch along, and no nearer the
                // row than it lets them build before it moves.
                if (b.path.length > 0 || Date.now() < b.watch!.rompUntil)
                    continue;
                const row = Math.min(...Array.from({length: Math.min(i + 1, 8)}, (_, j) =>
                    Math.hypot(b.at.x - blockAt(i - j).x, b.at.z - blockAt(i - j).z)));
                expect(row, `block ${i}`).toBeGreaterThanOrEqual(PET_EDIT_KEEP_OFF / 2);
                expect(Math.abs(NpcFacingUtil.getTurn(degreesOf(blockAt(i), b.at), degreesOf(blockAt(i), viewFrom))),
                    `block ${i}`).toBeGreaterThanOrEqual(PET_SIGHT_LINE_DEGREES / 2);
            }
        }
        // There within a few blocks, it went on watching them to the last, with words now and then and hops between.
        expect(arrived).toBeDefined();
        expect(arrived!).toBeLessThan(8);
        expect(words).toBeGreaterThanOrEqual(3);
        expect(hops).toBeGreaterThan(0);
        // They build no more: it watches on a while, and then goes back to its own doings.
        liveMoving(b, PET_EDIT_SITE_LAPSE_MS / 1000 + 1);
        expect(b.action).not.toBe(A.Watch);

        // One that depends on people least keeps to its own doings while they build.
        const free = behave(identity("Rex", {dependence: 0}), {}, owner.user.id, {x: 25, y: 0, z: 24});
        keepToItself(free);
        for (let i = 0; i < 10; ++i)
        {
            PetBehaviorUtil.noticeEdit(free, surroundings(), "blockAdded", blockAt(i), owner.user.id, viewFrom);
            liveMoving(free, 2);
            expect(free.action, `block ${i}`).not.toBe(A.Watch);
            expect(free.companion).toBeUndefined();
        }
    });

    it(`goes to watch its owner build ${PET_OWNER_PREFERENCE * 100}% of the time where someone else builds too`, async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        const stranger = await join("a-stranger", STRANGER_SPOT);
        setActivity(owner, SpeakerActivityEnumMap.Editing);
        setActivity(stranger, SpeakerActivityEnumMap.Editing);
        for (const draw of drawsAbout(PET_OWNER_PREFERENCE))
        {
            const b = behave(identity(), {}, owner.user.id);
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {x: 8.25, y: 0.25, z: 8.25}, owner.user.id);
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {x: 22.25, y: 0.25, z: 24.25}, stranger.user.id);
            // (Both taken in.)
            Object.values(b.editSites).forEach(site => site.noticedAt = Date.now());
            holdDraw(draw, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
            expect(b.action, `draw ${draw}`).toBe(A.Watch);
            expect(b.watch?.userID, `draw ${draw}`).toBe((draw < PET_OWNER_PREFERENCE) ? owner.user.id : stranger.user.id);
        }
    });

    it(`keeps out of the way of anyone building: built right by where it stands, it moves off a moment later, and stops `
        + `to watch no nearer than ${PET_EDIT_KEEP_OFF} units to what they build`, async () => {
        const builder = await join("a-builder", STRANGER_SPOT);
        setActivity(builder, SpeakerActivityEnumMap.Editing);
        // One that keeps to nobody who builds, with nothing of its own to do.
        const b = behave(identity("Rex", {dependence: 0}), {}, "an-owner");
        keepToItself(b);
        const strollSpeed = b.speed;
        // A patch of blocks right by it, and then more on them, a block every two seconds.
        const patch = Array.from({length: 16}, (_, i) => ({x: PET_FLOOR.x + 1.25 + 0.5 * (i % 4), y: 0.25,
            z: PET_FLOOR.z - 0.75 + 0.5 * Math.floor(i / 4)}));
        for (const at of patch)
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", at, builder.user.id);
        const toPatch = () => Math.min(...patch.map(at => Math.hypot(b.at.x - at.x, b.at.z - at.z)));
        expect(toPatch()).toBeLessThan(PET_EDIT_KEEP_OFF);
        let off: number | undefined = undefined;
        for (let i = 0; i < 30; ++i)
        {
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", {...patch[i % patch.length], y: 0.75},
                builder.user.id);
            for (let beat = 0; beat < 10; ++beat)
            {
                liveMoving(b, 0.2);
                // (Give or take how near its goal it stops; and but for a romp about where it watches from.)
                off ??= (toPatch() >= PET_EDIT_KEEP_OFF - 0.3) ? 2 * i + 0.2 * (beat + 1) : undefined;
                if (off != undefined && b.path.length == 0 && Date.now() >= (b.watch?.rompUntil ?? 0))
                    expect(toPatch(), `block ${i}`).toBeGreaterThanOrEqual(PET_EDIT_KEEP_OFF - 0.3);
            }
        }
        // Out of their way within a moment, a turn and a stroll of twice as far, at most.
        expect(off).toBeDefined();
        expect(off!).toBeLessThan(REACTION_SECONDS + 180 / PET_TURN_RATE + 2 * PET_EDIT_KEEP_OFF / strollSpeed);
    });

    it("romps about for joy now and then after a happy moment, by the chance its sociability gives it: once its glad words "
        + "have been read, from place to place near where it began, hopping, its face glad", async () => {
        PET_ROMP_CHANCE_BY_SOCIABILITY.forEach((chance, sociability) => {
            for (const draw of drawsAbout(chance))
            {
                const b = behave(identity("Rex", {sociability}), {energy: 0.5});
                keepToItself(b);
                PetBehaviorUtil.inject(b, surroundings(), PetInjectionEnumMap.Battery);
                vi.setSystemTime(Date.now() + PET_REACTION_MS[1] + 1);
                holdDraw(draw, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
                expect(b.saying.length).toBeGreaterThan(0);
                expect(b.action).not.toBe(A.Romp);
                vi.setSystemTime(b.sayingUntil);
                PetBehaviorUtil.update(b, surroundings(), 0.2);
                expect(b.action == A.Romp, `sociability ${sociability}, draw ${draw}`).toBe(draw < chance);
            }
        });

        const b = behave(identity("Rex"));
        keepToItself(b);
        b.gleeUntil = Date.now() + 1000;
        live(b, 0.2);
        expect(b.action).toBe(A.Romp);
        const from = {...b.at};
        const places = new Set<string>();
        let farthest = 0;
        for (let beat = 0; beat < 100 && b.action == A.Romp; ++beat)
        {
            const shown = PetBehaviorUtil.getShownState(b);
            expect(shown.excited).toBe(true);
            expect(shown.expression).toBe(FaceExpressionEnumMap.Happy);
            if (b.path.length > 0)
                places.add(JSON.stringify(b.path[b.path.length - 1]));
            liveMoving(b, 0.2);
            farthest = Math.max(farthest, Math.hypot(b.at.x - from.x, b.at.z - from.z));
        }
        expect(b.action).not.toBe(A.Romp);
        expect(places.size).toBeGreaterThan(1);
        expect(farthest).toBeGreaterThan(1);
        expect(farthest).toBeLessThan(2 * PET_TALK_SPACE + 2);
    });

    // Two pets that don't mind each other, whatever their signs would make of it, both as sociable as can be: each beat
    // seeing the other as it last showed itself, and their bodies going where they steer them, over open floor.
    function twoPlaymates(): {a: PetBehavior, b: PetBehavior, beat: () => void}
    {
        const one = identity("Abe", {zodiac: 0, sociability: TOP_LEVEL});
        const other = Array.from({length: NUM_ZODIAC_SIGNS}, (_, zodiac) => identity("Bea", {zodiac, sociability: TOP_LEVEL}))
            .find(who => !PetAffinityUtil.hates("petAAAA1", one.traits, "petAAAA2", who.traits)
                && !PetAffinityUtil.hates("petAAAA2", who.traits, "petAAAA1", one.traits))!;
        const a = behave(one, {}, "an-owner", PET_FLOOR, "petAAAA1");
        const b = behave(other, {}, "someone", {...PET_FLOOR, x: PET_FLOOR.x + 3}, "petAAAA2");
        keepToItself(a);
        keepToItself(b);
        const seenAs = (pet: PetBehavior) => ({objectId: pet.objectId, ownerUserID: pet.ownerUserID, identity: pet.identity,
            at: {...pet.at}, shown: PetBehaviorUtil.getShownState(pet)});
        const BEAT_SECONDS = 0.2, STEPS_A_BEAT = 12;
        const beat = () => {
            vi.setSystemTime(Date.now() + 1000 * BEAT_SECONDS);
            const [seenA, seenB] = [seenAs(a), seenAs(b)];
            PetBehaviorUtil.update(a, {...surroundings(), pets: [seenB]}, BEAT_SECONDS);
            PetBehaviorUtil.update(b, {...surroundings(), pets: [seenA]}, BEAT_SECONDS);
            for (let step = 0; step < STEPS_A_BEAT; ++step)
            {
                for (const pet of [a, b])
                {
                    const velocity = PetBehaviorUtil.steer(pet, BEAT_SECONDS / STEPS_A_BEAT);
                    pet.at = {x: pet.at.x + velocity.x * BEAT_SECONDS / STEPS_A_BEAT, y: pet.at.y,
                        z: pet.at.z + velocity.z * BEAT_SECONDS / STEPS_A_BEAT};
                }
            }
        };
        return {a, b, beat};
    }

    // Two playmates, the first of which has just begun a game of the kind it was asked (drawn again till it is).
    function startedGame(action: number): {a: PetBehavior, b: PetBehavior, beat: () => void}
    {
        for (let i = 0; i < 100; ++i)
        {
            const pair = twoPlaymates();
            pair.a.nextPlayAt = Date.now();
            pair.beat();
            if (pair.a.action == action)
                return pair;
        }
        throw new Error("No game of that kind was ever begun");
    }

    it("plays chase with another pet: one gives chase, the other runs from it, and the one caught gives chase in turn, both "
        + "hopping, glad", () => {
        // Someone is caught in all but the rarest game, which is followed by another.
        let turns = 0;
        for (let games = 0; games < 5 && turns == 0; ++games)
        {
            const {a, b, beat} = startedGame(A.Chase);
            expect(a.targetId).toBe(b.objectId);
            let leastGap = Infinity;
            let chaser = a.objectId;
            // (Until either is out of it, the other taking it up a moment after it began.)
            for (let elapsed = 0; elapsed < 25 && a.game != undefined && (b.game != undefined || elapsed < REACTION_SECONDS);
                elapsed += 0.2)
            {
                beat();
                const nowChasing = (a.action == A.Chase && b.action == A.Evade) ? a.objectId
                    : (b.action == A.Chase && a.action == A.Evade) ? b.objectId : chaser;
                if (nowChasing != chaser)
                {
                    ++turns;
                    leastGap = Math.min(leastGap, Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z));
                }
                chaser = nowChasing;
                if (elapsed > REACTION_SECONDS && a.game != undefined && b.game != undefined)
                {
                    expect([A.Chase, A.Evade]).toContain(b.action);
                    for (const pet of [a, b])
                    {
                        expect(PetBehaviorUtil.getShownState(pet).excited).toBe(true);
                        expect(pet.expression).toBe(FaceExpressionEnumMap.Happy);
                    }
                }
            }
            // Caught each time from no nearer than a body's width (one running from the other may brush past it, which
            // bodies push apart); and, the game over, both back to their own doings.
            expect(leastGap).toBeGreaterThanOrEqual(PET_BODY_WIDTH);
            for (let elapsed = 0; elapsed < 5; elapsed += 0.2)
                beat();
            expect([A.Chase, A.Evade]).not.toContain(a.action);
            expect([A.Chase, A.Evade]).not.toContain(b.action);
        }
        expect(turns).toBeGreaterThanOrEqual(1);
    });

    it("dances with another pet: a little way off it, turned to it, hopping, now and then stepping round it", () => {
        const {a, b, beat} = startedGame(A.Dance);
        let stepped = 0;
        for (let elapsed = 0; elapsed < 14 && a.game != undefined && (b.game != undefined || elapsed < REACTION_SECONDS);
            elapsed += 0.2)
        {
            const before = [{...a.at}, {...b.at}];
            beat();
            if (a.game == undefined || (b.game == undefined && elapsed >= REACTION_SECONDS))
                break;
            if (elapsed < REACTION_SECONDS + 2)
                continue;
            expect(b.action).toBe(A.Dance);
            const gap = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z);
            expect(gap).toBeGreaterThanOrEqual(PET_TALK_MIN_SPACE - 0.3);
            expect(gap).toBeLessThan(PET_TALK_SPACE + 1);
            for (const [i, pet] of [a, b].entries())
            {
                expect(PetBehaviorUtil.getShownState(pet).excited).toBe(true);
                stepped += (Math.hypot(pet.at.x - before[i].x, pet.at.z - before[i].z) > 0.05) ? 1 : 0;
            }
        }
        expect(stepped).toBeGreaterThan(0);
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

    it("is told to an agent by how it feels, each emotion in a word of its own, but for one that feels nothing in "
        + "particular and one gone to scrap", async () => {
        const owner = await join("an-owner", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(owner, petSignal(owner.user, "petAAAA1"))).toBe(true);
        const feelingAt = (changes: Partial<PetShownState>): string | undefined => {
            show("petAAAA1", {action: A.Idle, ...changes});
            return (AgentPetUtil.describePets(getRoom(), owner.user, OWNER_SPOT)[0] as {feeling?: string}).feeling;
        };
        const felt = Object.values(PetEmotionEnumMap).filter(emotion => emotion != PetEmotionEnumMap.Plain);
        const words = felt.map(emotion => feelingAt({emotion}));
        expect(words.every(word => word != undefined && word.length > 0)).toBe(true);
        expect(new Set(words).size).toBe(felt.length);
        expect(feelingAt({emotion: PetEmotionEnumMap.Sad})).toBe("sad");
        expect(feelingAt({emotion: PetEmotionEnumMap.Plain})).toBeUndefined();
        expect(feelingAt({emotion: PetEmotionEnumMap.Sad, action: A.Dead})).toBeUndefined();
    });

    it("has a word now and then for someone near who is doing nothing: its owner far oftener than anyone else beside them, "
        + "but anyone with its owner not about as often as its owner alone; a room's pet puts nobody first", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const stranger = await join("a-stranger", {x: PET_FLOOR.x - 2, y: STANDING_Y, z: PET_FLOOR.z});
        const spokenTo = (who: PetIdentity = identity("Rex", {sociability: 0}), ownerUserID: string = owner.user.id) => {
            const counts = {owner: 0, stranger: 0};
            for (const draw of evenDraws(300))
            {
                const b = behave(who, {}, ownerUserID);
                b.nextPersonRemarkAt = 0;
                b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = Infinity;
                holdDraw(draw, () => PetBehaviorUtil.update(b, surroundings(), 0.2));
                if (b.action != A.PersonRemark)
                    continue;
                expect(b.saying.length).toBeGreaterThan(0);
                if (b.targetId == harness.getPlayerObject(owner.user.id)!.objectId)
                    ++counts.owner;
                else
                    ++counts.stranger;
            }
            return counts;
        };
        const both = spokenTo();
        expect(both.stranger).toBeGreaterThan(0);
        expect(both.owner).toBeGreaterThan(2 * both.stranger);
        // Either of them alone, the other away: a word every time one is due.
        setActivity(owner, SpeakerActivityEnumMap.Away);
        expect(spokenTo()).toEqual({owner: 0, stranger: 300});
        setActivity(owner, SpeakerActivityEnumMap.None);
        setActivity(stranger, SpeakerActivityEnumMap.Away);
        expect(spokenTo()).toEqual({owner: 300, stranger: 0});
        // A pet the room keeps, nobody's, for both alike.
        setActivity(stranger, SpeakerActivityEnumMap.None);
        expect(spokenTo(identity("Rex", {sociability: 0}, 1), "")).toEqual({owner: 150, stranger: 150});
    });

    it("says nothing longer than a bubble takes, however it says it, and pictures no control but a battery and a wrench", () => {
        for (const line of PetLineMap.getAllLines())
        {
            const controls = [...line.text.matchAll(/<control name="(\w+)"\/>/g)].map(match => match[1]);
            expect(controls.every(control => control == "battery" || control == "wrench"), line.text).toBe(true);
            expect(line.text).not.toMatch(/\$\d/);
            expect(MessageLinkUtil.getVisibleLength(line.text), line.text).toBeLessThanOrEqual(PET_MESSAGE_MAX_LENGTH);
            for (const said of saidEveryWay(line))
                expect(MessageLinkUtil.getVisibleLength(said), said).toBeLessThanOrEqual(PET_MESSAGE_MAX_LENGTH);
        }
        expect(PetLineMap.getDyingLine().text).toContain(`<control name="wrench"/>`);
        expect(PetLineMap.getPowerlessLine().text).toContain(`<control name="battery"/>`);
    });

    it("never spells out a robot's sound, however it says a line: its voice makes those as it speaks", () => {
        const spelled = new RegExp(String.raw`\b${PET_ROBOT_SOUND}\b`, "i");
        for (const line of PetLineMap.getAllLines())
        {
            expect(line.text).not.toMatch(spelled);
            for (const said of saidEveryWay(line))
                expect(said).not.toMatch(spelled);
        }
    });

    it("calls itself by the model printed on it, and is told that is what it is", () => {
        const modelNames = /\bAI[-\d][\w-]*/g;
        const said = PetLineMap.getAllLines().flatMap(line => line.text.match(modelNames) ?? []);
        expect(said.length).toBeGreaterThan(0);
        expect(new Set(said)).toEqual(new Set([PET_MODEL_NAME]));
        const told = PetChatUtil.getInstructions(petSignal(ADMIN, "petAAAA1"), PetNeedsUtil.getFresh());
        expect(told.match(modelNames)).toEqual([PET_MODEL_NAME]);
    });

    it("seldom says the same thing twice running, and now and then speaks of a writing of Youngjin's, on a page the site has", () => {
        // Of a pool of words, no line comes again within the next few (as many as its other lines, of a short pool).
        const between = Math.min(LINES_BETWEEN_REPEATS, PetLineMap.getCueLines("wordless").length - 1);
        const said = Array.from({length: 60}, () => PetLineMap.pickCueLine("wordless").text);
        said.forEach((line, i) => expect(said.slice(Math.max(0, i - between), i)).not.toContain(line));

        // About a writing: a chat, and a word to someone, as often as a pet at ease has either be so.
        const aboutWritings = (lines: PetLine[]) => lines.some(line => line.text.includes("<link"));
        for (const draw of drawsAbout(READING_TALK_CHANCE))
        {
            PetLineMap.use(PET_LINES);
            const topic = holdDraw(draw, () => PetLineMap.pickSmallTalk(true, PetEmotionEnumMap.Glad)!);
            expect(aboutWritings(PetLineMap.getSmallTalk(topic)), String(draw)).toBe(draw < READING_TALK_CHANCE);
        }
        for (const draw of drawsAbout(READING_REMARK_CHANCE))
        {
            PetLineMap.use(PET_LINES);
            const word = holdDraw(draw, () => PetLineMap.pickPersonRemark(true, "Sam", true, PetEmotionEnumMap.Glad)!);
            expect(aboutWritings([word]), String(draw)).toBe(draw < READING_REMARK_CHANCE);
        }
        // Each such line links a page the site has, as a button of a word or two, at most once in a chat.
        for (const line of PetLineMap.getAllLines().filter(line => line.text.includes("<link")))
        {
            const links = MessageLinkUtil.parse(line.text).filter(segment => segment.kind == "link");
            expect(links, line.text).toHaveLength(1);
            const link = links[0] as {href: string, label: string};
            expect(link.label.split(" ").length).toBeLessThanOrEqual(2);
            expect(link.href.startsWith(`${SITE_URL}/`)).toBe(true);
            expect(fs.existsSync(path.join(PUBLIC_DIR, new URL(link.href).pathname.slice(1))), link.href).toBe(true);
        }
        for (const topic of PetLineMap.getSmallTalkTopics())
        {
            const talk = PetLineMap.getSmallTalk(topic);
            expect(talk.filter(line => line.text.includes("<link")).length).toBeLessThanOrEqual(1);
            expect(talk.slice(0, -1).some(line => line.text.includes("<link"))).toBe(false);
        }
    });

    it("kept by a room, nobody's, says nothing that presumes an owner of its own or of whoever hears it, nor joins a chat "
        + "that does; and now and then tells anyone the room is its home, which a pet with an owner never does", () => {
        // Each line that speaks of a pet's owner, or a listener's, is marked as presuming one (see PetLine), but for a
        // pet's words to its own owner, which only it says.
        const ownerOf = /\b(my|your) owner\b/i;
        const lines = [...PET_LINES.talks.flat(), ...PET_LINES.readingTalks.flat(),
            ...Object.values(PET_LINES.objectRemarks).flat(), ...Object.values(PET_LINES.readingObjectRemarks).flat(),
            ...Object.values(PET_LINES.editRemarks).flat(), ...(PET_LINES.cheers ?? []), ...PET_LINES.strangerRemarks,
            ...PET_LINES.readingPersonRemarks, ...(PET_LINES.residentRemarks ?? []), ...emotionLines(false),
            ...Object.values(PET_LINES.cues ?? {}).flat()];
        for (const line of lines.filter(line => ownerOf.test(line.text)))
            expect(line.owned, line.text).toBe(true);
        const residentLines = [...(PET_LINES.residentRemarks ?? []),
            ...Object.values(PET_LINES.emotions ?? {}).flatMap(of => of.residentRemarks ?? [])];
        expect(PET_LINES.residentRemarks?.length).toBeGreaterThan(0);
        expect(residentLines.some(line => line.owned)).toBe(false);

        const name = "Sam";
        const home = residentLines.map(line => line.text.replace(PET_NAME_SLOT, name));
        const isOfHome = (text: string) => home.some(words => text.includes(words));
        const editKinds = Object.keys(PET_LINES.editRemarks) as (keyof typeof PET_LINES.editRemarks)[];
        const emotions = Object.values(PetEmotionEnumMap);
        const saidByRoomsPet: string[] = [];
        const saidToAnyoneByOwnedPet: string[] = [];
        let ownedTalks = 0;
        for (let i = 0; i < 500; ++i)
        {
            // In each emotion by turns. (A thing of a type has no word in every one of them.)
            const emotion = emotions[i % emotions.length];
            saidByRoomsPet.push(...PetLineMap.getSmallTalk(PetLineMap.pickSmallTalk(false, emotion)!).map(line => line.text),
                PetLineMap.pickPersonRemark(false, name, false, emotion)!.text);
            for (const objectType of Object.keys(PET_LINES.objectRemarks))
                saidByRoomsPet.push(PetLineMap.pickObjectRemark(objectType, false, emotion)?.text ?? "");
            for (const kind of editKinds)
                saidByRoomsPet.push(PetLineMap.pickEditRemark(kind, false)!.text, PetLineMap.pickCheer(kind, false)!.text);
            saidToAnyoneByOwnedPet.push(PetLineMap.pickPersonRemark(false, name, true, emotion)!.text);
            ownedTalks += PetLineMap.getSmallTalk(PetLineMap.pickSmallTalk(true, emotion)!).some(line => line.owned) ? 1 : 0;
        }
        expect(saidByRoomsPet.filter(text => ownerOf.test(text))).toEqual([]);
        expect(saidByRoomsPet.some(isOfHome)).toBe(true);
        expect(saidToAnyoneByOwnedPet.some(isOfHome)).toBe(false);
        // Pets that each have an owner still chat of them.
        expect(ownedTalks).toBeGreaterThan(0);
    });

    it("calls a pet's owner its owner in every line it says, never its human, which sounds robotic", () => {
        const lines = [...PET_LINES.talks.flat(), ...PET_LINES.readingTalks.flat(),
            ...Object.values(PET_LINES.objectRemarks).flat(), ...Object.values(PET_LINES.readingObjectRemarks).flat(),
            ...Object.values(PET_LINES.editRemarks).flat(), ...(PET_LINES.cheers ?? []), ...PET_LINES.ownerRemarks,
            ...PET_LINES.strangerRemarks, ...PET_LINES.readingPersonRemarks, ...(PET_LINES.residentRemarks ?? []),
            ...emotionLines(true), ...Object.values(PET_LINES.cues ?? {}).flat()];
        expect(lines.map(line => line.text).filter(text => /\b(my|your|its|their)( \w+)? humans?\b/i.test(text)))
            .toEqual([]);
    });

    it("chats in what browsers fetch, as the server has it, which the client's bundle carries none of", () => {
        // Written by the game's build (see PetLinesBuilder): one left stale here would have browsers chat out of step.
        const written = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, "app/assets", PET_LINES_ASSET_PATH), "utf8"));
        expect(written).toEqual(JSON.parse(JSON.stringify(PET_LINES)));
        const shared = fs.readFileSync(path.resolve(__dirname, "../../../src/shared/object/maps/petLineMap.ts"), "utf8");
        expect(shared).not.toContain(PET_LINES.talks[0][0].text);
    });

    it("asleep shows its eyes shut, however cross it is", () => {
        const b = behave(identity(), {fatigue: 1, anger: 0.6});
        live(b, 0.2);
        expect(b.action).toBe(A.Sleep);
        expect(b.expression).toBe(FaceExpressionEnumMap.Asleep);
    });

    it("leaves what it says up long after it has been read, and keeps its face a while after it is done", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const line = {text: "Rex! Look at me roll.", mood: 1};
        vi.spyOn(PetLineMap, "pickPersonRemark").mockReturnValue(line);
        const b = behave(identity("Rex", {dependence: TOP_LEVEL}), {}, owner.user.id);
        b.nextPersonRemarkAt = Date.now();
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = Infinity;
        live(b, 0.2);
        expect(b.action).toBe(A.PersonRemark);
        expect(b.saying).toBe(line.text);
        const said = Date.now();

        // Done with it once it has been read, its words still up, and its face glad still.
        const readMs = PetBehaviorUtil.getReadTime(line.text);
        live(b, readMs / 1000 + 0.2);
        expect(b.action).toBe(A.Idle);
        const done = Date.now();
        expect(b.saying).toBe(line.text);
        live(b, (MOOD_LINGER_SECONDS[0] - 0.4));
        expect(b.expression).toBe(FaceExpressionEnumMap.Happy);
        live(b, (done + 1000 * MOOD_LINGER_SECONDS[1] - Date.now()) / 1000 + 0.4);
        expect(b.expression).toBe(FaceExpressionEnumMap.Neutral);

        // Up as long as a player's message, or so many times its reading (see BUBBLE_READS), whichever is longer.
        const upMs = Math.max(PLAYER_MESSAGE_EXPIRATION_MS, BUBBLE_READS * readMs);
        live(b, (said + upMs - Date.now()) / 1000 - 0.4);
        expect(b.saying).toBe(line.text);
        live(b, 0.8);
        expect(b.saying).toBe("");
    });

    it("idle, stays turned to whoever its words are for while they are still up, wherever they go, and strolls off only after", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const line = {text: "Rex! Look at me roll.", mood: 1};
        vi.spyOn(PetLineMap, "pickPersonRemark").mockReturnValue(line);
        const b = behave(identity("Rex", {dependence: TOP_LEVEL}), {}, owner.user.id);
        b.nextPersonRemarkAt = Date.now();
        b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = Infinity;
        live(b, 0.2);
        expect(b.action).toBe(A.PersonRemark);
        const said = Date.now();
        live(b, PetBehaviorUtil.getReadTime(line.text) / 1000 + 0.2);
        expect(b.action).toBe(A.Idle);

        // A stroll due, it stays where it is, turned to them as they go.
        b.nextWanderAt = Date.now();
        for (const [x, z, facing] of [[PET_FLOOR.x, PET_FLOOR.z + 2, 180], [PET_FLOOR.x - 2, PET_FLOOR.z, 270]])
        {
            moveTo(owner, {x, y: STANDING_Y, z});
            live(b, 0.2);
            expect(b.action).toBe(A.Idle);
            expect(b.standFacing).toBe(facing);
            expect(PetBehaviorUtil.getShownState(b).facing).toBe(facing);
        }

        // Its words gone, it strolls off.
        const upMs = Math.max(PLAYER_MESSAGE_EXPIRATION_MS, BUBBLE_READS * PetBehaviorUtil.getReadTime(line.text));
        live(b, (said + upMs - Date.now()) / 1000 + 0.4);
        expect(b.saying).toBe("");
        expect(b.action).toBe(A.Wander);
    });

    it(`standing in the way of whoever builds by it, goes to watch from out of their way before it has its first word on `
        + `it: ${PET_EDIT_KEEP_OFF} units off it at least, beside it as they watch it and off the line they watch it `
        + "along, turned to it", async () => {
        const owner = await join("an-owner", {x: PET_FLOOR.x - 4, y: STANDING_Y, z: PET_FLOOR.z + 3});
        // A block just built right by it, watched from far off to the east, above; and one as far off it as it would watch
        // from, but with it standing in the line they watch it along.
        const viewFrom = {x: PET_FLOOR.x + 6, y: 3, z: PET_FLOOR.z};
        for (const [start, at] of [
            [{x: PET_FLOOR.x - 1, y: 0, z: PET_FLOOR.z}, {x: PET_FLOOR.x, y: 0.25, z: PET_FLOOR.z}],
            [{x: PET_FLOOR.x + 3, y: 0, z: PET_FLOOR.z}, {x: PET_FLOOR.x - 1, y: 0.25, z: PET_FLOOR.z}]])
        {
            // (Its owner's, whom it keeps to: such a one always has a word as it first watches.)
            const b = behave(identity("Rex", {dependence: TOP_LEVEL}), {}, owner.user.id, start);
            b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = Infinity;
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", at, owner.user.id, viewFrom);
            expect(b.action).toBe(A.Watch);

            const words = [...PET_LINES.editRemarks.blockAdded, ...PET_LINES.cheers!].map(line => line.text);
            const word = liveMoving(b, REACTION_SECONDS + 8).find(({text}) => words.some(line => text.includes(line)));
            expect(word).toBeDefined();
            const {at: where, facing} = word!;
            const across = Math.hypot(where.x - at.x, where.z - at.z);
            expect(across).toBeGreaterThanOrEqual(PET_EDIT_KEEP_OFF - 0.2);
            expect(across).toBeLessThanOrEqual(PET_EDIT_VIEW_DISTANCE[1] + 0.2);
            const offLine = NpcFacingUtil.getTurn(NpcFacingUtil.getDegrees({x: where.x - at.x, y: 0, z: where.z - at.z}),
                NpcFacingUtil.getDegrees({x: viewFrom.x - at.x, y: 0, z: viewFrom.z - at.z}));
            expect(Math.abs(offLine)).toBeGreaterThanOrEqual(PET_SIGHT_LINE_DEGREES);
            expect(Math.abs(NpcFacingUtil.getTurn(facing, NpcFacingUtil.getDegrees({x: at.x - where.x, y: 0, z: at.z - where.z}))))
                .toBeLessThanOrEqual(PET_MAX_DEGREES_OFF_WAY + 1);
        }
    });

    it("sees what is taken away a little sadly: as it first turns to it, a sad word by the share of a word and a sad look "
        + "either way; watching someone at it, sad looks and sad words; and no hop for joy", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        setActivity(owner, SpeakerActivityEnumMap.Editing);
        const E = FaceExpressionEnumMap;
        const takenAway = [...PET_LINES.editRemarks.blockRemoved, ...PET_LINES.editRemarks.objectRemoved];
        const isSaidOfLoss = (text: string) => takenAway.some(line => text.includes(line.text));
        expect(takenAway.every(line => line.mood < 0)).toBe(true);

        // Someone it doesn't keep to takes a block away near it: it watches from where it stands, for as long as it does.
        const viewFrom = {x: PET_FLOOR.x + 6, y: 3, z: PET_FLOOR.z};
        for (const draw of drawsAbout(WATCH_SHARES.word))
        {
            const passing = behave(identity("Rex", {dependence: MIDDLE_LEVEL}), {}, owner.user.id,
                {x: PET_FLOOR.x - 0.5 * EDIT_NOTICE_DISTANCE, y: 0, z: PET_FLOOR.z});
            keepToItself(passing);
            PetBehaviorUtil.noticeEdit(passing, surroundings(), "blockRemoved", {x: PET_FLOOR.x, y: 0.25, z: PET_FLOOR.z},
                "a-stranger", viewFrom);
            const said: string[] = [];
            let sadLooks = 0, gladLooks = 0, joy = 0;
            for (let elapsed = 0; elapsed < PET_EDIT_REACTION_MS[1]; elapsed += 200)
            {
                const heard = holdDraw(draw, () => liveMoving(passing, 0.2)).map(line => line.text);
                said.push(...heard.filter(text => text != said[said.length - 1]));
                sadLooks += (passing.expression == E.Sad) ? 1 : 0;
                gladLooks += (passing.expression == E.Happy) ? 1 : 0;
                joy += (passing.joyUntil > Date.now()) ? 1 : 0;
            }
            expect(said.length, `draw ${draw}`).toBe((draw < WATCH_SHARES.word) ? 1 : 0);
            expect(said.every(isSaidOfLoss)).toBe(true);
            expect(sadLooks, `draw ${draw}`).toBeGreaterThan(0);
            expect([gladLooks, joy], `draw ${draw}`).toEqual([0, 0]);
        }

        // Watching whoever it keeps to take a row of blocks away.
        const watcher = behave(identity("Rex", {dependence: MIDDLE_LEVEL}), {}, owner.user.id, {x: 25, y: 0, z: 24});
        keepToItself(watcher);
        const words: string[] = [];
        let watched = 0, sad = 0, glad = 0, hops = 0;
        for (let i = 0; i < 30; ++i)
        {
            PetBehaviorUtil.noticeEdit(watcher, surroundings(), "blockRemoved", {x: 6.25 + 0.5 * i, y: 0.25, z: 8.25},
                owner.user.id, {x: 10, y: 4, z: 13});
            for (let beat = 0; beat < 10; ++beat)
            {
                words.push(...liveMoving(watcher, 0.2).map(line => line.text));
                watched += (watcher.action == A.Watch) ? 1 : 0;
                sad += (watcher.expression == E.Sad) ? 1 : 0;
                glad += (watcher.expression == E.Happy) ? 1 : 0;
                hops += (watcher.joyUntil > Date.now()) ? 1 : 0;
            }
        }
        expect(watched).toBeGreaterThan(0);
        expect(words.length).toBeGreaterThan(0);
        expect(words.every(isSaidOfLoss)).toBe(true);
        expect(sad).toBeGreaterThan(0);
        expect(glad).toBe(0);
        expect(hops).toBe(0);
    });

    // What frightens pets, each as whoever plays them tells them of it.
    const FRIGHTS = Object.entries({attack: PET_ATTACK_FRIGHT, burst: PET_BLAST_FRIGHT, bounce: PET_BOUNCE_FRIGHT,
        gust: PET_GUST_FRIGHT});

    it("takes fright the less the farther off it is, though near the whole of it a good way off, and none from as far as "
        + "that carries to one so brave", () => {
        const RADIUS = 10;
        const shares = [0, 0.25, 0.5, 0.75, 0.99].map(way => PetBehaviorUtil.getFrightShare(way * RADIUS, RADIUS));
        expect(shares[0]).toBe(1);
        expect(shares[2]).toBeGreaterThanOrEqual(0.7);
        shares.slice(1).forEach((share, i) => expect(share).toBeLessThan(shares[i]));
        expect(shares[4]).toBeGreaterThan(0);
        for (const [distance, radius] of [[RADIUS, RADIUS], [3 * RADIUS, RADIUS], [RADIUS, 0], [0, 0]])
            expect(PetBehaviorUtil.getFrightShare(distance, radius)).toBe(0);

        for (const [name, fright] of FRIGHTS)
        {
            PET_FRIGHT_RADIUS_BY_BRAVERY.forEach((radius, bravery) => {
                const feltAt = (distance: number) => frighten(behave(identity("Rex", {bravery})), distance, fright);
                const reach = fright.reach * radius;
                const whole = feltAt(0) ?? {anger: 0, horror: 0};
                for (const distance of [0.5 * reach, 0.999 * reach, 1.001 * reach, 2 * reach])
                {
                    const felt = feltAt(distance);
                    const share = PetBehaviorUtil.getFrightShare(distance, reach);
                    expect(felt != undefined, `${name} ${distance} units from one of bravery ${bravery}`).toBe(distance < reach);
                    expect(felt?.anger ?? 0).toBeCloseTo(share * whole.anger, 9);
                    expect(felt?.horror ?? 0).toBeCloseTo(share * whole.horror, 9);
                }
            });
        }
    });

    it.skipIf(!(PET_BOUNCE_FRIGHT.reach > 0))("takes fright at a cannon ball's bounce as at its burst, by the share of "
        + "that one's force and of how far it carries that a bounce has", () => {
        PET_FRIGHT_RADIUS_BY_BRAVERY.forEach((radius, bravery) => {
            for (const way of [0, 0.3, 0.6, 0.9])
            {
                const distance = way * PET_BLAST_FRIGHT.reach * radius;
                const burst = frighten(behave(identity("Rex", {bravery})), distance, PET_BLAST_FRIGHT)!;
                const bounce = frighten(behave(identity("Rex", {bravery})), PET_BOUNCE_FRIGHT_SHARE.reach * distance,
                    PET_BOUNCE_FRIGHT)!;
                expect(bounce.anger).toBeCloseTo(PET_BOUNCE_FRIGHT_SHARE.force * burst.anger, 9);
                expect(bounce.horror).toBeCloseTo(PET_BOUNCE_FRIGHT_SHARE.force * burst.horror, 9);
            }
        });
    });

    it("frightened, panics if that leaves it with horror enough, runs from there if with less, and shies away from it if "
        + "with less still, however brave", () => {
        for (const [name, fright] of FRIGHTS)
        {
            PET_FRIGHT_RADIUS_BY_BRAVERY.forEach((radius, bravery) => {
                for (const horrorBefore of [0, 0.3, 0.6])
                {
                    for (const way of [0.1, 0.5, 0.9])
                    {
                        const b = behave(identity("Rex", {bravery}), {horror: horrorBefore});
                        b.nextWanderAt = Infinity;
                        const roused = frighten(b, way * fright.reach * radius, fright)?.horror ?? 0;
                        takeIn(b);
                        const {horror} = b.needs;
                        expect(horror).toBeCloseTo(Math.min(1, horrorBefore + roused), 9);
                        expect(b.action, `${name}, bravery ${bravery}, horror ${horrorBefore} before and ${horror} after`)
                            .toBe((horror >= PET_PANIC_START) ? A.Panic : (horror >= FLEE_HORROR) ? A.Flee : A.Shy);
                    }
                }
            });
        }
    });

    // (A fright that leaves it with no horror at all is one too slight to run from.)
    it.skipIf(!(FLEE_HORROR > 0))("shies away from a fright too slight to run from, however brave: starts, shows the room "
        + "it looks to where the fright came from, backs off from there a little way, scared, and is done with it after a "
        + "moment", () => {
        const E = FaceExpressionEnumMap;
        const BEAT_SECONDS = 0.1;
        PET_FRIGHT_RADIUS_BY_BRAVERY.forEach((radius, bravery) => {
            for (const draw of [0, 0.999])
            {
                const label = `bravery ${bravery}, draw ${draw}`;
                const b = behave(identity("Rex", {bravery}));
                b.nextWanderAt = Infinity;
                const from = {...b.at};
                // East of it, as it faces north.
                frighten(b, 0.5 * radius, SLIGHT_FRIGHT);
                holdDraw(draw, () => takeIn(b));
                expect(b.action, label).toBe(A.Shy);
                // (To within what a time as late as now keeps of a fraction of a millisecond.)
                expect(b.actionUntil - Date.now(), label)
                    .toBeCloseTo(PET_SHY_MS[0] + draw * (PET_SHY_MS[1] - PET_SHY_MS[0]), 2);
                expect(b.expression, label).toBe(E.Surprised);
                expect(b.turning, label).toBe(false);
                expect(PetBehaviorUtil.getShownState(b).facing, label).toBe(90);
                expect(PetBehaviorUtil.getShownState(b).upset, label).toBe(PetUpsetEnumMap.None);
                // Due west, at the point of the grid nearest so far off.
                expect(b.path, label).toHaveLength(1);
                const end = b.path[0];
                const backOff = Math.hypot(end.x - from.x, end.z - from.z);
                expect(end.x, label).toBeLessThan(from.x);
                expect(end.z, label).toBe(from.z);
                expect(Math.abs(backOff - PET_SHY_DISTANCE), label).toBeLessThanOrEqual(0.5 * VOXEL_CELL_SIZE + 1e-9);

                const until = b.actionUntil;
                while (Date.now() + 1000 * BEAT_SECONDS < until)
                {
                    liveMoving(b, BEAT_SECONDS, BEAT_SECONDS);
                    expect(b.action, label).toBe(A.Shy);
                    expect(b.turning, label).toBe(false);
                    expect(PetBehaviorUtil.getShownState(b).facing, label).toBe(90);
                    expect(b.expression, label).toBe((Date.now() < b.startledUntil) ? E.Surprised : E.Scared);
                }
                liveMoving(b, 2 * BEAT_SECONDS, BEAT_SECONDS);
                expect(b.action, label).toBe(A.Idle);
                expect(b.at.x, label).toBeLessThan(from.x);
                expect(Math.hypot(b.at.x - from.x, b.at.z - from.z), label).toBeLessThanOrEqual(backOff + 1e-6);
            }
        });
    });

    it.skipIf(!(FLEE_HORROR > 0))("shying away from a fright, backs off to no place a fan's wind lifts it at", () => {
        // Where it would back off to, straight away from the fright.
        addFloorFan({...PET_FLOOR, x: PET_FLOOR.x - PET_SHY_DISTANCE});
        const b = behave();
        b.nextWanderAt = Infinity;
        const apart = 0.5 * PET_FRIGHT_RADIUS_BY_BRAVERY[MIDDLE_LEVEL];
        frighten(b, apart, SLIGHT_FRIGHT);
        takeIn(b);
        expect(b.action).toBe(A.Shy);
        expect(b.path.length).toBeLessThanOrEqual(1);
        for (const point of b.path)
        {
            expect(isLiftedAt(PetBodyUtil.getStandingPos(point))).toBe(false);
            expect(Math.hypot(point.x - (PET_FLOOR.x + apart), point.z - PET_FLOOR.z)).toBeGreaterThan(apart);
        }
    });

    it.skipIf(!(FLEE_HORROR > 0) || REACTION_SECONDS * 1000 + PET_START_MS[1] >= PET_ANSWER_WAIT_MS)("held by a talk, only "
        + "starts at a fright too slight to run from, and stays turned to whoever spoke to it", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 2, y: STANDING_Y, z: PET_FLOOR.z});
        const b = behave();
        b.nextWanderAt = Infinity;
        PetBehaviorUtil.attend(b, surroundings(), harness.getPlayerObject(speaker.user.id)!.objectId);
        live(b, REACTION_SECONDS);
        expect(b.action).toBe(A.Chat);
        frighten(b, -0.5 * PET_FRIGHT_RADIUS_BY_BRAVERY[MIDDLE_LEVEL], SLIGHT_FRIGHT);
        takeIn(b);
        expect(b.action).toBe(A.Chat);
        expect(b.path).toEqual([]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Surprised);
        expect(PetBehaviorUtil.getShownState(b).upset).toBe(PetUpsetEnumMap.None);
    });

    it.skipIf(!CAN_FLEE)("runs from a fright on a way from where it would come down, while a fan's wind holds it off its feet", () => {
        const b = behave(identity(), {horror: FLEEING_HORROR});
        b.at = {...PET_FLOOR, y: PET_FLOOR.y + 4 * COLLISION_LAYER_HEIGHT};
        frighten(b, 0, SLIGHT_FRIGHT);
        takeIn(b);
        expect(b.action).toBe(A.Flee);
        expect(b.path.length).toBeGreaterThan(0);
        expect(b.path.every(point => point.y == PET_FLOOR.y)).toBe(true);
        const end = b.path[b.path.length - 1];
        expect(Math.hypot(end.x - PET_FLOOR.x, end.z - PET_FLOOR.z)).toBeGreaterThan(1);
    });

    it(`bounces in a fan's wind that holds it up ${PET_WIND_BOUNCES.join(" to ")} times, doing nothing else, then steps `
        + "out of it: to the nearest place no wind lifts, as it faces", () => {
        addFloorFan(PET_FLOOR);
        expect(isLiftedAt(PetBodyUtil.getStandingPos(PET_FLOOR))).toBe(true);
        for (const facing of [0, 90, 180, 270])
        {
            const b = behave();
            b.nextWanderAt = Infinity;
            b.facing = facing;
            const {bouncesBeforeSettingOff} = liveInWind(b, (PET_WIND_BOUNCES[1] + 1) * BOUNCE_SECONDS, true);
            expect(bouncesBeforeSettingOff).toBeGreaterThanOrEqual(PET_WIND_BOUNCES[0]);
            expect(bouncesBeforeSettingOff).toBeLessThanOrEqual(PET_WIND_BOUNCES[1]);
            expect(b.action).toBe(A.Wander);
            const end = b.path[b.path.length - 1];
            expect(isLiftedAt(PetBodyUtil.getStandingPos(end))).toBe(false);
            // Out of the wind wherever it stops on its way there (see REACHED_DISTANCE), and with none such a step of the grid
            // nearer.
            const away = Math.hypot(end.x - PET_FLOOR.x, end.z - PET_FLOOR.z);
            const shortOfEnd = (by: number) => PetBodyUtil.getStandingPos({x: end.x - (end.x - PET_FLOOR.x) * by / away,
                y: end.y, z: end.z - (end.z - PET_FLOOR.z) * by / away});
            expect(isLiftedAt(shortOfEnd(REACHED_DISTANCE))).toBe(false);
            expect(isLiftedAt(shortOfEnd(VOXEL_CELL_SIZE + REACHED_DISTANCE))).toBe(true);
            // Off at once, whichever way that is, turning to nothing, and shown so.
            const velocity = PetBehaviorUtil.steer(b, 0.1);
            expect(Math.hypot(velocity.x, velocity.z)).toBeGreaterThan(0);
            expect(b.facing).toBe(facing);
            expect(PetBehaviorUtil.getShownState(b).facing).toBe(facing);
        }
    });

    it("held against a ceiling by a fan's wind, bouncing no more, steps out of it all the same after a while", () => {
        addFloorFan(PET_FLOOR);
        const b = behave();
        b.nextWanderAt = Infinity;
        b.at = {...PET_FLOOR, y: PET_FLOOR.y + BOUNCE_HEIGHT};
        live(b, PET_WIND_BOUNCE_MS / 1000 - 1);
        expect(b.path).toEqual([]);
        live(b, 1.2);
        expect(b.action).toBe(A.Wander);
        expect(isLiftedAt(PetBodyUtil.getStandingPos(b.path[b.path.length - 1]))).toBe(false);
    });

    it("worn out, bounces in a fan's wind all the same, walks out of it, and only then lies down", () => {
        addFloorFan(PET_FLOOR);
        const b = behave(identity(), {fatigue: 1});
        b.nextWanderAt = Infinity;
        PetBehaviorUtil.takePush(b, surroundings());
        const {bouncesBeforeSettingOff} = liveInWind(b, (PET_WIND_BOUNCES[1] + 1) * BOUNCE_SECONDS + 3);
        expect(bouncesBeforeSettingOff).toBeGreaterThanOrEqual(PET_WIND_BOUNCES[0]);
        expect(b.action).toBe(A.Sleep);
        expect(isLiftedAt(PetBodyUtil.getStandingPos(b.at))).toBe(false);
    });

    it("called to stand where a fan's wind holds it up, bounces in it a few times, and then steps out of it", async () => {
        addFloorFan(PET_FLOOR);
        // Past the fan from the pet, which stops short of whoever called it, over the fan.
        const caller = await join("a-caller", {x: PET_FLOOR.x + PET_APPROACH_DISTANCE, y: STANDING_Y, z: PET_FLOOR.z});
        const b = behave(identity("Rex"), {}, "an-owner", {x: PET_FLOOR.x - 4, y: 0, z: PET_FLOOR.z});
        b.nextWanderAt = Infinity;
        PetBehaviorUtil.hear(b, surroundings(), caller.user.id, "Rex!");
        const {bouncesBeforeSettingOff} = liveInWind(b, 20);
        expect(bouncesBeforeSettingOff).toBeGreaterThanOrEqual(PET_WIND_BOUNCES[0]);
        expect(isLiftedAt(PetBodyUtil.getStandingPos(b.at))).toBe(false);
        expect(Math.hypot(b.at.x - PET_FLOOR.x, b.at.z - PET_FLOOR.z)).toBeLessThan(3);
    });

    it("bouncing in a fan's wind, turns to whoever speaks to it all the same", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 3, y: STANDING_Y, z: PET_FLOOR.z});
        addFloorFan(PET_FLOOR);
        const b = behave();
        b.nextWanderAt = Infinity;
        liveInWind(b, BOUNCE_SECONDS);
        expect(b.path).toEqual([]);
        PetBehaviorUtil.attend(b, surroundings(), harness.getPlayerObject(speaker.user.id)!.objectId);
        liveInWind(b, REACTION_SECONDS);
        expect(b.action).toBe(A.Chat);
    });

    it("caught in a fan's wind while it owes someone an answer, says it first, and only then steps out", async () => {
        const speaker = await join("a-speaker", {x: PET_FLOOR.x + 3, y: STANDING_Y, z: PET_FLOOR.z});
        const speakerObjectId = harness.getPlayerObject(speaker.user.id)!.objectId;
        const b = behave();
        b.nextWanderAt = Infinity;
        PetBehaviorUtil.attend(b, surroundings(), speakerObjectId);
        live(b, REACTION_SECONDS);
        expect(b.action).toBe(A.Chat);
        addFloorFan(PET_FLOOR);
        live(b, 1);
        expect(b.action).toBe(A.Chat);
        PetBehaviorUtil.answer(b, surroundings(), speakerObjectId, {text: "Never better!", mood: 1});
        const {said} = liveInWind(b, 20);
        expect(said).toContain("Never better!");
        expect(isLiftedAt(PetBodyUtil.getStandingPos(b.at))).toBe(false);
    });

    it("looks surprised for as long as a fan's wind holds it up", () => {
        addFloorFan(PET_FLOOR);
        const b = behave();
        b.nextWanderAt = Infinity;
        liveInWind(b, 2 * BOUNCE_SECONDS);
        expect(b.path).toEqual([]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Surprised);
    });

    it("held up by the edge of a fan's wind, though the point of the grid it would come down on is clear of it, bounces in "
        + "it all the same, surprised, and then steps out of it", () => {
        addFloorFan(PET_FLOOR);
        const voxels = surroundings().voxels;
        const lifted = (feet: Vec3) => isLiftedAt(PetBodyUtil.getStandingPos(feet));
        const pointOf = (feet: Vec3) => VoxelPathUtil.toWorld(
            VoxelPathUtil.findStandingVertexNear(voxels, feet, 1, undefined, PET_WALKER)!);
        // East of the fan, where the wind has hold of a body but none of one at its point.
        let edge: Vec3 | undefined = undefined;
        for (let way = 0; way < 2 && edge == undefined; way += 0.01)
        {
            const feet = {...PET_FLOOR, x: PET_FLOOR.x + way};
            if (lifted(feet) && !lifted(pointOf(feet)))
                edge = feet;
        }
        expect(edge).toBeDefined();
        const b = behave(identity(), {}, "an-owner", edge!);
        b.nextWanderAt = Infinity;
        const {bouncesBeforeSettingOff} = liveInWind(b, (PET_WIND_BOUNCES[1] + 1) * BOUNCE_SECONDS, true);
        expect(bouncesBeforeSettingOff).toBeGreaterThanOrEqual(PET_WIND_BOUNCES[0]);
        expect(bouncesBeforeSettingOff).toBeLessThanOrEqual(PET_WIND_BOUNCES[1]);
        expect(b.expression).toBe(FaceExpressionEnumMap.Surprised);
        expect(lifted(b.path[b.path.length - 1])).toBe(false);
        liveInWind(b, 3);
        expect(lifted({...b.at, y: PET_FLOOR.y})).toBe(false);
    });

    it("watching someone build, stands nowhere a fan's wind lifts it, though the best place to watch from is there", async () => {
        const owner = await join("an-owner", OWNER_SPOT);
        setActivity(owner, SpeakerActivityEnumMap.Editing);
        // A block built over and over, watched from the east; and a fan where the pet would best watch it from, beside it
        // and a little beyond as they see it, on the pet's side.
        const at = {x: PET_FLOOR.x, y: 0.25, z: PET_FLOOR.z};
        const viewFrom = {x: PET_FLOOR.x + 6, y: 3, z: PET_FLOOR.z};
        addFloorFan({x: PET_FLOOR.x - 2, y: 0, z: PET_FLOOR.z + 3.5});
        const b = behave(identity("Rex", {dependence: MIDDLE_LEVEL}), {}, owner.user.id,
            {x: PET_FLOOR.x - 3, y: 0, z: PET_FLOOR.z + 8});
        keepToItself(b);
        let watched = false;
        let held = 0;
        for (let i = 0; i < 20; ++i)
        {
            PetBehaviorUtil.noticeEdit(b, surroundings(), "blockAdded", at, owner.user.id, viewFrom);
            for (let beat = 0; beat < 10; ++beat)
            {
                liveInWind(b, 0.2);
                watched ||= b.action == A.Watch && b.path.length == 0;
                if (watched && b.path.length == 0 && isLiftedAt(PetBodyUtil.getStandingPos({...b.at, y: PET_FLOOR.y})))
                    ++held;
            }
        }
        expect(watched).toBe(true);
        expect(b.action).toBe(A.Watch);
        expect(held).toBe(0);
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

    it(`climbs ${PET_CLIMB_LAYERS} blocks at a step, on its ways as in its body`, () => {
        expect(PET_WALKER.climbLayers).toBe(PET_CLIMB_LAYERS);
        expect(PET_WALKER.bodyLayers).toBe(Math.ceil(PET_BODY_HEIGHT / COLLISION_LAYER_HEIGHT));
        expect(PetTypeConfigUtil.getComponents().collider!.maxClimbableHeight)
            .toBeGreaterThanOrEqual(PET_CLIMB_LAYERS * COLLISION_LAYER_HEIGHT);
        expect(PetTypeConfigUtil.getComponents().collider!.maxClimbableHeight)
            .toBeLessThan((PET_CLIMB_LAYERS + 1) * COLLISION_LAYER_HEIGHT);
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

    // Where a wander sets off for, from a place on a floor, a pet's first: a stroll of its own at once, or, far from
    // whoever it keeps to, going after them once it does.
    function wanderEnd(who: PetIdentity, ownerUserID: string, from: Vec3): Vec3
    {
        const b = behave(who, {}, ownerUserID, from);
        b.nextWanderAt = Date.now();
        b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt = Infinity;
        for (let elapsed = 0; elapsed < REACTION_SECONDS + PET_FOLLOW_STAGGER_MS / 1000 && b.path.length == 0; elapsed += 0.2)
            live(b, 0.2);
        expect(b.path.length).toBeGreaterThan(0);
        return b.path[b.path.length - 1];
    }

    it.skipIf(PET_OTHER_FLOOR_CHANCE_BY_CURIOSITY.some(chance => chance <= 0))(
        "wanders up and down a stair, whichever floor its owner is on, however curious it is", async () => {
        // A stair a block a step, three units wide, up to the upper floor (feet at its slab's top), through an opening
        // in the slab over all of it but its top step.
        const voxels = getRoom().voxelGrid.voxels;
        expect(VoxelQueryUtil.isVoxelBlockPresentAt(voxels, 20, 20, STOREY_FLOOR_COLLISION_LAYER)).toBe(true);
        for (let row = 26; row < 32; ++row)
        {
            for (let step = 0; step <= STOREY_FLOOR_COLLISION_LAYER; ++step)
            {
                const voxel = VoxelQueryUtil.getVoxel(voxels, row, 30 + step)!;
                for (let layer = 0; layer <= step; ++layer)
                    voxel.blockLayerMask |= 1 << layer;
            }
            for (let col = 26; col < 30 + STOREY_FLOOR_COLLISION_LAYER; ++col)
                VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask &= ~(1 << STOREY_FLOOR_COLLISION_LAYER);
        }
        const upperFloorY = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;
        const owner = await join("an-owner", {x: 12, y: STANDING_Y, z: 17.5});
        for (const curiosity of [0, TOP_LEVEL])
        {
            const who = identity("Rex", {dependence: MIDDLE_LEVEL, curiosity, sociability: 0});
            // Strolls until one ends on the other floor, as more than half of those that try it do: up to so many that
            // none of them doing so is out of the question.
            const getsThere = (from: Vec3, isThere: (end: Vec3) => boolean) => {
                for (let i = 0; i < 40 / PET_OTHER_FLOOR_CHANCE_BY_CURIOSITY[curiosity]; ++i)
                {
                    if (isThere(wanderEnd(who, owner.user.id, from)))
                        return true;
                }
                return false;
            };
            expect(getsThere({x: 13, y: 0, z: 14.5}, end => end.y > upperFloorY - 0.5), `curiosity ${curiosity}, up`)
                .toBe(true);
            expect(getsThere({x: 20.5, y: upperFloorY, z: 14.5}, end => end.y < 0.5), `curiosity ${curiosity}, down`)
                .toBe(true);
        }
    });

    it("the more curious wanders the farther off, the less curious the nearer", () => {
        const from = {x: 16, y: 0, z: 20};
        const meanSpan = (curiosity: number) => {
            const who = identity("Rex", {dependence: 0, curiosity, sociability: 0});
            const ends = evenDraws(40).map(draw => holdDraw(draw, () => wanderEnd(who, "nobody-here", from)));
            return ends.reduce((total, end) => total + Math.hypot(end.x - from.x, end.z - from.z), 0) / ends.length;
        };
        expect(meanSpan(TOP_LEVEL)).toBeGreaterThan(1.5 * meanSpan(0));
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

    it("is drawn at each step of rust, and as scrap, at the tin's age its script measures for the share that step rusts", () => {
        const script = path.resolve(__dirname, "../../../dev/scripts/graphics/measurePetRust.js");
        const printed = /^RUST_AGES = (\[.*\])$/m.exec(execFileSync(process.execPath, [script]).toString());
        const measured: number[] = JSON.parse(printed![1]);
        const parts = PetCompositionUtil.buildParts();
        const drawn: number[] = [];
        for (let rust = 0; rust < PET_RUST_LEVELS; ++rust)
        {
            PetCompositionUtil.pose(parts, rust, PET_RUST_LEVELS, PET_BATTERY_LEVELS, FaceExpressionEnumMap.Neutral, false, false);
            drawn.push(parts[C.baseIndex].rust!);
        }
        PetCompositionUtil.poseScrap(parts);
        drawn.push(parts[C.baseIndex].rust!);
        expect(drawn.length).toBe(measured.length);
        drawn.forEach((age, step) => expect(age).toBeCloseTo(measured[step], 4));
    });

    it("is painted the color it was generated with, but for its face, wheels and labels, and prints in an ink that shows on it", () => {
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
            for (let i = 0; i < C.numWheels; ++i)
                expect(parts[C.firstWheelIndex + i].color).toEqual(C.wheelColor);
            for (let i = 0; i < C.numLabels; ++i)
                expect(parts[C.firstLabelIndex + i].color).toEqual(C.labelColor);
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
        expect(PetCompositionUtil.getPrintInk({x: 0, y: 0, z: 0})).toEqual(C.lightInkColor);
        expect(PetCompositionUtil.getPrintInk({x: 255, y: 255, z: 255})).toEqual(C.inkColor);
    });

    it("has a label of its own color under the box its name is printed in, front and back, just short of the print", () => {
        const parts = PetCompositionUtil.buildParts();
        const plates = PetCompositionUtil.getPlates();
        expect(C.numLabels).toBe(plates.length);
        plates.forEach((plate, i) => {
            const label = parts[C.firstLabelIndex + i];
            expect(label.color).toEqual(C.labelColor);
            expect(label.color).not.toEqual(C.bodyColor);
            // Within the plate, as wide as the box and as high, on the plate's side of the body.
            expect(label.scale.x).toBeCloseTo((C.nameBox.right - C.nameBox.left) * plate.size.x, 6);
            expect(label.scale.y).toBeCloseTo((C.nameBox.bottom - C.nameBox.top) * plate.size.y, 6);
            expect(Math.abs(label.offset.y - plate.offset.y) + 0.5 * label.scale.y).toBeLessThanOrEqual(0.5 * plate.size.y);
            const front = Math.sign(plate.dir.z) * (label.offset.z + Math.sign(plate.dir.z) * 0.5 * label.scale.z);
            expect(front).toBeGreaterThan(0.5 * PET_BODY_WIDTH);
            expect(front).toBeLessThan(Math.abs(plate.offset.z));
        });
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

    it("with a crowd about the spot, a pet looks for room farther off the longer it has waited", async () => {
        const owner = await join("an-owner");
        const entrance = PetEntranceUtil.create(getRoom(), harness.getPlayerObject(owner.user.id)!.transform,
            ["petAAAA1"], Date.now());
        // A ring of pets about the owner, close enough that no pet fits between any two of them.
        const feet = PetBodyUtil.getFeet(entrance.spot.pos);
        let crowd = 0;
        for (const dx of [-1, 0, 1])
        {
            for (const dz of [-1, 0, 1])
            {
                const body = petSignal(ADMIN, `petBBBB${++crowd}`, identity("Rex", {}, 1),
                    {x: feet.x + dx, y: feet.y, z: feet.z + dz}, SERVER_PET_TYPE_INDEX);
                expect(dx == 0 && dz == 0 || ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, body)).toBe(true);
            }
        }
        const start = Date.now();
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, start + PET_ENTRANCE_PATIENCE_MS)).toBeUndefined();
        const next = PetEntranceUtil.takeNext(getRoom(), entrance, start + 2 * PET_ENTRANCE_PATIENCE_MS);
        expect(next?.petId).toBe("petAAAA1");
        expect(PetEntranceUtil.isFree(getRoom(), next!.pos)).toBe(true);
        expect(next!.pos.y).toBe(entrance.spot.pos.y);
    });

    it("the spot is in front of the door its owner came in by, wherever along the walk out of it they are found, and pets set out from behind it, facing out of it", async () => {
        await join("a-stranger", STRANGER_SPOT);
        const door = getObjects(ObjectTypeConfigMap.getIndexByType("Door"))[0];
        const behind = DoorEntranceUtil.getArrivalTransform(getRoom(), door);
        const end = DoorEntranceUtil.getWalk(getRoom(), behind.pos)!.to;
        expect(Math.hypot(end.x - behind.pos.x, end.z - behind.pos.z)).toBeGreaterThan(0.5);
        const standAt = (playerPos: Vec3) => PetBodyUtil.getStandingPos({x: playerPos.x, y: behind.pos.y - STANDING_Y, z: playerPos.z});
        const near = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-9;
        const turnedAbout = {x: -behind.dir.x, y: behind.dir.y, z: -behind.dir.z};
        // Behind the door still, half-way out of it, or at the end of the walk, pushed a little aside; facing into the
        // room or turned about (one out of battery turns too slowly to turn about in the wall in time).
        for (const [share, aside] of [[0, 0], [0.5, 0], [1, 0.2]])
        {
            const along = {x: end.x - behind.pos.x, z: end.z - behind.pos.z};
            const at = {x: behind.pos.x + along.x * share + along.z * aside, y: behind.pos.y,
                z: behind.pos.z + along.z * share - along.x * aside};
            for (const dir of [behind.dir, turnedAbout])
            {
                const found = PetEntranceUtil.create(getRoom(), new ObjectTransform(at, dir, {...UNIT_VEC3}), [], Date.now());
                expect(near(found.spot.pos, standAt(end))).toBe(true);
                expect(near(found.from!, standAt(behind.pos))).toBe(true);
                expect(NpcFacingUtil.getDegreesOff(behind.pos, NpcFacingUtil.getDir(found.spot.facing), end)).toBe(0);
            }
        }
        // Anyone put down anywhere else has their pets come in right there, from nowhere, looking their way.
        const elsewhere = PetEntranceUtil.create(getRoom(), new ObjectTransform({...OWNER_SPOT}, turnedAbout, {...UNIT_VEC3}), [],
            Date.now());
        expect(elsewhere.spot.pos).toEqual(PetBodyUtil.getStandingPos({...OWNER_SPOT, y: 0}));
        expect(elsewhere.spot.facing).toBe(PetBodyUtil.getFacing(turnedAbout));
        expect(elsewhere.from).toBeUndefined();
        expect(PetEntranceUtil.isFree(getRoom(), standAt(end))).toBe(true);
    });

    it("a pet comes in on the spot at once, once nobody stands there", async () => {
        const owner = await join("an-owner");
        const arrival = {...harness.getPlayerObject(owner.user.id)!.transform};
        const entrance = PetEntranceUtil.create(getRoom(), new ObjectTransform({...arrival.pos}, {...arrival.dir}, {...UNIT_VEC3}),
            ["petAAAA1"], Date.now());
        moveTo(owner, STRANGER_SPOT);
        expect(PetEntranceUtil.takeNext(getRoom(), entrance, Date.now()))
            .toEqual({petId: "petAAAA1", pos: entrance.spot.pos, way: []});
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

    it("on its way in a pet does nothing else, with or without a charge, and then looks about it as one just come", async () => {
        await harness.loadRoom(HUB_ID);
        const spot = {x: PET_FLOOR.x, y: 0, z: PET_FLOOR.z - 1};
        for (const energy of [1, 0])
        {
            // It faces north, the way it is to go; and is far gone in a fright, which would have it run about.
            const b = behave(identity("Rex"), {energy, horror: 1});
            PetBehaviorUtil.enter(b, [spot], Date.now());
            let seconds = 0;
            for (; seconds < 10 && b.enteringUntil > 0; seconds += 0.05)
            {
                const velocity = PetBehaviorUtil.steer(b, 0.05);
                // Straight there, without a turn or a stop.
                if (b.path.length > 0)
                    expect(velocity.z).toBeLessThan(0);
                b.at = {x: b.at.x + velocity.x * 0.05, y: b.at.y, z: b.at.z + velocity.z * 0.05};
                live(b, 0.05, 0.05);
                if (b.enteringUntil > 0)
                    expect(b.action).toBe(A.Idle);
            }
            expect(seconds).toBeLessThan(2);
            expect(Math.hypot(b.at.x - spot.x, b.at.z - spot.z)).toBeLessThan(0.2);
            // In, it takes fright as it would have, if it has the charge for it.
            expect(b.action).toBe((energy > 0) ? A.Panic : A.Idle);
        }

        // One that can't get there is left where it is before long, to do as it likes.
        const stuck = behave();
        PetBehaviorUtil.enter(stuck, [spot], Date.now());
        live(stuck, PET_ENTERING_TIMEOUT_MS / 1000 - 0.5);
        expect(stuck.enteringUntil).toBeGreaterThan(0);
        live(stuck, 1);
        expect(stuck.enteringUntil).toBe(0);
        // None is given for a pet put down where it is bound.
        const put = behave();
        PetBehaviorUtil.enter(put, [], Date.now());
        expect(put.enteringUntil).toBe(0);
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
        // In mid-air, or inside a block.
        expect(add(user, petSignal(user.user, "petAAAA1", identity(), {x: PET_FLOOR.x, y: 30, z: PET_FLOOR.z}))).toBe(false);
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

    it("is its owner's to take away once it is scrap", async () => {
        const user = await join("someone", OWNER_SPOT, {}, PET_PRICE_DOLLARS);
        expect(add(user, petSignal(user.user, "petAAAA1"))).toBe(true);
        expect(report(user, {petAAAA1: {...PetNeedsUtil.getFresh(), health: 0}})).toBe(true);
        const [scrap] = getObjects(SCRAP_TYPE_INDEX);
        expect(remove(user, scrap.objectId)).toBe(true);
        expect(dollarsOf(user)).toBe(0);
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

    it("are as many as the room holds, more than any user may own", async () => {
        const cap = ObjectCategoryConfigMap.getMaxCountPerRoom(ServerPetObjectTypeConfig.category);
        expect(cap).toBeGreaterThan(MAX_PETS_PER_USER);
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, (cap + 1) * PET_PRICE_DOLLARS);
        // In rows of sixteen, well apart; the one past the cap refused with its price still in hand.
        for (let i = 0; i <= cap; ++i)
        {
            expect(add(admin, petSignal(admin.user, `petBBB${String(i).padStart(2, "0")}`, identity("Rex", {}, 1),
                {x: 4.5 + 1.5 * (i % 16), y: 0, z: 22.5 + 1.5 * Math.floor(i / 16)}, SERVER_PET_TYPE_INDEX))).toBe(i < cap);
        }
        expect(dollarsOf(admin)).toBe(PET_PRICE_DOLLARS);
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

    it("are changed by any admin, the sign they were born under too, as an edit of theirs, and played as who they "
        + "then are; no other pet is, nor by anyone else", async () => {
        const admin = await join("an-admin", OWNER_SPOT, {userType: UserTypeEnumMap.Admin}, 2 * PET_PRICE_DOLLARS);
        const otherAdmin = await join("another-admin", STRANGER_SPOT, {userType: UserTypeEnumMap.Admin});
        const member = await join("a-member", {x: 20.5, y: STANDING_Y, z: 12.5}, {}, PET_PRICE_DOLLARS);
        const was = identity("Rex", {zodiac: NUM_ZODIAC_SIGNS - 1}, 2, 1);
        expect(add(admin, petSignal(admin.user, "petAAAA1", was, PET_FLOOR, SERVER_PET_TYPE_INDEX))).toBe(true);
        expect(add(admin, petSignal(admin.user, "petAAAA3", identity("Tin", {}, 1), {x: 14.5, y: 0, z: 20.5},
            SERVER_PET_TYPE_INDEX))).toBe(true);
        for (let i = 0; i < 5; ++i)
            flush();
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")?.health).toBe(PET_FIXED_HEALTHS[1]);

        const changeSignal = (petId: string, who: string) => new SetObjectMetadataSignal(HUB_ID, petId,
            ObjectMetadataKeyEnumMap.PetIdentity, who);
        const change = (user: ConnectedUser, petId: string, who: string) =>
            ServerObjectManager.onSetObjectMetadataSignalReceived(user.socketUserContext, changeSignal(petId, who));
        const is: PetIdentity = {name: "Max", colorIndex: ColorUtil.getPaletteSize(PET_COLOR_PALETTE_NAME) - 1,
            fixedHealthLevel: PET_FIXED_HEALTHS.length, fixedEnergyLevel: PET_FIXED_ENERGIES.length,
            traits: {dependence: 0, sociability: TOP_LEVEL, aggressiveness: 0, bravery: TOP_LEVEL, curiosity: 0, zodiac: 0}};
        expect(is.traits.zodiac).not.toBe(was.traits.zodiac);

        // Not by anyone but an admin; nor into one nameless, left to run down, or not as it is stored.
        expect(change(member, "petAAAA1", PetIdentityUtil.encode(is))).toBe(false);
        for (const refused of [{...is, name: ""}, {...is, fixedHealthLevel: 0}, {...is, fixedEnergyLevel: 0}])
            expect(change(otherAdmin, "petAAAA1", PetIdentityUtil.encode(refused))).toBe(false);
        expect(change(otherAdmin, "petAAAA1", `${PetIdentityUtil.encode(is)}  `)).toBe(false);
        expect(PetIdentityUtil.getObjectIdentity(getRoom().objectById["petAAAA1"])).toEqual(was);
        // A pet that follows its owner stays who it was generated as, whoever asks.
        expect(add(member, petSignal(member.user, "petAAAA2", identity("Bo"), OTHER_PET_FLOOR))).toBe(true);
        for (const user of [member, otherAdmin])
            expect(change(user, "petAAAA2", PetIdentityUtil.encode(identity("Bob")))).toBe(false);

        // Sent as a browser sends it, it is paid for as an edit, not as a browser's word of a pet it plays; and as an
        // edit it is told to the pets the server plays, but to the pet itself, which has no word on it.
        forget(member);
        const budgets = () => (["edit", "petSignals"] as const).map(kind => UserBudgetUtil.getLevel(otherAdmin.user.id, kind));
        const [edits, petSignals] = budgets();
        const noticed = vi.spyOn(PetBehaviorUtil, "noticeEdit");
        const bufferState = EncodingUtil.startEncoding();
        changeSignal("petAAAA1", PetIdentityUtil.encode(is)).encode(bufferState);
        expect(await UserSignalDispatchUtil.dispatch(otherAdmin.socketUserContext, "setObjectMetadataSignal",
            EncodingUtil.endEncoding(bufferState))).toBe(true);
        expect(budgets()).toEqual([edits - 1, petSignals]);
        expect(noticed.mock.calls.map(([b, , kind]) => `${b.objectId} ${kind}`)).toEqual(["petAAAA3 objectChanged"]);
        expect(PetIdentityUtil.getObjectIdentity(getRoom().objectById["petAAAA1"])).toEqual(is);
        expect(getPendingSignals(member, "setObjectMetadataSignal").some((signal: SetObjectMetadataSignal) =>
            signal.objectId == "petAAAA1" && signal.metadataKey == ObjectMetadataKeyEnumMap.PetIdentity
            && signal.metadataValue == PetIdentityUtil.encode(is))).toBe(true);

        // The server plays it as who it now is: at the health and the charge that is kept at, which it shows, and
        // which it sells for, to whichever admin removes it.
        for (let i = 0; i < 5; ++i)
            flush();
        expect(PetPlayUtil.getNeeds(getRoom(), "petAAAA1")).toEqual(expect.objectContaining({health: 1, energy: 1}));
        expect(shownOf("petAAAA1").rust).toBe(0);
        expect(shownOf("petAAAA1").batteryLevel).toBe(PET_BATTERY_LEVELS);
        expect(remove(member, "petAAAA1")).toBe(false);
        expect(remove(otherAdmin, "petAAAA1")).toBe(true);
        expect(dollarsOf(otherAdmin)).toBe(PetSaleUtil.getPrice(1));
        expect(dollarsOf(admin)).toBe(0);
        // A pet that follows its owner is theirs alone to sell.
        expect(remove(otherAdmin, "petAAAA2")).toBe(false);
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
});

describe("room pets among the people in their room, played by the server", () => {
    const UPPER_FLOOR_Y = (STOREY_FLOOR_COLLISION_LAYER + 1) * COLLISION_LAYER_HEIGHT;

    // A room's pet of such a nature standing there, as the admin generates one, the room's to play.
    function addRoomPet(petId: string, floor: Vec3, traits: Partial<PetIdentity["traits"]>): void
    {
        expect(ServerObjectManager.addObjectAsServer(getRoom(), ADMIN, petSignal(ADMIN, petId,
            identity(petId, {sociability: 0, aggressiveness: 0, bravery: TOP_LEVEL, ...traits}, PET_FIXED_HEALTHS.length),
            floor, SERVER_PET_TYPE_INDEX))).toBe(true);
    }

    // Where a pet's feet are across the floor plan from a point, and how far above or below it.
    function apart(petId: string, from: Vec3): {across: number, up: number}
    {
        const at = PetBodyUtil.getFeet(getRoom().objectById[petId].transform.pos);
        return {across: Math.hypot(at.x - from.x, at.z - from.z), up: at.y - from.y};
    }

    beforeEach(async () => {
        await harness.loadRoom(HUB_ID);
    });

    it("come to someone who comes in, but for the least dependent, however far off they were, behind a wall or upstairs, "
        + "each setting off in its own time, but soon", async () => {
        // A wall north to south between the west of the room and the rest, open only at its ends; and a stair at the
        // east up to the upper floor, through an opening in the slab over it.
        const voxels = getRoom().voxelGrid.voxels;
        for (let row = 12; row < 52; ++row)
        {
            for (let layer = 0; layer < STOREY_FLOOR_COLLISION_LAYER; ++layer)
                VoxelQueryUtil.getVoxel(voxels, row, 20)!.blockLayerMask |= 1 << layer;
        }
        for (let row = 26; row < 32; ++row)
        {
            for (let step = 0; step <= STOREY_FLOOR_COLLISION_LAYER; ++step)
            {
                for (let layer = 0; layer <= step; ++layer)
                    VoxelQueryUtil.getVoxel(voxels, row, 44 + step)!.blockLayerMask |= 1 << layer;
            }
            for (let col = 40; col < 44 + STOREY_FLOOR_COLLISION_LAYER; ++col)
                VoxelQueryUtil.getVoxel(voxels, row, col)!.blockLayerMask &= ~(1 << STOREY_FLOOR_COLLISION_LAYER);
        }
        // Pets that keep near people, of either dependence, behind the wall, in far corners and upstairs, with only a ghost
        // to play them for.
        await join("an-admin", {x: 16, y: STANDING_Y, z: 4}, {userType: UserTypeEnumMap.Admin,
            playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
        const places: Vec3[] = [{x: 16, y: 0, z: 16}, {x: 28, y: 0, z: 4}, {x: 28, y: 0, z: 28}, {x: 20, y: 0, z: 10},
            {x: 26, y: UPPER_FLOOR_Y, z: 26}, {x: 8, y: UPPER_FLOOR_Y, z: 6}];
        const petIds = places.map((_, i) => `petAAAB${i}`);
        places.forEach((floor, i) => addRoomPet(petIds[i], floor, {dependence: MIDDLE_LEVEL + i % 2, curiosity: 0}));
        // (Each is held to a random draw of its own, so that they differ from one another, but alike in every run.)
        const draws = evenDraws(petIds.length);
        const update = PetBehaviorUtil.update;
        const beats = vi.spyOn(PetBehaviorUtil, "update").mockImplementation((b, s, seconds) =>
            holdDraw(draws[petIds.indexOf(b.objectId)], () => update(b, s, seconds)));
        for (let i = 0; i < 50; ++i)
            holdDraw(0.5, flush);

        // Someone comes in west of the wall, on the lower floor, and stands there.
        const feet = {x: 4, y: 0, z: 16};
        await join("a-comer", {...feet, y: STANDING_Y});
        const leashOf = (petId: string) =>
            PetBehaviorUtil.getLeash(PetIdentityUtil.getObjectIdentity(getRoom().objectById[petId]).traits);
        const near = (petId: string, at: Vec3) =>
            Math.hypot(at.x - feet.x, at.z - feet.z) <= leashOf(petId) + PET_LEASH_SLACK && Math.abs(at.y - feet.y) < 0.5;
        const wasNear = petIds.map(petId => near(petId, PetBodyUtil.getFeet(getRoom().objectById[petId].transform.pos)));
        const setOff = petIds.map(() => Infinity);
        const arrived = petIds.map(() => Infinity);
        for (let flushes = 1; flushes <= 1000 && arrived.includes(Infinity); ++flushes)
        {
            holdDraw(0.5, flush);
            const behaviors = new Map(beats.mock.calls.map(([b]) => [b.objectId, b]));
            petIds.forEach((petId, i) => {
                // Set off: on a way that ends near them, however it winds (or there already, a stroll having taken it).
                const end = behaviors.get(petId)?.pathEnd;
                if (arrived[i] == Infinity && near(petId, PetBodyUtil.getFeet(getRoom().objectById[petId].transform.pos)))
                    arrived[i] = flushes * FLUSH_SECONDS;
                if (setOff[i] == Infinity && ((end != undefined && near(petId, end)) || arrived[i] < Infinity))
                    setOff[i] = flushes * FLUSH_SECONDS;
            });
        }
        // Every one of them got near them, on their floor; those that had to come set off soon, not all at once.
        expect(arrived).not.toContain(Infinity);
        const startedFor = setOff.filter((_, i) => !wasNear[i]);
        expect(startedFor.length).toBeGreaterThan(2);
        expect(Math.max(...startedFor)).toBeLessThanOrEqual(REACTION_SECONDS + PET_FOLLOW_STAGGER_MS / 1000 + FLUSH_SECONDS);
        expect(Math.max(...startedFor) - Math.min(...startedFor)).toBeGreaterThan(1);
    });

    it("keep near someone standing still by how they depend on people, the most dependent the nearest, each within its "
        + "leash of them; and the least dependent goes where it likes", async () => {
        const feet = {x: 16, y: 0, z: 16};
        await join("someone", {...feet, y: STANDING_Y});
        // (Going up to them now and then to follow or hug them, as any pet does, is another matter.)
        const update = PetBehaviorUtil.update;
        vi.spyOn(PetBehaviorUtil, "update").mockImplementation((b, s, seconds) => {
            b.nextAffectionAt = Infinity;
            update(b, s, seconds);
        });
        const kept: {[dependence: number]: number[]} = {};
        // (Curious, the least dependent strolls far enough to show it, as the least curious may keep to a corner.)
        for (const dependence of [0, MIDDLE_LEVEL, TOP_LEVEL])
        {
            const petId = `petAAAC${dependence}`;
            addRoomPet(petId, {x: 15, y: 0, z: 16}, {dependence, curiosity: TOP_LEVEL});
            const distances: number[] = [];
            // A quarter of an hour of it, looked at every second.
            for (let flushes = 1; flushes <= 4500; ++flushes)
            {
                flush();
                if (flushes % 5 == 0)
                    distances.push(apart(petId, feet).across);
            }
            kept[dependence] = distances;
            expect(ServerObjectManager.removeObjectAsServer(getRoom(), ADMIN, new RemoveObjectSignal(HUB_ID, petId))).toBe(true);
        }
        const leashOf = (dependence: number) => PetBehaviorUtil.getLeash(identity("", {dependence}).traits);
        const share = (distances: number[], test: (distance: number) => boolean) =>
            distances.filter(test).length / distances.length;
        const mean = (distances: number[]) => distances.reduce((total, distance) => total + distance, 0) / distances.length;
        for (const dependence of [MIDDLE_LEVEL, TOP_LEVEL])
            expect(share(kept[dependence], distance => distance <= leashOf(dependence) + PET_LEASH_SLACK)).toBeGreaterThan(0.9);
        expect(mean(kept[TOP_LEVEL])).toBeLessThan(mean(kept[MIDDLE_LEVEL]));
        expect(mean(kept[MIDDLE_LEVEL])).toBeLessThan(mean(kept[0]));
        expect(Math.max(...kept[0])).toBeGreaterThan(leashOf(MIDDLE_LEVEL) + PET_LEASH_SLACK);
    });

    // (The room holds a pet farther from its middle than pets look for someone to go up to.)
    it.skipIf(16 + PET_AFFECTION_SIGHT + 1 > 30)("go up to whoever plays near them, to follow or hug them, and to nobody "
        + "farther off than they look for someone", async () => {
        const someone = await join("someone", {x: 16, y: STANDING_Y, z: 16});
        // (Due at every flush, and nothing else of their own, so that neither strolls anywhere.)
        const update = PetBehaviorUtil.update;
        vi.spyOn(PetBehaviorUtil, "update").mockImplementation((b, s, seconds) => {
            b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextPersonRemarkAt = b.nextRompAt = b.nextPlayAt
                = b.nextEmotionActAt = Infinity;
            b.nextAffectionAt = 0;
            update(b, s, seconds);
        });
        addRoomPet("petAAAF0", {x: 16 - 0.5 * PET_AFFECTION_SIGHT, y: 0, z: 16}, {dependence: 0});
        addRoomPet("petAAAF1", {x: 16 + PET_AFFECTION_SIGHT + 1, y: 0, z: 16}, {dependence: 0});
        flush();
        flush();
        expect([A.Hug, A.Follow]).toContain(shownOf("petAAAF0").action);
        expect(shownOf("petAAAF0").targetId).toBe(harness.getPlayerObject(someone.user.id)!.objectId);
        expect([A.Hug, A.Follow]).not.toContain(shownOf("petAAAF1").action);
    });

    // Where someone builds in the next scene, and the row the room's pets wait in: more of them than come to watch at
    // once, a little apart, farther from what is built than pets notice it from.
    const BUILT_ROW = 48;
    const WAIT_Z = BUILT_ROW * VOXEL_CELL_SIZE - EDIT_NOTICE_DISTANCE - 2;
    const WAITING = PET_MAX_EDIT_REACTORS + 3;
    const WAIT_SPACING = Math.min(3, 24 / WAITING);

    // (The row is in the room, and the room holds so many.)
    it.skipIf(WAIT_Z < 2 || WAIT_SPACING < 2 * PET_BODY_WIDTH
        || WAITING > ObjectCategoryConfigMap.getMaxCountPerRoom(ServerPetObjectTypeConfig.category))("watch the same "
        + `person build no more than ${PET_MAX_EDIT_REACTORS} at once, however many would: neither those that come from `
        + "afar to whoever they keep to, nor one that it is built right by", async () => {
        const builder = await join("a-builder", {x: 16, y: STANDING_Y, z: BUILT_ROW * VOXEL_CELL_SIZE + 6});
        setActivity(builder, SpeakerActivityEnumMap.Editing);
        // (Each waits where it is put, with nothing of its own to do.)
        const update = PetBehaviorUtil.update;
        vi.spyOn(PetBehaviorUtil, "update").mockImplementation((b, s, seconds) => {
            b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt
                = b.nextPlayAt = b.nextEmotionActAt = Infinity;
            update(b, s, seconds);
        });
        const petIds = Array.from({length: WAITING}, (_, i) => `petAAAD${String(i).padStart(2, "0")}`);
        petIds.forEach((petId, i) => addRoomPet(petId, {x: 4 + WAIT_SPACING * i, y: 0, z: WAIT_Z},
            {dependence: (i % 2 == 0) ? MIDDLE_LEVEL : TOP_LEVEL}));
        const watching = () => petIds.filter(petId => shownOf(petId).action == A.Watch);
        // A row of blocks, a block every two seconds.
        for (let i = 0; i < 20; ++i)
        {
            PetPlayUtil.noteBlockEdit(builder.user.id, "blockAdded",
                VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(BUILT_ROW, 28 + i % 8, 0));
            for (let f = 0; f < 2 / FLUSH_SECONDS; ++f)
            {
                flush();
                expect(watching().length, `block ${i}`).toBeLessThanOrEqual(PET_MAX_EDIT_REACTORS);
            }
        }
        expect(watching().length).toBe(PET_MAX_EDIT_REACTORS);

        // With as many watching them as may, a block right by one still waiting, which it leaves be.
        const waiting = petIds.find(petId => !watching().includes(petId))!;
        const by = PetBodyUtil.getFeet(getRoom().objectById[waiting].transform.pos);
        PetPlayUtil.noteBlockEdit(builder.user.id, "blockAdded", VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(
            VoxelQueryUtil.getVoxelRowFromWorldZ(by.z + Math.min(2, 0.5 * EDIT_NOTICE_DISTANCE)),
            VoxelQueryUtil.getVoxelColFromWorldX(by.x), 0));
        flush();
        expect(shownOf(waiting).action).not.toBe(A.Watch);
        expect(watching().length).toBe(PET_MAX_EDIT_REACTORS);
    });

    // (The room holds so many of its own pets.)
    it.skipIf(WAITING > ObjectCategoryConfigMap.getMaxCountPerRoom(ServerPetObjectTypeConfig.category))("told of one "
        + `thing built near more of them than may watch its builder, turn to it no more than ${PET_MAX_EDIT_REACTORS} at `
        + "once", async () => {
        const builder = await join("a-builder", {x: 16, y: STANDING_Y, z: 22});
        // (Each where it is put, with nothing of its own to do; and what each makes of the thing built, as it is told.)
        const update = PetBehaviorUtil.update;
        vi.spyOn(PetBehaviorUtil, "update").mockImplementation((b, s, seconds) => {
            b.nextWanderAt = b.nextTalkAt = b.nextRemarkAt = b.nextAffectionAt = b.nextPersonRemarkAt = b.nextRompAt
                = b.nextPlayAt = b.nextEmotionActAt = Infinity;
            update(b, s, seconds);
        });
        const told: PetBehavior[] = [];
        const noticeEdit = PetBehaviorUtil.noticeEdit;
        vi.spyOn(PetBehaviorUtil, "noticeEdit").mockImplementation((b, ...rest) => {
            noticeEdit(b, ...rest);
            told.push(b);
        });
        // A ring of them round where it is built, well within how far off pets notice it from.
        const built = {x: 16, z: 16};
        const petIds = Array.from({length: WAITING}, (_, i) => `petAAAE${String(i).padStart(2, "0")}`);
        petIds.forEach((petId, i) => {
            const turn = 2 * Math.PI * i / WAITING;
            addRoomPet(petId, {x: built.x + 0.5 * EDIT_NOTICE_DISTANCE * Math.cos(turn), y: 0,
                z: built.z + 0.5 * EDIT_NOTICE_DISTANCE * Math.sin(turn)}, {dependence: 0});
        });
        flush();
        PetPlayUtil.noteBlockEdit(builder.user.id, "blockAdded", VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(
            VoxelQueryUtil.getVoxelRowFromWorldZ(built.z), VoxelQueryUtil.getVoxelColFromWorldX(built.x), 0));
        expect(told.map(b => b.objectId).sort()).toEqual(petIds);
        expect(told.filter(b => b.action == A.Watch)).toHaveLength(PET_MAX_EDIT_REACTORS);
        flush();
        expect(petIds.filter(petId => shownOf(petId).action == A.Watch)).toHaveLength(PET_MAX_EDIT_REACTORS);
    });

    // How far across the floor from a room's pet the block of the next scene is: within what pets notice things from.
    const REPAINTED_OFF = 1.5;

    it.skipIf(Math.hypot(REPAINTED_OFF + VOXEL_CELL_SIZE, COLLISION_LAYER_HEIGHT) > EDIT_NOTICE_DISTANCE)("are told of a "
        + "face someone gives another texture as of a block changed, and one near it turns to watch", async () => {
        const builder = await join("a-builder", {x: 12, y: STANDING_Y, z: 20});
        const floor = {x: 16.25, y: 0, z: 16.25};
        const [row, col] = [VoxelQueryUtil.getVoxelRowFromWorldZ(floor.z + REPAINTED_OFF),
            VoxelQueryUtil.getVoxelColFromWorldX(floor.x)];
        ServerVoxelManager.onAddVoxelBlockSignalReceived(builder.socketUserContext, new AddVoxelBlockSignal(HUB_ID,
            VoxelQueryUtil.getFirstVoxelQuadIndexInLayer(row, col, 0), [1, 1, 1, 1, 1, 1]));
        // (The least dependent: it has nobody to keep up with.)
        addRoomPet("petAAAE0", floor, {dependence: 0});
        flush();
        expect(shownOf("petAAAE0").action).not.toBe(A.Watch);

        const noticed = vi.spyOn(PetBehaviorUtil, "noticeEdit");
        const bufferState = EncodingUtil.startEncoding();
        new SetVoxelQuadTextureSignal(HUB_ID, VoxelQueryUtil.getVoxelQuadIndex(row, col, "y", "+", 0), 2).encode(bufferState);
        expect(await UserSignalDispatchUtil.dispatch(builder.socketUserContext, "setVoxelQuadTextureSignal",
            EncodingUtil.endEncoding(bufferState))).toBe(true);
        expect(noticed.mock.calls.map(([b, , kind]) => `${b.objectId} ${kind}`)).toEqual(["petAAAE0 blockChanged"]);
        flush();
        expect(shownOf("petAAAE0").action).toBe(A.Watch);
    });

    it("walking off the upper floor on their way, are seen by the room coming down as their body does, never back up",
        async () => {
        // An opening in the slab east of a line of the grid. The pet on the upper floor west of it, its way east to that
        // line, down to the next point of the grid on the lower floor, and on east.
        const row = 32, edgeCol = 30;
        const voxels = getRoom().voxelGrid.voxels;
        expect(VoxelQueryUtil.isVoxelBlockPresentAt(voxels, row, edgeCol, STOREY_FLOOR_COLLISION_LAYER)).toBe(true);
        for (let r = row - 4; r <= row + 4; ++r)
        {
            for (let col = edgeCol; col < edgeCol + 8; ++col)
                VoxelQueryUtil.getVoxel(voxels, r, col)!.blockLayerMask &= ~(1 << STOREY_FLOOR_COLLISION_LAYER);
        }
        const vertex = (col: number, layer: number) => VoxelPathUtil.toWorld({row, col, layer});
        const upper = STOREY_FLOOR_COLLISION_LAYER + 1;
        const way = [vertex(edgeCol, upper), vertex(edgeCol + 1, 0), vertex(edgeCol + 6, 0)];
        const someone = await join("someone");
        // A browser's frames, sixty a second, and how far it may draw the pet back up: rounding on the way, no more.
        const frames = Math.max(1, Math.round(60 * FLUSH_SECONDS));
        const slack = 0.01 * COLLISION_LAYER_HEIGHT;
        const update = PetBehaviorUtil.update;
        for (const speed of [1, 4])
        {
            const petId = `petAAAE${speed}`;
            addRoomPet(petId, vertex(edgeCol - 4, upper), {});
            const pet = getRoom().objectById[petId];
            // Its life held to that way.
            let b = undefined as PetBehavior | undefined;
            const held = vi.spyOn(PetBehaviorUtil, "update").mockImplementation((behavior, s, seconds) => {
                if (behavior.objectId != petId)
                    return update(behavior, s, seconds);
                if (b != undefined)
                    return;
                b = behavior;
                b.path = way.map(point => ({...point}));
                b.speed = speed;
                ++b.pathRevision;
            });
            // What the browser draws of it, playing each way the room is told as it comes.
            const drawn = {...pet.transform.pos};
            let told: ObjectWaypoint[] = [];
            let next = 0;
            let lowest = drawn.y;
            let backUp = 0;
            for (let flushes = 0; flushes < 1000 && (b == undefined || b.path.length > 0 || next < told.length); ++flushes)
            {
                flush();
                for (const signal of getPendingSignals(someone, "setObjectPathSignal") as SetObjectPathSignal[])
                {
                    if (signal.objectId != petId)
                        continue;
                    const bufferState = EncodingUtil.startEncoding();
                    signal.encode(bufferState);
                    const received = SetObjectPathSignal.decode(new BufferState(new Uint8Array(EncodingUtil.endEncoding(bufferState))));
                    told = (received as SetObjectPathSignal).waypoints;
                    next = 0;
                }
                forget(someone);
                for (let frame = 0; frame < frames; ++frame)
                {
                    next = PetPathSyncUtil.follow(told, next, drawn, FLUSH_SECONDS / frames).next;
                    lowest = Math.min(lowest, drawn.y);
                    backUp = Math.max(backUp, drawn.y - lowest);
                }
            }
            held.mockRestore();
            // Its way gone, its body and what the room draws of it are on the lower floor, which it came down to and never
            // back up from.
            expect(b!.path).toEqual([]);
            expect(Math.abs(PetBodyUtil.getFeet(pet.transform.pos).y)).toBeLessThan(slack);
            expect(Math.abs(PetBodyUtil.getFeet(drawn).y)).toBeLessThan(slack);
            expect(backUp, `speed ${speed}`).toBeLessThan(slack);
            expect(ServerObjectManager.removeObjectAsServer(getRoom(), ADMIN, new RemoveObjectSignal(HUB_ID, petId))).toBe(true);
        }
    });

    // (Flushes up to a step longer than the usual one, with room for the steps of each.)
    const STEPS = Math.round(FLUSH_SECONDS / SUB_STEP_SECONDS);
    it.skipIf(STEPS + 1 > MAX_SUB_STEPS)("are stepped through all the time since the last flush, a whole number of their "
        + "steps or not, going on their way as far as their speed takes them in it", async () => {
        // On its way east across the upper floor, set off facing it, with someone in the room.
        const vertex = (col: number) => VoxelPathUtil.toWorld({row: 32, col, layer: STOREY_FLOOR_COLLISION_LAYER + 1});
        await join("someone");
        const petId = "petAAAF0";
        addRoomPet(petId, vertex(16), {});
        const pet = getRoom().objectById[petId];
        let b = undefined as PetBehavior | undefined;
        const update = PetBehaviorUtil.update;
        vi.spyOn(PetBehaviorUtil, "update").mockImplementation((behavior, s, seconds) => {
            if (behavior.objectId != petId)
                return update(behavior, s, seconds);
            if (b != undefined)
                return;
            b = behavior;
            b.path = [vertex(48)];
            b.speed = 1;
            b.facing = NpcFacingUtil.getDegrees({x: 1, y: 0, z: 0});
            ++b.pathRevision;
        });
        for (let flushes = 0; flushes < 100 && b == undefined; ++flushes)
            flush();
        expect(b).toBeDefined();

        for (const share of [0.4, 0.6, -0.4, -0.6, 0])
        {
            const seconds = (STEPS + share) * SUB_STEP_SECONDS;
            const from = {...pet.transform.pos};
            vi.setSystemTime(Date.now() + seconds * 1000);
            PetPlayUtil.stepAll(seconds);
            expect(pet.transform.pos.x - from.x, `${share} of a step`).toBeCloseTo(PetBehaviorUtil.getSpeed(b!) * seconds, 9);
            expect(pet.transform.pos.y).toBeCloseTo(from.y, 9);
        }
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

    it.skipIf(!PET_RECORDS_KEEP_NATURES)("gives a pet the nature its draws make it: another at other draws", async () => {
        const natures: PetIdentity[] = [];
        for (const [who, draw] of [["low", 0], ["high", 0.999]] as const)
        {
            const user = await join(who, OWNER_SPOT);
            expect(holdDraw(draw, () => PetCheatUtil.giveOwn(user.socketUserContext, 1))).toBe(1);
            natures.push(recordsOf(user)[0].identity);
        }
        expect(natures[0].traits).not.toEqual(natures[1].traits);
        expect(natures[0].name).not.toBe(natures[1].name);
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

    it("puts them down around where someone still behind the door they came in by will come out of it", async () => {
        await join("someone");
        // Behind a door is the wall, where no pet stands.
        const door = getRoom().objectById[ENTRANCE_DOOR_OBJECT_ID];
        const behindDoor = DoorEntranceUtil.getWalkIn(door, door.transform.pos)[1].pos;
        const walk = DoorEntranceUtil.getWalk(getRoom(), behindDoor)!;
        const asked = Math.min(2, SERVER_PET_PLACES);
        expect(PetCheatUtil.giveRoom(getRoom(), asked, behindDoor)).toBe(asked);
        expectPutDownAround(getObjects(SERVER_PET_TYPE_INDEX), VoxelPathUtil.feetOf(walk.to));
    });

    // The room's own around the middle of the lower floor, and users one after another at the crossings of a grid over
    // the rest of it.
    const MIDDLE: Vec3 = {x: 16, y: STANDING_Y, z: 16};
    const USER_SPOTS: Vec3[] = Array.from({length: 7 * 7}, (_, i) => ({x: 4 + 4 * (i % 7), y: STANDING_Y,
        z: 4 + 4 * Math.floor(i / 7)})).filter(spot => spot.x != MIDDLE.x || spot.z != MIDDLE.z);
    const USERS = Math.min(PEOPLE, USER_SPOTS.length);

    // (The names run out once those users' pets alone outnumber them.)
    it.skipIf(USERS * HELD <= PET_CHEAT_NAMES.length || !PET_RECORDS_KEEP_NATURES)("names every pet a name that no pet in the room has, nor any pet "
        + "someone there owns, numbering them once the names run out", async () => {
        const users = [await join("user-0", USER_SPOTS[0])];
        let named = PetCheatUtil.giveRoom(getRoom(), ROOM_PETS, MIDDLE);
        for (let k = 0; k < USERS && named <= PET_CHEAT_NAMES.length; ++k)
        {
            users[k] ??= await join(`user-${k}`, USER_SPOTS[k]);
            named += PetCheatUtil.giveOwn(users[k].socketUserContext, HELD);
        }
        const names = [...getObjects(SERVER_PET_TYPE_INDEX).map(pet => PetIdentityUtil.getObjectIdentity(pet)),
            ...users.flatMap(user => recordsOf(user).map(record => record.identity))].map(who => who.name.toLowerCase());
        expect(names).toHaveLength(named);
        expect(new Set(names).size).toBe(names.length);
        expect(named).toBeGreaterThan(PET_CHEAT_NAMES.length);
        expect(names.some(name => / \d+$/.test(name))).toBe(true);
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
    // In open floor, and a pet's middle standing on it.
    const FAN_SPOT: Vec3 = {x: 14.5, y: 0, z: 16.5};
    const STANDING_MIDDLE_Y = PetBodyUtil.getStandingPos(FAN_SPOT).y;
    // By when a pet the wind has caught stands out of it again: the longest it bounces, and a while to walk out.
    const ESCAPE_SECONDS = PET_WIND_BOUNCE_MS / 1000 + 3;
    // A body that comes down or goes up by less than this in a flush has done neither.
    const BOUNCE_STEP = 0.02;

    it("throws a pet up, which bounces a few times, surprised but not frightened, and then steps out of its wind of its "
        + "own accord, whatever its nature and the fan's strength", async () => {
        for (const setting of FAN_SETTINGS)
        {
            for (let bravery = 0; bravery < PET_TRAIT_LEVELS; ++bravery)
            {
                const label = `strength ${setting.strength}, bravery ${bravery}`;
                harness.reset();
                harness.seedHub(HUB_ID);
                // A ghost keeps the room played, and is nobody to a pet.
                await join("a-ghost", {x: 30.5, y: STANDING_Y, z: 30.5}, {userType: UserTypeEnumMap.Admin,
                    playerMetadata: {[ObjectMetadataKeyEnumMap.AdminPrefs]: AdminPrefsUtil.encode({ghostMode: true})}});
                addFloorFan(FAN_SPOT, setting);
                ServerObjectManager.addObjectAsServer(getRoom(), ADMIN,
                    petSignal(ADMIN, "petAAAA1", identity("Rex", {bravery}, 3), FAN_SPOT, SERVER_PET_TYPE_INDEX));
                const pet = getRoom().objectById["petAAAA1"];

                let highest = 0;
                let outAt: number | undefined = undefined;
                let bounces = 0;
                let falling = false;
                let lastY = pet.transform.pos.y;
                const actions = new Set<number>();
                const expressions = new Set<number>();
                for (let i = 1; i <= ESCAPE_SECONDS / FLUSH_SECONDS && outAt == undefined; ++i)
                {
                    flush();
                    expressions.add(PetShownStateUtil.getObjectState(pet).expression);
                    const y = pet.transform.pos.y;
                    highest = Math.max(highest, y);
                    if (y < lastY - BOUNCE_STEP)
                        falling = true;
                    else if (y > lastY + BOUNCE_STEP && falling)
                    {
                        falling = false;
                        ++bounces;
                    }
                    lastY = y;
                    actions.add(PetShownStateUtil.getObjectState(pet).action);
                    if (!isLiftedAt(pet.transform.pos) && Math.abs(y - STANDING_MIDDLE_Y) < 0.01)
                        outAt = i * FLUSH_SECONDS;
                }
                expect(highest, label).toBeGreaterThan(STANDING_MIDDLE_Y + 2 * COLLISION_LAYER_HEIGHT);
                expect(outAt, label).toBeDefined();
                expect(bounces, label).toBeGreaterThanOrEqual(PET_WIND_BOUNCES[0]);
                // No pet takes fright at being thrown about by itself.
                expect([...actions].some(action => action == A.Flee || action == A.Panic || action == A.Shy), label)
                    .toBe(false);
                expect(expressions.has(FaceExpressionEnumMap.Surprised), label).toBe(true);
            }
        }
    });
});
