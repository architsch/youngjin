import App from "../../app";
import ClientObjectManager from "../../object/clientObjectManager";
import NpcGameObject from "../../object/types/gameObject/npcGameObject";
import ChatListenerUtil from "../../object/util/chatListenerUtil";
import HelperAPIClient from "../../networking/client/helperAPIClient";
import FTUEUtil from "../../ui/util/ftueUtil";
import { chatTypingObservable, roomChangedObservable, singlePlayerChatLineObservable, updateObservable,
    viewDegreesObservable } from "../../system/clientObservables";
import Vec3 from "../../../shared/math/types/vec3";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectMetadataEntryMap from "../../../shared/object/maps/objectMetadataEntryMap";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import { SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import HelperSurroundings from "../../../shared/object/types/helperSurroundings";
import ChatSceneUtil from "../../../shared/object/util/chatSceneUtil";
import HelperBehaviorUtil, { ANSWER_PAUSE_MS, LOST_ANSWER_LINE,
    TASK_RANGE } from "../../../shared/object/util/helperBehaviorUtil";
import PetListenerUtil from "../../../shared/object/util/petListenerUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import QuarterTurnsUtil from "../../../shared/object/util/quarterTurnsUtil";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import NpcObjectTypeConfig from "../../../shared/object/types/objectTypeConfig/npcObjectTypeConfig";
import BehaviorPrefsUtil from "../../../shared/object/util/behaviorPrefsUtil";
import ObjectCompositionUtil from "../../../shared/object/util/objectCompositionUtil";
import CompositionMetadataUtil from "../../../shared/graphics/mesh/composition/util/compositionMetadataUtil";
import PlayerCompositionParams from "../../../shared/graphics/mesh/composition/types/compositionParams/playerCompositionParams";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import { SIGNAL_BATCH_SEND_INTERVAL } from "../../../shared/system/sharedConstants";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import SinglePlayerHelper from "../types/singlePlayerHelper";

// The NPCs of a single-player room played as helpers, by the browser, as the room is the browser's alone (see
// HelperBehaviorUtil). Each greets the user once as they come near (telling them how to walk and build, if nothing has
// yet), answers what they say to it, or turn or come to it still saying, through the server (see HelperAPIClient),
// standing still for them as they type it a line, and walks, wanders and turns as a helper in a multiplayer room does,
// an admin holding it still as there. Only in a mode that plays NPCs (see NpcGameObject.arePlayedHere), and only NPCs
// whose personality is played.

// As often as the server steps its helpers (see SocketsServer's flush), and gives each a beat.
const STEP_SECONDS = SIGNAL_BATCH_SEND_INTERVAL / 1000;
const BEAT_SECONDS = 1;
// What it is asked to answer: the user's latest lines, as many as an ask takes (see HelperRouter).
const MAX_LINES_ASKED = 4;
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
const UP: Vec3 = {x: 0, y: 1, z: 0};

// By object id.
const helpers = new Map<string, SinglePlayerHelper>();
// unheardLine: what the user says that no helper heard as they said it (see hearLateLine).
const state = {steppedAt: 0, sinceBeat: 0, unheardLine: ""};

updateObservable.addListener("singlePlayerHelperUtil", (deltaTime: number) => {
    const room = App.getCurrentRoom();
    if (room == undefined || room.roomType != RoomTypeEnumMap.SinglePlayer || !NpcGameObject.arePlayedHere())
    {
        helpers.clear();
        return;
    }
    const now = Date.now();
    state.sinceBeat += deltaTime;
    if (state.sinceBeat >= BEAT_SECONDS)
    {
        state.sinceBeat = 0;
        beat(room, now);
    }
    // By the frames' own clock, which deltaTime falls behind on a slow device. What a frame runs over counts toward the
    // next step: steps are drawn as if they came evenly (see ToldPath).
    const sinceStep = App.getFrameTime() - state.steppedAt;
    if (sinceStep >= SIGNAL_BATCH_SEND_INTERVAL)
    {
        for (const helper of helpers.values())
        {
            const surroundings = surroundingsOf(helper, room);
            followHold(helper, room, surroundings, now);
            HelperBehaviorUtil.act(helper, surroundings, STEP_SECONDS, now);
        }
        state.steppedAt = App.getFrameTime() - sinceStep % SIGNAL_BATCH_SEND_INTERVAL;
    }
});

roomChangedObservable.addListener("singlePlayerHelperUtil", () => {
    helpers.clear();
});

// A line the user said, for whichever helper it is for, or else for the one it is for once they face one nearby (see
// hearLateLine).
singlePlayerChatLineObservable.addListener("singlePlayerHelperUtil", (text: string) => {
    const line = text.trim();
    state.unheardLine = (line.length == 0 || hear(line, Date.now())) ? "" : line;
});

chatTypingObservable.addListener("singlePlayerHelperUtil", () => waitOnTypist());

// Each second: the helpers there are now, each greeting the user once they come near, and answering them once they
// have paused (a line none heard as it was said, once they face one nearby still saying it), and one waiting on them
// as they type, before each one's own beat.
function beat(room: Room, now: number): void
{
    findHelpers(room, now);
    hearLateLine(room, now);
    const user = App.getUser();
    const me = getMyPosition();
    for (const helper of helpers.values())
    {
        // (Not while the house rules are over the screen; see HouseRulesUtil.)
        if (user != undefined && me != undefined && !helper.greeted && HelperBehaviorUtil.isInEarshot(helper, me)
            && FTUEUtil.hasFTUEElement(FTUEElementCodeEnumMap.HouseRules))
        {
            helper.greeted = true;
            HelperBehaviorUtil.say(helper, HelperBehaviorUtil.getGreeting(helper, [user.userName], false), [user.id], now);
            if (!FTUEUtil.hasFTUEElement(FTUEElementCodeEnumMap.Basics))
            {
                HelperBehaviorUtil.say(helper, HelperBehaviorUtil.getBasics(helper), [user.id], now);
                FTUEUtil.tryAddFTUEElement(FTUEElementCodeEnumMap.Basics);
            }
        }
        answer(helper, room, now);
    }
    waitOnTypist();
    for (const helper of helpers.values())
        HelperBehaviorUtil.beat(helper, surroundingsOf(helper, room), now, helper.lines.length > 0);
    // Another helper it has gone up to with a word has a word back, as in a multiplayer room.
    for (const helper of helpers.values())
    {
        const addressed = HelperBehaviorUtil.takeAddressed(helper);
        const host = helpers.get(addressed?.objectId ?? "");
        if (addressed != undefined && host != undefined)
        {
            HelperBehaviorUtil.answerVisitor(host, surroundingsOf(host, room), HelperBehaviorUtil.getEyes(helper),
                addressed.answer, addressed.readAt, now);
        }
    }
}

// Whether the helper a line of the user's is for (see HelperBehaviorUtil.pickListener), if any, keeps it to answer.
function hear(text: string, now: number): boolean
{
    const user = App.getUser();
    const room = App.getCurrentRoom();
    const me = getMyPosition();
    const facing = getMyFacing();
    const viewDegrees = viewDegreesObservable.peek();
    const helper = (me == undefined || room == undefined) ? undefined
        : HelperBehaviorUtil.pickListener([...helpers.values()], text, me, facing, viewDegrees,
            PetListenerUtil.find(room, text, me, facing, viewDegrees), ChatListenerUtil.getTalk()).helper;
    if (helper == undefined || user == undefined || room == undefined)
        return false;
    helper.lines.push(text);
    helper.linesAt = now;
    HelperBehaviorUtil.hear(helper, surroundingsOf(helper, room), user.id, now);
    return true;
}

// What the user says that no helper heard as they said it is heard by the one it would be for once they turn or come to
// one, or one comes into their view nearby, while it is still up (until they clear it, it expires or they say something
// else), as in a multiplayer room.
function hearLateLine(room: Room, now: number): void
{
    if (state.unheardLine.length > 0 && (!isSaying(room, state.unheardLine) || hear(state.unheardLine, now)))
        state.unheardLine = "";
}

// Whether the user's player still says a line, as the room keeps what it says (see ObjectMetadataEntryMap).
function isSaying(room: Room, text: string): boolean
{
    const objectId = ClientObjectManager.getMyPlayer()?.params.objectId;
    const said = (objectId == undefined) ? undefined
        : room.objectById[objectId]?.metadata[ObjectMetadataKeyEnumMap.SentMessage]?.str;
    return said == ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.SentMessage, text);
}

// The helper a line the user is typing would be for, if they said it now, stands waiting on them meanwhile, while they
// face it, as a multiplayer room's would (see HelperBehaviorUtil.pickWaitedOn); every other waits on nobody.
function waitOnTypist(): void
{
    const user = App.getUser();
    const room = App.getCurrentRoom();
    const me = getMyPosition();
    const facing = getMyFacing();
    const viewDegrees = viewDegreesObservable.peek();
    const listener = (user == undefined || room == undefined || me == undefined || !chatTypingObservable.peek()) ? undefined
        : HelperBehaviorUtil.pickWaitedOn([...helpers.values()], user.id, me, facing, viewDegrees,
            PetListenerUtil.find(room, "", me, facing, viewDegrees), ChatListenerUtil.getTalk()).helper;
    for (const helper of helpers.values())
        HelperBehaviorUtil.waitFor(helper, (helper === listener) ? user?.id : undefined);
}

// Every NPC of the room whose personality is played is a helper; one made no longer played goes back to where it was
// put, silent.
function findHelpers(room: Room, now: number): void
{
    for (const obj of Object.values(room.objectById))
    {
        if (obj.objectTypeIndex != NPC_TYPE_INDEX || !HelperBehaviorUtil.isPlayed(obj))
            continue;
        const helper = helpers.get(obj.objectId) ?? {...HelperBehaviorUtil.create(obj, now), objectId: obj.objectId,
            greeted: false, lines: [], linesAt: 0, held: false};
        HelperBehaviorUtil.takeSettings(helper, obj, now);
        helpers.set(obj.objectId, helper);
    }
    for (const [objectId, helper] of helpers)
    {
        const obj = room.objectById[objectId];
        if (obj != undefined && obj.objectTypeIndex == NPC_TYPE_INDEX && HelperBehaviorUtil.isPlayed(obj))
            continue;
        if (obj != undefined)
        {
            const surroundings = surroundingsOf(helper, room);
            HelperBehaviorUtil.standAtHome(helper, surroundings);
            HelperBehaviorUtil.fallSilent(helper, surroundings);
        }
        helpers.delete(objectId);
    }
}

// Held, it stands at home, where the admin edits it; let go of, where they left it is home.
function followHold(helper: SinglePlayerHelper, room: Room, surroundings: HelperSurroundings, now: number): void
{
    const held = NpcGameObject.isHeld(helper.objectId);
    if (held && !helper.held)
        HelperBehaviorUtil.standAtHome(helper, surroundings);
    else if (!held && helper.held)
    {
        const obj = room.objectById[helper.objectId];
        helper.home = {...obj.transform.pos};
        helper.homeQuarterTurns = QuarterTurnsUtil.getQuarterTurns(obj);
        helper.at = {...helper.home};
        helper.path = [];
        HelperBehaviorUtil.letGo(helper, now);
    }
    helper.held = held;
}

// Once the user has paused, and it has said its last answer, it asks the server what to answer, and stops to say it.
function answer(helper: SinglePlayerHelper, room: Room, now: number): void
{
    const user = App.getUser();
    if (user == undefined || helper.lines.length == 0 || !HelperBehaviorUtil.isDoneAnswering(helper)
        || now - helper.linesAt < ANSWER_PAUSE_MS)
    {
        return;
    }
    const text = helper.lines.slice(-MAX_LINES_ASKED).join(" ");
    helper.lines = [];
    HelperBehaviorUtil.startAnswering(helper, surroundingsOf(helper, room), user.id, now);
    // What is in its room, and what of it its answer could send it to: the room is the browser's alone, so the server is
    // told.
    const walksOff = HelperBehaviorUtil.walksOff(helper);
    const scene = ChatSceneUtil.observe(room, helper.at, {
        selfObjectId: helper.objectId, speakerObjectId: ClientObjectManager.getMyPlayer()?.params.objectId ?? "",
        range: TASK_RANGE, climbs: helper.prefs.canClimb, stays: !walksOff,
        helperPlaces: Object.fromEntries([...helpers.values()].map(other => [other.objectId, other.at]))});
    const npc = room.objectById[helper.objectId];
    void HelperAPIClient.reply({objectId: helper.objectId, name: helper.name, personality: helper.prefs.personality,
        placedBy: npc?.sourceUserName ?? "", look: (npc != undefined) ? encodeLook(npc) : "",
        prefs: BehaviorPrefsUtil.encode(helper.prefs)}, text, ChatSceneUtil.getTold(scene), walksOff,
        HelperBehaviorUtil.getTask(helper)?.kind).then(({reply, task}) => {
        const room = App.getCurrentRoom();
        if (room == undefined || helpers.get(helper.objectId) !== helper)
            return;
        const started = (task == undefined) ? undefined
            : ChatSceneUtil.toTask(task.kind, task.index, task.remark, scene, task.told);
        if (started != undefined)
            HelperBehaviorUtil.startTask(helper, surroundingsOf(helper, room), started, user.id, Date.now());
        HelperBehaviorUtil.meet(helper, surroundingsOf(helper, room), user.id, Date.now());
        HelperBehaviorUtil.sayAnswer(helper, (reply.length > 0) ? reply : LOST_ANSWER_LINE, [user.id], Date.now());
    }).finally(() => {
        // Shown only while it is still a helper in the room the user is in (see findHelpers).
        const room = App.getCurrentRoom();
        if (room != undefined && helpers.get(helper.objectId) === helper)
            HelperBehaviorUtil.stopAnswering(helper, surroundingsOf(helper, room));
        else
            helper.answering = undefined;
    });
}

// The look an NPC is drawn in, as a character's metadata stores one.
function encodeLook(npc: AddObjectSignal): string
{
    const params = {} as PlayerCompositionParams;
    ObjectCompositionUtil.decode(npc, params, []);
    const composer = NpcObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;
    return CompositionMetadataUtil.encode(composer.codecType, composer.codecVersion, params);
}

// The room as its behavior asks of it: the user alone is about, and what it does is shown in the room itself.
function surroundingsOf(helper: SinglePlayerHelper, room: Room): HelperSurroundings
{
    return {
        voxels: room.voxelGrid.voxels,
        objectById: room.objectById,
        getPeople: () => {
            const me = getMyPosition();
            return (me == undefined) ? [] : [me];
        },
        getPerson: (userID: string) => (userID == App.getUser()?.id) ? getMyPosition() : undefined,
        getOnlookers: () => {
            const player = ClientObjectManager.getMyPlayer()?.params;
            return (player == undefined || AdminPrefsUtil.isGhost(player)) ? []
                : [{player, viewDegrees: viewDegreesObservable.peek()}];
        },
        getOtherHelpers: () => [...helpers.values()].filter(other => other !== helper),
        hasLinesWaiting: () => helper.lines.length > 0,
        isHeld: () => NpcGameObject.isHeld(helper.objectId),
        showAt: () => ClientObjectManager.showObjectTransform(helper.objectId, HelperBehaviorUtil.getShownAt(helper),
            {...UP}),
        showFacing: () => ClientObjectManager.setObjectMetadata(helper.objectId, ObjectMetadataKeyEnumMap.Facing,
            NpcFacingUtil.encode(helper.facing, helper.pitch), false),
        showSaying: () => {
            const me = ClientObjectManager.getMyPlayer()?.params.objectId ?? "";
            ClientObjectManager.setObjectMetadata(helper.objectId, ObjectMetadataKeyEnumMap.SpokenTo,
                (helper.spokenTo.length > 0) ? me : "", false);
            ClientObjectManager.setObjectMetadata(helper.objectId, ObjectMetadataKeyEnumMap.AnswerTo,
                (helper.sayingTo.length > 0) ? me : "", false);
            ClientObjectManager.setObjectMetadata(helper.objectId, ObjectMetadataKeyEnumMap.SentMessage, helper.saying,
                false);
        },
        showThinking: () => ClientObjectManager.setObjectMetadata(helper.objectId, ObjectMetadataKeyEnumMap.Activity,
            helper.thinking ? SpeakerActivityEnumMap.Typing : SpeakerActivityEnumMap.None, false),
    };
}

// The user's player, at its middle; none for a ghost, which helpers neither greet nor hear (see AdminPrefsUtil.isGhost).
function getMyPosition(): Vec3 | undefined
{
    const player = ClientObjectManager.getMyPlayer();
    if (player == undefined || AdminPrefsUtil.isGhost(player.params))
        return undefined;
    return {x: player.position.x, y: player.position.y, z: player.position.z};
}

// A player's transform points behind it, so it faces the other way (see PlayerController).
function getMyFacing(): Vec3
{
    const facing = ClientObjectManager.getMyPlayer()?.direction.negate();
    return {x: facing?.x ?? 0, y: facing?.y ?? 0, z: facing?.z ?? 0};
}
