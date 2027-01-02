import Vec3 from "../../../shared/math/types/vec3";
import Vector3DUtil from "../../../shared/math/util/vector3DUtil";
import AddObjectSignal from "../../../shared/object/types/addObjectSignal";
import ObjectTransform from "../../../shared/object/types/objectTransform";
import SetObjectTransformSignal from "../../../shared/object/types/setObjectTransformSignal";
import SetObjectMetadataSignal from "../../../shared/object/types/setObjectMetadataSignal";
import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import ObjectMetadataEntryMap from "../../../shared/object/maps/objectMetadataEntryMap";
import NpcPersonalityMap from "../../../shared/object/maps/npcPersonalityMap";
import { ObjectMetadataKeyEnumMap } from "../../../shared/object/types/objectMetadataKey";
import { SpeakerActivityEnumMap } from "../../../shared/object/types/speakerActivity";
import HelperSurroundings from "../../../shared/object/types/helperSurroundings";
import QuarterTurnsUtil from "../../../shared/object/util/quarterTurnsUtil";
import AdminPrefsUtil from "../../../shared/object/util/adminPrefsUtil";
import SpeakerActivityUtil from "../../../shared/object/util/speakerActivityUtil";
import NpcFacingUtil from "../../../shared/object/util/npcFacingUtil";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import HelperBehaviorUtil, { ANSWER_PAUSE_MS, FROZEN_AFTER_MOVE_MS, LOST_ANSWER_LINE,
    TASK_RANGE } from "../../../shared/object/util/helperBehaviorUtil";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import ChatSceneEntry from "../../../shared/object/types/chatSceneEntry";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import ChatSceneUtil from "../../../shared/object/util/chatSceneUtil";
import Room from "../../../shared/room/types/room";
import RoomRuntimeMemory from "../../../shared/room/types/roomRuntimeMemory";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import EncodableData from "../../../shared/networking/types/encodableData";
import { DAY_IN_MS, HOUR_IN_MS, MINUTE_IN_MS } from "../../../shared/system/sharedConstants";
import LogUtil from "../../../shared/system/util/logUtil";
import ErrorUtil from "../../../shared/system/util/errorUtil";
import ServerRoomManager from "../../room/serverRoomManager";
import ServerUserManager from "../../user/serverUserManager";
import VisitorLogUtil from "../../user/util/visitorLogUtil";
import PhysicsManager from "../../../shared/physics/physicsManager";
import HoldObjectSignal from "../../../shared/object/types/holdObjectSignal";
import RoomValidationUtil from "../../../shared/room/util/roomValidationUtil";
import UserContext from "../../sockets/types/userContext";
import DBUserUtil from "../../db/util/dbUserUtil";
import { FunnelMilestoneEnumMap } from "../../analytics/types/funnelMilestone";
import { FTUEElementCodeEnumMap } from "../../../shared/user/types/ftueElementCode";
import FTUEElementUtil from "../../../shared/user/util/ftueElementUtil";
import AgentUserContext from "../types/agentUserContext";
import { HelperChatRefusal } from "../types/helperChatRefusal";
import HelperPendingLines from "../types/helperPendingLines";
import HelperState from "../types/helperState";
import HelperIdentity from "../types/helperIdentity";
import { ChatRoomKind } from "../types/chatRoomKind";
import SaidLine from "../types/saidLine";
import BehaviorPrefsUtil from "../../../shared/object/util/behaviorPrefsUtil";
import ActivityLogUtil from "./activityLogUtil";
import ChatMemoryUtil from "./chatMemoryUtil";
import ChatSceneWordsUtil from "./chatSceneWordsUtil";
import FakePlayerUtil from "./fakePlayerUtil";
import ChatVisitorUtil from "./chatVisitorUtil";
import HelperChatUtil from "./helperChatUtil";
import HelperSelfWordsUtil from "./helperSelfWordsUtil";
import OwnHistoryUtil from "./ownHistoryUtil";
import PlayerLookUtil from "./playerLookUtil";
import PetChatUtil from "./petChatUtil";
import RecentHistoryCookieUtil from "./recentHistoryCookieUtil";
import RecentHistoryUtil from "./recentHistoryUtil";
import PetListener from "../../../shared/object/types/petListener";
import ChatTalkUtil from "../../../shared/object/util/chatTalkUtil";
import { PET_TYPING_WAIT_MS } from "../../../shared/object/util/petBehaviorUtil";
import FacedPlayerUtil from "../../../shared/object/util/facedPlayerUtil";
import PetListenerUtil from "../../../shared/object/util/petListenerUtil";

// Helpers: the NPCs an admin stands in multiplayer rooms (see NpcObjectTypeConfig), which the server plays as AI guides,
// so that a newcomer never arrives to an empty world, each as its BehaviorPrefs have it (one whose personality isn't
// played isn't a helper). Each behaves as any helper does (see HelperBehaviorUtil); here, it greets each visitor as they
// come near, once a login, telling anyone never told how to walk and build, answers whoever has it in view and talks to
// it from nearby, or names it, or comes to do so still saying what no helper heard, people and agents alike, through
// Claude (see HelperChatUtil), and stands still for a person typing it a line. What it does is shown to the room and
// never kept: the room keeps it at home, so an admin moving it moves its home. People are shown it is an AI (see
// NpcGameObject). A single-player room's helpers are played by the browser, which asks here for their answers (see
// answerAlone).

export const TICK_MS = 1000;
const NPC_TYPE_INDEX = ObjectTypeConfigMap.getIndexByType("Npc");
const UP: Vec3 = {x: 0, y: 1, z: 0};
// A person's lines are let go if still unanswered this long after they paused, by when they have likely moved on.
const UNANSWERED_LINES_TTL_MS = MINUTE_IN_MS;
// Someone it can't answer is told why, and in full again at most this often while they keep talking to it, a shorter
// word meanwhile, so that it neither seems to ignore them nor says the same thing to every line.
export const REFUSAL_RETOLD_AFTER_MS = 2 * MINUTE_IN_MS;
const USAGE_LOG_INTERVAL_MS = HOUR_IN_MS;
const FAILURE_LOG_INTERVAL_MS = MINUTE_IN_MS;
// What it is told of a person, before their words: whether they have been told how to walk and build (see needsBasics).
// Never their name there, which a model then puts in every reply (see ChatVisitorUtil for where it is told it).
const TOLD_TAG = "knows how to play";
const UNTOLD_TAG = "not yet told how to play";
// What an answer of its own has set a helper about (see ChatTask), as agents are told; {who} is whoever asked.
export const TASK_WORDS: {[kind: ChatTaskKind]: string} = {
    [ChatTaskKindEnumMap.Go]: "going somewhere it said it would",
    [ChatTaskKindEnumMap.Lead]: "leading {who} somewhere",
    [ChatTaskKindEnumMap.Join]: "going up to someone it said it would",
    [ChatTaskKindEnumMap.Tell]: "taking someone what {who} asked it to tell them",
    [ChatTaskKindEnumMap.Follow]: "following {who}, who asked it to",
    [ChatTaskKindEnumMap.Avoid]: "keeping away from {who}, who asked it to",
    [ChatTaskKindEnumMap.Hop]: "hopping",
    [ChatTaskKindEnumMap.RunAbout]: "running about",
};

const NOBODY = {helper: undefined, pet: undefined};

export const REFUSAL_LINES: {[refusal in HelperChatRefusal]: string} = {
    noModel: "Sorry, I can only say hello for now. Have fun exploring!",
    dayLimit: "I've talked a lot today and need a rest. Explore away, and come back tomorrow!",
    hourlyLimit: "Let's take a little break. Try exploring, and talk to me again later!",
};
// What each is told instead, having been told so lately (see REFUSAL_RETOLD_AFTER_MS).
export const REFUSAL_AGAIN_LINES: {[refusal in HelperChatRefusal]: string} = {
    noModel: "Hello again! That's still all I can say for now.",
    dayLimit: "I'm still resting. See you tomorrow!",
    hourlyLimit: "I'm still on my break. Talk to me a little later!",
};

// By room and object id.
const helpers = new Map<string, HelperState>();
const state = {
    timer: undefined as NodeJS.Timeout | undefined,
    ticking: false,
    usageLoggedAt: Date.now(),
    failureLoggedAt: -Infinity,
    // When each person was last told why no reply came, by the reason; any helper's telling counts.
    refusalToldAt: new Map<string, number>(),
    // Whoever is typing a line, as their player shows, in the order they started (see noteTyping); and the pet that
    // stands waiting on each of them, with when it was last told to (see waitOnTypists).
    typingUserIDs: new Set<string>(),
    waitingPets: new Map<string, {petObjectId: string, toldAt: number}>(),
    // What each user says that no helper heard as they said it, and the connection they said it on (see hearLateLines).
    unheardLines: new Map<string, {ctx: UserContext, line: SaidLine}>(),
};

const HelperAgentUtil =
{
    start: (): void =>
    {
        state.timer = setInterval(() => void HelperAgentUtil.tick(), TICK_MS);
    },
    stop: async (): Promise<void> =>
    {
        clearInterval(state.timer);
        await HelperChatUtil.saveSpending(true);
        helpers.clear();
        state.refusalToldAt.clear();
        state.typingUserIDs.clear();
        state.waitingPets.clear();
        state.unheardLines.clear();
        Object.assign(state, {timer: undefined, ticking: false, usageLoggedAt: Date.now(), failureLoggedAt: -Infinity});
    },
    // One beat of every helper's life, each second.
    tick: async (): Promise<void> =>
    {
        if (state.ticking)
            return;
        state.ticking = true;
        try
        {
            const now = Date.now();
            findHelpers(now);
            hearLateLines(now);
            for (const helper of helpers.values())
            {
                const memory = ServerRoomManager.roomRuntimeMemories[helper.roomID];
                releaseLeavers(helper, memory, now);
                followHome(helper, memory.room, now);
                noticeVisitors(helper, memory, now);
                greet(helper, now);
                answerSpeakers(helper, now);
            }
            waitOnTypists(now);
            for (const helper of helpers.values())
                HelperBehaviorUtil.beat(helper, surroundingsOf(helper), now, helper.linesByUserID.size > 0);
            for (const helper of helpers.values())
            {
                followTask(helper);
                answerVisit(helper, now);
            }
            await HelperChatUtil.saveSpending();
            if (now - state.usageLoggedAt >= USAGE_LOG_INTERVAL_MS)
            {
                state.usageLoggedAt = now;
                LogUtil.log("Helper usage", HelperChatUtil.getUsageToday(), "low", "info");
                forgetOldLogins(now);
                forgetOldRefusals(now);
            }
        }
        catch (err)
        {
            if (Date.now() - state.failureLoggedAt >= FAILURE_LOG_INTERVAL_MS)
            {
                state.failureLoggedAt = Date.now();
                LogUtil.log("Helper tick failed", {error: ErrorUtil.getErrorMessage(err)}, "high", "error");
            }
        }
        finally
        {
            state.ticking = false;
        }
    },
    // Helpers take their steps, or else turn to whom they talk with, from SocketsServer's flush, so each goes out with it.
    stepAll: (seconds: number): void =>
    {
        const now = Date.now();
        for (const helper of helpers.values())
            HelperBehaviorUtil.act(helper, surroundingsOf(helper), seconds, now);
    },
    // A line someone said, as SocketsServer dispatched it (see UserSignalDispatchUtil), for whichever helper and pet it
    // is for (see HelperBehaviorUtil.pickListener), each of which answers it, and whom they are talking with from then on;
    // or else for the helper it is for once they face one nearby (see hearLateLines), but for one said facing another
    // player (see FacedPlayerUtil), which was for them. Whoever answers them later is told of it too (see
    // RecentHistoryUtil), and so are whoever answers a player they said it in front of (see noteForTalkers), the helper and
    // the pet that heard it, whomever they answer next (see OwnHistoryUtil), and admins (see VisitorLogUtil).
    // Only a player's own lines come here: what a helper says goes to its room directly (see send), so helpers never
    // hear one another, nor answer one another at the key's expense. A ghost isn't heard while it is one, since an
    // answer would show everyone it is there; nor is a fake player (see FakePlayerUtil), whose chatter nobody means.
    hear: (userID: string, signal: SetObjectMetadataSignal): void =>
    {
        const player = ServerUserManager.getPlayerObject(userID);
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (player == undefined || ctx == undefined || player.objectId != signal.objectId)
            return;
        state.unheardLines.delete(userID);
        const text = signal.metadataValue.trim();
        if (text.length == 0)
            return;
        const now = Date.now();
        const {helper, pet} = findListener(userID, text);
        const faced = findFacedPlayer(userID);
        const facedPlayerName = faced?.sourceUserName ?? "";
        const line = RecentHistoryUtil.noteLine(ctx, text, ServerRoomManager.currentRoomIDByUserID[userID],
            facedPlayerName, now);
        VisitorLogUtil.noteLine(userID, line);
        ctx.chatTalk = ChatTalkUtil.afterLine([helper, pet], now);
        if (pet != undefined)
            PetChatUtil.hear(ctx, pet.objectId, line);
        if (helper != undefined)
            keepToAnswer(helper, ctx, line, now);
        else if (pet == undefined && facedPlayerName.length == 0)
            state.unheardLines.set(userID, {ctx, line});
        OwnHistoryUtil.file(line, {userID, name: ctx.user.userName});
        RecentHistoryCookieUtil.keep(ctx);
        noteForTalkers(player, line, faced);
    },
    // A line someone said in a single-player room, whose helpers their browser plays: only noted, for whoever answers them
    // (see RecentHistoryUtil) and for admins.
    hearAlone: (ctx: UserContext, text: string): void =>
    {
        if (text.trim().length == 0)
            return;
        VisitorLogUtil.noteLine(ctx.user.id,
            RecentHistoryUtil.noteLine(ctx, text.trim(), ctx.singlePlayerMode, "", Date.now()));
        RecentHistoryCookieUtil.keep(ctx);
    },
    // A helper or a pet has answered someone, which keeps their talk going (see ChatTalkUtil).
    noteAnswer: (userID: string, answererId: string): void =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx != undefined)
            ctx.chatTalk = ChatTalkUtil.afterAnswer(ctx.chatTalk, answererId, Date.now());
    },
    // What a helper or a pet answered someone, in the model's own words, is part of their talk from then on (see
    // RecentHistoryUtil), of what it said itself (see OwnHistoryUtil), and of what admins read of them (see
    // VisitorLogUtil). speaker: the answerer, by the key of its memory.
    noteAnswerWords: (userID: string, speaker: {key: string, name: string, isPet: boolean}, text: string,
        roomID: string): void =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx == undefined)
            return;
        const line = RecentHistoryUtil.noteAnswer(ctx, speaker, text, roomID, Date.now());
        OwnHistoryUtil.file(line, {userID, name: ctx.user.userName});
        // Their talk has it without its links' addresses, which admins are to see.
        VisitorLogUtil.noteLine(userID, {...line, text});
        RecentHistoryCookieUtil.keep(ctx);
    },
    // A change in what someone is busy with, as their player shows (see SpeakerActivity): the helper and the pet a line
    // they are typing would be for stand still facing them meanwhile (see waitOnTypists), at once.
    noteTyping: (ctx: UserContext): void =>
    {
        const userID = ctx.user.id;
        if (!isTyping(userID))
            state.typingUserIDs.delete(userID);
        else if (!state.typingUserIDs.has(userID))
        {
            // A pet that only stood waiting on their last line has no claim to a new one (see ChatTalkUtil for one that has).
            state.waitingPets.delete(userID);
            state.typingUserIDs.add(userID);
        }
        waitOnTypists(Date.now());
    },
    // An admin's edit-mode selection taking hold of a helper, or letting go of it (see HoldObjectSignal). Held, it stands
    // still for everyone, as it does under the admin's own pointer: at home, the way it was put, as the room keeps the
    // helper the admin edits.
    hold: (ctx: UserContext, signal: HoldObjectSignal): void =>
    {
        const key = `${signal.roomID}/${signal.objectId}`;
        // One just stood there, and selected as it was, may not have been found yet.
        if (!helpers.has(key))
            findHelpers(Date.now());
        const helper = helpers.get(key);
        if (helper == undefined || !RoomValidationUtil.userIsAdmin(ctx.user)
            || ServerRoomManager.currentRoomIDByUserID[ctx.user.id] != signal.roomID)
        {
            return;
        }
        if (signal.held)
        {
            if (helper.heldBy.size == 0)
                HelperBehaviorUtil.standAtHome(helper, surroundingsOf(helper));
            helper.heldBy.add(ctx.user.id);
        }
        else if (helper.heldBy.delete(ctx.user.id))
            letGo(helper, Date.now());
    },
    // What a single-player room's helper, which the browser plays, answers its user's line (see SinglePlayerHelperUtil),
    // in the character its NPC has: the answer, why there is none, or nothing ("") when no answer could be had, which
    // the browser has a word of its own for, or when nothing of the ask is right (the user isn't in a mode that plays
    // NPCs, or that character isn't played). With it, what the answer has the helper do, about one of the things the
    // browser says are around it, by its place among them (see ChatSceneUtil.toTask): the room is the browser's alone.
    // The NPC as the browser has it: who put it there, its look and its BehaviorPrefs as its metadata stores them, each
    // untold if not given.
    answerAlone: async (userID: string, npc: {objectId: string, name: string, personality: string, placedBy?: string,
        look?: string, prefs?: string}, text: string,
        around: {subjects: ChatSceneSubject[], walksOff: boolean, doing: ChatTaskKind | undefined}):
        Promise<{reply: string, task: ChatReplyAction | undefined}> =>
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        const personality = NpcPersonalityMap.read(npc.personality);
        if (ctx == undefined || !SinglePlayerModeConfigMap[ctx.singlePlayerMode]?.playsNpcs
            || !NpcPersonalityMap.isPlayed(personality))
        {
            return {reply: "", task: undefined};
        }
        const identity: HelperIdentity = {key: `${ctx.singlePlayerMode}/${npc.objectId}`,
            name: LabelTextUtil.isShortName(npc.name) ? LabelTextUtil.toName(npc.name) : "",
            place: ChatSceneWordsUtil.describeRoom("singlePlayer"), self: HelperSelfWordsUtil.describe(npc.placedBy ?? "",
                PlayerLookUtil.describeStoredInWords(npc.look ?? ""),
                (npc.prefs != undefined) ? BehaviorPrefsUtil.decode(npc.prefs) : undefined), personality};
        const lines = RecentHistoryUtil.findAsked(ctx, text);
        for (const line of lines)
            line.heardBy.push({key: identity.key, name: identity.name, isPet: false});
        RecentHistoryCookieUtil.keep(ctx);
        const refusalLine = await getRefusalLine(userID, false);
        if (refusalLine != undefined)
        {
            VisitorLogUtil.noteStandIn(userID, {name: identity.name, isPet: false}, refusalLine);
            return {reply: refusalLine, task: undefined};
        }
        const tag = needsBasics(ctx) ? UNTOLD_TAG : TOLD_TAG;
        const memory = await ChatMemoryUtil.open(userID, identity.key, Date.now(), true);
        const {theirs} = RecentHistoryUtil.describe(ctx, identity.key, ctx.singlePlayerMode, lines, Date.now());
        const reply = await HelperChatUtil.reply(identity, userID, `(${tag}) ${text}`, ChatSceneWordsUtil.compose(
            memory.text, theirs, {room: "singlePlayer", roomDesc: "", onSecondFloor: false, around: around.subjects,
                keepsPost: !around.walksOff, climbs: BehaviorPrefsUtil.decode(npc.prefs ?? "").canClimb, staysInRoom: true,
                goesWithAnother: false, asker: ChatVisitorUtil.getAsker(userID, "")},
                (around.doing == undefined) ? undefined : {kind: around.doing, hasTarget: false}),
            ctx.user.userName);
        if (reply == undefined)
        {
            // Which the browser has it say.
            VisitorLogUtil.noteStandIn(userID, {name: identity.name, isPet: false}, LOST_ANSWER_LINE);
            return {reply: "", task: undefined};
        }
        ChatMemoryUtil.apply(memory, reply.edits, Date.now());
        HelperAgentUtil.noteAnswerWords(userID, {key: identity.key, name: identity.name, isPet: false}, reply.speech,
            ctx.singlePlayerMode);
        return {reply: reply.speech, task: reply.action};
    },
    // What one sent a room is to be told of its helpers besides, right after it (see catchUpOn): a user who comes into the
    // room (see tellNewcomer), or an agent's camera.
    getCatchUpSignals: (roomID: string): {signalType: string, signal: EncodableData}[] =>
    {
        return [...helpers.values()].filter(helper => helper.roomID == roomID).flatMap(catchUpOn);
    },
    // A user just sent the room they come into (see ServerRoomManager.changeUserRoom), told at once.
    tellNewcomer: (roomID: string, userID: string): void =>
    {
        for (const helper of helpers.values())
        {
            if (helper.roomID != roomID)
                continue;
            for (const {signalType, signal} of catchUpOn(helper))
                send(helper, signalType, signal, userID);
        }
    },
    // A room sent whole again, its contents replaced (see ServerRoomManager.loadRoomFile): each helper starts over from
    // its NPC as the room now keeps it, at home, the way it was put, and silent, as the room is sent; whom it has greeted
    // and whose lines it is to answer are kept. One whose NPC is gone, or no longer played, is no helper from then on.
    restart: (roomID: string): void =>
    {
        const room = ServerRoomManager.roomRuntimeMemories[roomID]?.room;
        const now = Date.now();
        for (const [key, helper] of helpers)
        {
            if (helper.roomID != roomID)
                continue;
            const obj = room?.objectById[helper.objectId];
            if (obj != undefined && obj.objectTypeIndex == NPC_TYPE_INDEX && HelperBehaviorUtil.isPlayed(obj))
                Object.assign(helper, HelperBehaviorUtil.create(obj, now));
            else
                helpers.delete(key);
        }
    },
    // Who a user's line is for, as hear finds it, by name, a helper before a pet, so that an agent can be told whether it
    // was heard, and by whom.
    getListeners: (userID: string, text: string): {name: string, isPet: boolean}[] =>
    {
        const {helper, pet} = (text.trim().length == 0) ? NOBODY : findListener(userID, text.trim());
        return [...(helper == undefined) ? [] : [{name: helper.name || "a guide", isPet: false}],
            ...(pet == undefined) ? [] : [{name: pet.name, isPet: true}]];
    },
    // The helpers in a room as they are shown, for what agents see (see AgentToolUtil.look), with the person each
    // stands waiting on as they type it a line, if it is, by name, and what an answer of its own has set it about, if
    // anything, in words.
    getHelpers: (roomID: string): {objectId: string, name: string, at: Vec3, saying: string, thinking: boolean,
        waitingFor: string | undefined, doing: string | undefined}[] =>
    {
        const names = ServerRoomManager.roomRuntimeMemories[roomID]?.participantUserNameByID ?? {};
        return [...helpers.values()].filter(helper => helper.roomID == roomID).map(helper => {
            const task = HelperBehaviorUtil.getTask(helper);
            return {objectId: helper.objectId, name: helper.name, at: {...helper.at}, saying: helper.saying,
                thinking: helper.thinking,
                waitingFor: (helper.waitingFor == undefined) ? undefined : names[helper.waitingFor],
                doing: (task == undefined) ? undefined
                    : TASK_WORDS[task.kind]?.replace("{who}", names[task.userID] ?? "someone")};
        });
    },
}

// Who in the user's room a line of theirs is for (see HelperBehaviorUtil.pickListener), or, as they type one, waits on
// them (see HelperBehaviorUtil.pickWaitedOn): a helper, a pet, one of each, or nobody, and nobody out of their view, as
// their page has told it. A ghost isn't heard. A player's transform points behind it (see SpawnHotspotUtil), so it faces
// the other way. The pet that stands waiting on them as they type it (see waitOnTypists) is told apart, while its last
// telling still keeps it.
function findListener(userID: string, text: string, typing: boolean = false):
    {helper: HelperState | undefined, pet: PetListener | undefined}
{
    const player = ServerUserManager.getPlayerObject(userID);
    const ctx = ServerUserManager.getSocketUserContext(userID);
    const roomID = ServerRoomManager.currentRoomIDByUserID[userID];
    const room = ServerRoomManager.roomRuntimeMemories[roomID]?.room;
    if (player == undefined || ctx == undefined || room == undefined || AdminPrefsUtil.isGhost(player)
        || FakePlayerUtil.isFakePlayer(userID))
    {
        return NOBODY;
    }
    const now = Date.now();
    const {viewDegrees} = ctx;
    const facing = Vector3DUtil.scale(player.transform.dir, -1);
    const waiting = state.waitingPets.get(userID);
    const waitingPetId = (waiting != undefined && now - waiting.toldAt <= PET_TYPING_WAIT_MS)
        ? waiting.petObjectId : undefined;
    const inRoom = [...helpers.values()].filter(helper => helper.roomID == roomID);
    const {pos} = player.transform;
    const pets = PetListenerUtil.find(room, text, pos, facing, viewDegrees, waitingPetId);
    const talk = ChatTalkUtil.getCurrent(ctx.chatTalk, now);
    return typing ? HelperBehaviorUtil.pickWaitedOn(inRoom, userID, pos, facing, viewDegrees, pets, talk)
        : HelperBehaviorUtil.pickListener(inRoom, text, pos, facing, viewDegrees, pets, talk);
}

// The player right in front of a user, if any, whom they may be talking with (see FacedPlayerUtil).
function findFacedPlayer(userID: string): AddObjectSignal | undefined
{
    const player = ServerUserManager.getPlayerObject(userID);
    const room = ServerRoomManager.roomRuntimeMemories[ServerRoomManager.currentRoomIDByUserID[userID]]?.room;
    return (player == undefined || room == undefined) ? undefined
        : FacedPlayerUtil.find(room.objectById, player.objectId);
}

// A player's line is part of the talk of whoever they said it in front of, too: the player they faced, and every player
// who faced them (see FacedPlayerUtil). Never a ghost's, whom nobody sees.
function noteForTalkers(speaker: AddObjectSignal, line: SaidLine, faced: AddObjectSignal | undefined): void
{
    const memory = ServerRoomManager.roomRuntimeMemories[line.roomID] as RoomRuntimeMemory | undefined;
    if (memory == undefined || AdminPrefsUtil.isGhost(speaker))
        return;
    for (const userID in memory.participantUserNameByID)
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        const player = ServerUserManager.getPlayerObject(userID);
        if (ctx == undefined || player == undefined || player.objectId == speaker.objectId)
            continue;
        const facedThem = faced?.objectId == player.objectId;
        if (!facedThem && FacedPlayerUtil.find(memory.room.objectById, player.objectId)?.objectId != speaker.objectId)
            continue;
        RecentHistoryUtil.noteHeard(ctx, speaker.sourceUserName, line, facedThem);
        RecentHistoryCookieUtil.keep(ctx);
    }
}

// Its room as its behavior asks of it: shown to the room, whose players are the people about, ghosts aside. One
// unloaded since the last beat, which forgets its helpers, has no blocks or people left in it.
function surroundingsOf(helper: HelperState): HelperSurroundings
{
    const memory = ServerRoomManager.roomRuntimeMemories[helper.roomID] as RoomRuntimeMemory | undefined;
    const seenPlayerOf = (userID: string) => {
        const player = ServerUserManager.getPlayerObject(userID);
        return AdminPrefsUtil.isGhost(player) ? undefined : player;
    };
    return {
        voxels: memory?.room.voxelGrid.voxels ?? [],
        objectById: memory?.room.objectById ?? {},
        getPeople: () => Object.keys(memory?.participantUserNameByID ?? {})
            .map(userID => seenPlayerOf(userID)?.transform.pos)
            .filter((pos): pos is Vec3 => pos != undefined),
        getPerson: (userID: string) => (ServerRoomManager.currentRoomIDByUserID[userID] == helper.roomID)
            ? seenPlayerOf(userID)?.transform.pos : undefined,
        getOnlookers: () => Object.keys(memory?.participantUserNameByID ?? {}).flatMap(userID => {
            const player = seenPlayerOf(userID);
            const ctx = ServerUserManager.getSocketUserContext(userID);
            return (player == undefined || ctx == undefined) ? [] : [{player, viewDegrees: ctx.viewDegrees}];
        }),
        getOtherHelpers: () => [...helpers.values()].filter(other => other.roomID == helper.roomID && other !== helper),
        hasLinesWaiting: () => helper.linesByUserID.size > 0,
        isHeld: () => helper.heldBy.size > 0,
        showAt: () => showAt(helper),
        showFacing: () => send(helper, "setObjectMetadataSignal", facingSignal(helper)),
        showSaying: () => {
            send(helper, "setObjectMetadataSignal", spokenToSignal(helper));
            send(helper, "setObjectMetadataSignal", answerSignal(helper));
            send(helper, "setObjectMetadataSignal", speechSignal(helper, helper.saying));
        },
        showThinking: () => send(helper, "setObjectMetadataSignal", thinkingSignal(helper)),
    };
}

// Every NPC played as a helper in a loaded multiplayer room is one, from the beat after it is put there until it is
// taken away; one an admin makes no longer played goes back to how the room keeps it, silent.
function findHelpers(now: number): void
{
    const found = new Set<string>();
    for (const [roomID, memory] of Object.entries(ServerRoomManager.roomRuntimeMemories))
    {
        if (memory.room.roomType == RoomTypeEnumMap.SinglePlayer)
            continue;
        for (const obj of Object.values(memory.room.objectById))
        {
            if (obj.objectTypeIndex != NPC_TYPE_INDEX || !HelperBehaviorUtil.isPlayed(obj))
                continue;
            const key = `${roomID}/${obj.objectId}`;
            found.add(key);
            const helper = helpers.get(key) ?? newHelper(roomID, obj, now);
            HelperBehaviorUtil.takeSettings(helper, obj, now);
            helpers.set(key, helper);
        }
    }
    for (const [key, helper] of helpers)
    {
        if (found.has(key))
            continue;
        if (ServerRoomManager.roomRuntimeMemories[helper.roomID]?.room.objectById[helper.objectId] != undefined)
        {
            const surroundings = surroundingsOf(helper);
            HelperBehaviorUtil.standAtHome(helper, surroundings);
            HelperBehaviorUtil.fallSilent(helper, surroundings);
        }
        helpers.delete(key);
    }
}

// The helper a line someone is typing would be for, if they said it now, stands waiting on them meanwhile, while they
// face it (see findListener), the first of several typing to it; every other waits on nobody. The pet it would be for is
// told so (see PetChatUtil), each time, since a telling keeps it only a moment; and from its first telling it keeps their
// line against any other pet as good as faced, while it still hears them. Whom they are talking with already, they go on
// talking with as they type (see ChatTalkUtil). A player that has left, or arrived anew, is typing no longer, until its
// user's next word (see PlayerActivityUtil).
function waitOnTypists(now: number): void
{
    const typistOf = new Map<HelperState, string>();
    const petsTold = new Set<string>();
    for (const [userID, waiting] of state.waitingPets)
    {
        if (now - waiting.toldAt > PET_TYPING_WAIT_MS)
            state.waitingPets.delete(userID);
    }
    for (const userID of state.typingUserIDs)
    {
        if (!isTyping(userID))
        {
            state.typingUserIDs.delete(userID);
            continue;
        }
        const ctx = ServerUserManager.getSocketUserContext(userID);
        if (ctx != undefined)
            ctx.chatTalk = ChatTalkUtil.afterTyping(ctx.chatTalk, now);
        const {helper, pet} = findListener(userID, "", true);
        if (helper != undefined && !typistOf.has(helper))
            typistOf.set(helper, userID);
        const petKey = `${ServerRoomManager.currentRoomIDByUserID[userID]}/${pet?.objectId}`;
        if (pet != undefined && !petsTold.has(petKey))
        {
            petsTold.add(petKey);
            state.waitingPets.set(userID, {petObjectId: pet.objectId, toldAt: now});
            PetChatUtil.waitFor(userID, pet.objectId);
        }
    }
    for (const helper of helpers.values())
        HelperBehaviorUtil.waitFor(helper, typistOf.get(helper));
}

function isTyping(userID: string): boolean
{
    const player = ServerUserManager.getPlayerObject(userID);
    return player != undefined && SpeakerActivityUtil.get(player) == SpeakerActivityEnumMap.Typing;
}

// What someone says that no helper heard as they said it is heard by the one it would be for (see findListener) once
// they turn or come to one, or one comes into their view nearby, wherever they go, while it is still up (until they
// clear it, it expires or they say something else), and only on the connection they said it on. No pet hears a line
// late: one goes wherever its owner does, and would answer whatever they had last said to anyone.
function hearLateLines(now: number): void
{
    for (const [userID, {ctx, line}] of state.unheardLines)
    {
        // Between rooms, a user has no player for a while.
        const player = ServerUserManager.getPlayerObject(userID);
        if (ServerUserManager.getSocketUserContext(userID) !== ctx || (player != undefined && !isSaying(player, line.text)))
        {
            state.unheardLines.delete(userID);
            continue;
        }
        const {helper} = findListener(userID, line.text);
        if (helper == undefined)
            continue;
        state.unheardLines.delete(userID);
        ctx.chatTalk = ChatTalkUtil.afterLine([helper], now);
        keepToAnswer(helper, ctx, line, now);
        OwnHistoryUtil.file(line, {userID, name: ctx.user.userName});
        RecentHistoryCookieUtil.keep(ctx);
    }
}

// Whether a player still says a line, as the room keeps what it says (see ObjectMetadataEntryMap).
function isSaying(player: AddObjectSignal, text: string): boolean
{
    return player.metadata[ObjectMetadataKeyEnumMap.SentMessage]?.str
        == ObjectMetadataEntryMap.preprocess(ObjectMetadataKeyEnumMap.SentMessage, text);
}

// A user's line, kept for a helper to answer once they have paused (see answerSpeakers), which it hears at once.
function keepToAnswer(helper: HelperState, ctx: UserContext, line: SaidLine, now: number): void
{
    const userID = ctx.user.id;
    const pending: HelperPendingLines = helper.linesByUserID.get(userID) ?? {isAgent: ctx instanceof AgentUserContext,
        lines: [], lastAt: now};
    line.heardBy.push({key: getMemoryKey(helper), name: helper.name, isPet: false});
    pending.lines.push(line);
    pending.lastAt = now;
    helper.linesByUserID.set(userID, pending);
    HelperBehaviorUtil.hear(helper, surroundingsOf(helper), userID, now);
}

function newHelper(roomID: string, obj: AddObjectSignal, now: number): HelperState
{
    return {...HelperBehaviorUtil.create(obj, now), roomID, objectId: obj.objectId, heldBy: new Set(),
        greetedLogins: new Map(), greetings: [], linesByUserID: new Map(), noted: undefined};
}

// An admin holding it who has left its room lets go of it.
function releaseLeavers(helper: HelperState, memory: RoomRuntimeMemory, now: number): void
{
    for (const userID of helper.heldBy)
    {
        if (memory.participantUserNameByID[userID] == undefined && helper.heldBy.delete(userID))
            letGo(helper, now);
    }
}

function letGo(helper: HelperState, now: number): void
{
    if (helper.heldBy.size == 0)
        HelperBehaviorUtil.letGo(helper, now);
}

// An admin moving it (or turning it) moves its home, the room's own copy, which it then stands still at for a while.
// The admin's edit has already shown it there to everyone; facing the way it was put is shown over the way it faced.
function followHome(helper: HelperState, room: Room, now: number): void
{
    const obj = room.objectById[helper.objectId];
    const quarterTurns = QuarterTurnsUtil.getQuarterTurns(obj);
    if (HelperBehaviorUtil.isSamePlace(obj.transform.pos, helper.home) && quarterTurns == helper.homeQuarterTurns)
        return;
    helper.home = {...obj.transform.pos};
    helper.homeQuarterTurns = quarterTurns;
    helper.at = {...helper.home};
    helper.path = [];
    helper.frozenUntil = now + FROZEN_AFTER_MOVE_MS;
    helper.facing = HelperBehaviorUtil.getFacingPut(quarterTurns);
    helper.pitch = 0;
    send(helper, "setObjectMetadataSignal", facingSignal(helper));
}

// The room one is sent keeps the helper at home, so they are told, right after it, where it is, which way it faces, what
// it is saying and whether it is thinking of an answer.
function catchUpOn(helper: HelperState): {signalType: string, signal: EncodableData}[]
{
    const signals: {signalType: string, signal: EncodableData}[] = [];
    if (!HelperBehaviorUtil.isSamePlace(helper.at, helper.home))
        signals.push({signalType: "setObjectTransformSignal", signal: transformSignal(helper)});
    if (helper.facing != HelperBehaviorUtil.getFacingPut(helper.homeQuarterTurns) || helper.pitch != 0)
        signals.push({signalType: "setObjectMetadataSignal", signal: facingSignal(helper)});
    if (helper.saying.length > 0)
    {
        signals.push({signalType: "setObjectMetadataSignal", signal: spokenToSignal(helper)});
        signals.push({signalType: "setObjectMetadataSignal", signal: speechSignal(helper, helper.saying)});
    }
    if (helper.thinking)
        signals.push({signalType: "setObjectMetadataSignal", signal: thinkingSignal(helper)});
    return signals;
}

// Each visitor who comes near is greeted once in each of their logins (see UserContext.loginCount), not each time they
// come into the room; a ghost not at all while it is one, nor anyone the house rules are still over the screen of.
function noticeVisitors(helper: HelperState, memory: RoomRuntimeMemory, now: number): void
{
    for (const [userID, name] of Object.entries(memory.participantUserNameByID))
    {
        const ctx = ServerUserManager.getSocketUserContext(userID);
        const player = ServerUserManager.getPlayerObject(userID);
        if (ctx == undefined || player == undefined || helper.greetedLogins.get(userID)?.loginCount === ctx.loginCount
            || AdminPrefsUtil.isGhost(player) || !HelperBehaviorUtil.isInEarshot(helper, player.transform.pos)
            || isReadingHouseRules(ctx))
        {
            continue;
        }
        helper.greetedLogins.set(userID, {loginCount: ctx.loginCount, at: now});
        helper.greetings.push({userID, name, returning: ctx.funnel.includes(FunnelMilestoneEnumMap.Returned)});
    }
}

// Those who came near together are greeted together, as are those who came while it was still talking, so that a crowd
// isn't greeted one by one long after it came. Whoever of them has never been told how to walk and build is told next,
// by the first helper to greet them.
function greet(helper: HelperState, now: number): void
{
    if (helper.greetings.length == 0 || helper.bubbles.length > 0 || now < helper.nextBubbleAt)
        return;
    const due = helper.greetings;
    helper.greetings = [];
    HelperBehaviorUtil.say(helper, HelperBehaviorUtil.getGreeting(helper, due.map(greeting => greeting.name),
        due.every(greeting => greeting.returning)), due.map(greeting => greeting.userID), now);
    const untold = due.map(greeting => ServerUserManager.getSocketUserContext(greeting.userID))
        .filter((ctx): ctx is UserContext => ctx != undefined && needsBasics(ctx));
    if (untold.length == 0)
        return;
    HelperBehaviorUtil.say(helper, HelperBehaviorUtil.getBasics(helper), untold.map(ctx => ctx.user.id), now);
    for (const ctx of untold)
    {
        // In memory at once, so that no other helper tells them too, and kept in their row for good.
        ctx.user.ftue += FTUEElementUtil.toChar(FTUEElementCodeEnumMap.Basics);
        void DBUserUtil.setFTUE(ctx.user.id, ctx.user.ftue);
    }
}

// Whether someone has never been told how to walk and build, by the tutorial or a helper (see
// FTUEElementCodeEnumMap.Basics). An agent plays through tools, which its manual tells it of.
function needsBasics(ctx: UserContext): boolean
{
    return !(ctx instanceof AgentUserContext) && !FTUEElementUtil.has(ctx.user.ftue, FTUEElementCodeEnumMap.Basics);
}

// Whether someone has yet to press OK on the house rules, the first thing any browser shows its user (see HouseRulesUtil).
// An agent is told them in its instructions.
function isReadingHouseRules(ctx: UserContext): boolean
{
    return !(ctx instanceof AgentUserContext) && !FTUEElementUtil.has(ctx.user.ftue, FTUEElementCodeEnumMap.HouseRules);
}

// Speakers who have paused are answered in turn, each once the helper has given the answer before, as a person answers a
// crowd: it stops to answer (and turns to them, see HelperBehaviorUtil).
function answerSpeakers(helper: HelperState, now: number): void
{
    for (const [userID, pending] of helper.linesByUserID)
    {
        if (now - pending.lastAt >= UNANSWERED_LINES_TTL_MS)
            helper.linesByUserID.delete(userID);
    }
    if (!HelperBehaviorUtil.isDoneAnswering(helper))
        return;
    for (const [userID, pending] of helper.linesByUserID)
    {
        if (now - pending.lastAt < ANSWER_PAUSE_MS)
            continue;
        helper.linesByUserID.delete(userID);
        HelperBehaviorUtil.startAnswering(helper, surroundingsOf(helper), userID, now);
        void answer(helper, userID, pending).finally(() => {
            HelperAgentUtil.noteAnswer(userID, helper.objectId);
            // Shown to the room only while it is still a helper there (see findHelpers).
            if (helpers.get(`${helper.roomID}/${helper.objectId}`) === helper)
                HelperBehaviorUtil.stopAnswering(helper, surroundingsOf(helper));
            else
                helper.answering = undefined;
        });
        return;
    }
}

async function answer(helper: HelperState, userID: string, pending: HelperPendingLines): Promise<void>
{
    const refusalLine = await getRefusalLine(userID, pending.isAgent);
    if (refusalLine != undefined)
    {
        HelperBehaviorUtil.meet(helper, surroundingsOf(helper), userID, Date.now());
        HelperBehaviorUtil.sayAnswer(helper, refusalLine, [userID], Date.now());
        VisitorLogUtil.noteStandIn(userID, {name: helper.name, isPet: false}, refusalLine);
        return;
    }
    // As things stand now: they may have been told how to play while their lines waited.
    const ctx = ServerUserManager.getSocketUserContext(userID);
    const tag = pending.isAgent ? "an AI agent" : (ctx != undefined && needsBasics(ctx)) ? UNTOLD_TAG : TOLD_TAG;
    const line = `(${tag}${RecentHistoryUtil.describeFaced(pending.lines)}) ${pending.lines.map(({text}) => text).join(" ")}`;
    const room = ServerRoomManager.roomRuntimeMemories[helper.roomID]?.room;
    const roomKind = ChatSceneWordsUtil.getRoomKind(room);
    const identity = identityOf(helper, roomKind);
    const memory = await ChatMemoryUtil.open(userID, identity.key, Date.now(), true);
    const scene = observe(helper, userID);
    const doing = HelperBehaviorUtil.getTask(helper);
    const {own, theirs} = RecentHistoryUtil.describe(ctx, identity.key, helper.roomID, pending.lines, Date.now());
    const reply = await HelperChatUtil.reply(identity, userID, line, ChatSceneWordsUtil.compose(memory.text, theirs,
        {room: roomKind, roomDesc: room?.roomDesc ?? "", onSecondFloor: ChatSceneUtil.isOnSecondFloor(helper.at),
            onRoof: ChatSceneUtil.isOnRoof(helper.at), around: ChatSceneUtil.getTold(scene),
            keepsPost: !HelperBehaviorUtil.walksOff(helper), climbs: helper.prefs.canClimb, staysInRoom: true,
            goesWithAnother: false,
            asker: ChatVisitorUtil.getAsker(userID, helper.roomID)}, ChatVisitorUtil.getDoing(doing, userID)),
        ctx?.user.userName, own);
    if (!helpers.has(`${helper.roomID}/${helper.objectId}`))
        return;
    if (reply == undefined)
    {
        HelperBehaviorUtil.meet(helper, surroundingsOf(helper), userID, Date.now());
        HelperBehaviorUtil.sayAnswer(helper, LOST_ANSWER_LINE, [userID], Date.now());
        VisitorLogUtil.noteStandIn(userID, {name: helper.name, isPet: false}, LOST_ANSWER_LINE);
        return;
    }
    ChatMemoryUtil.apply(memory, reply.edits, Date.now());
    HelperAgentUtil.noteAnswerWords(userID, {key: identity.key, name: identity.name, isPet: false}, reply.speech,
        helper.roomID);
    const action = reply.action;
    const task = (action == undefined) ? undefined
        : ChatSceneUtil.toTask(action.kind, action.index, action.remark, scene, action.told);
    // What it sets about comes after its answer (see HelperBehaviorUtil.startTask), and in place of walking up to them.
    if (task != undefined && HelperBehaviorUtil.startTask(helper, surroundingsOf(helper), task, userID, Date.now()))
    {
        // The task before is over, and what came of it is noted first, unless this sends it again to tell someone it
        // has not told yet, at the same one's asking: one errand still.
        const to = ActivityLogUtil.getTaskTarget(helper.roomID, task, scene);
        const before = helper.noted?.log;
        const again = ActivityLogUtil.isSameErrand(before, userID, task.kind, to) ? before : undefined;
        if (again == undefined)
            followTask(helper);
        const log = (helper.task == undefined) ? undefined : again ?? ActivityLogUtil.noteTask(
            {userID, name: ChatVisitorUtil.getName(userID)}, {key: identity.key, name: identity.name, isPet: false},
            task.kind, to);
        helper.noted = (helper.task == undefined || log == undefined) ? undefined : {task: helper.task, log};
    }
    HelperBehaviorUtil.meet(helper, surroundingsOf(helper), userID, Date.now());
    HelperBehaviorUtil.sayAnswer(helper, reply.speech, [userID], Date.now());
}

// What comes of something a helper was sent to tell someone is noted with it (see ActivityLogUtil.noteTask): its word,
// once it has that to say to them, or that it never got to, as it says instead or as the task is over without it.
function followTask(helper: HelperState): void
{
    if (helper.noted == undefined)
        return;
    const {task, log} = helper.noted;
    const over = helper.task !== task;
    if (task.kind == ChatTaskKindEnumMap.Tell && task.said && task.way == "open")
        ActivityLogUtil.noteTold(log, task.remark);
    else if (task.kind == ChatTaskKindEnumMap.Tell && (task.said || over))
        ActivityLogUtil.noteNeverTold(log);
    if (over)
        helper.noted = undefined;
}

// Whoever a helper has gone up to and had its word with (see ChatTask) says a word back once that has been read, the
// one the helper's own answer wrote for it, or else a fixed one: another helper (see HelperBehaviorUtil.answerVisitor),
// or a pet (see PetChatUtil.answerVisitor). A person answers for themselves. A word written for it that it says back
// to what the helper was sent to tell it is noted with that (see ActivityLogUtil.noteAnswer). So does the helper itself
// say a word back to a pet that has come up to it with one.
function answerVisit(helper: HelperState, now: number): void
{
    const addressed = HelperBehaviorUtil.takeAddressed(helper);
    const host = (addressed == undefined) ? undefined : helpers.get(`${helper.roomID}/${addressed.objectId}`);
    const log = (addressed != undefined && addressed.brought.length > 0) ? helper.noted?.log : undefined;
    if (addressed != undefined && host != undefined)
    {
        if (HelperBehaviorUtil.answerVisitor(host, surroundingsOf(host), HelperBehaviorUtil.getEyes(helper),
            addressed.answer, addressed.readAt, now) && log != undefined && addressed.answer.length > 0)
        {
            ActivityLogUtil.noteAnswer(log, addressed.answer);
        }
    }
    else if (addressed != undefined)
    {
        PetChatUtil.answerVisitor(helper.roomID, addressed.objectId, {objectId: helper.objectId, at: helper.at},
            addressed.answer, addressed.readAt - now, log);
    }
    const visit = PetChatUtil.takeVisit(helper.roomID, helper.objectId);
    if (visit != undefined && HelperBehaviorUtil.answerVisitor(helper, surroundingsOf(helper), visit.pet.transform.pos,
        visit.answer, now + visit.wait, now) && visit.log != undefined && visit.answer.length > 0)
    {
        ActivityLogUtil.noteAnswer(visit.log, visit.answer);
    }
}

// What is in a helper's room as it answers this user, and what of it an answer could send it to (see ChatSceneUtil):
// nothing, for one that keeps to its post.
function observe(helper: HelperState, userID: string): ChatSceneEntry[]
{
    const room = ServerRoomManager.roomRuntimeMemories[helper.roomID]?.room;
    if (room == undefined)
        return [];
    return ChatSceneUtil.observe(room, helper.at, {selfObjectId: helper.objectId,
        speakerObjectId: ServerUserManager.getPlayerObject(userID)?.objectId ?? "", range: TASK_RANGE,
        climbs: helper.prefs.canClimb, stays: !HelperBehaviorUtil.walksOff(helper),
        helperPlaces: Object.fromEntries([...helpers.values()]
            .filter(other => other.roomID == helper.roomID).map(other => [other.objectId, other.at]))});
}

// Why no reply can be paid for this one now, as they are told: in full, or in a shorter word when they have been told
// lately; undefined if one can.
async function getRefusalLine(userID: string, isAgent: boolean): Promise<string | undefined>
{
    const refusal = await HelperChatUtil.getRefusal(userID, isAgent);
    if (refusal == undefined)
        return undefined;
    const toldKey = `${userID} ${refusal}`;
    if (Date.now() - (state.refusalToldAt.get(toldKey) ?? -Infinity) < REFUSAL_RETOLD_AFTER_MS)
        return REFUSAL_AGAIN_LINES[refusal];
    state.refusalToldAt.set(toldKey, Date.now());
    return REFUSAL_LINES[refusal];
}

function identityOf(helper: HelperState, roomKind: ChatRoomKind): HelperIdentity
{
    const npc = ServerRoomManager.roomRuntimeMemories[helper.roomID]?.room.objectById[helper.objectId];
    return {key: getMemoryKey(helper), name: helper.name,
        place: ChatSceneWordsUtil.describeRoom(roomKind), self: HelperSelfWordsUtil.describe(npc?.sourceUserName ?? "",
            (npc != undefined) ? PlayerLookUtil.describeInWords(npc) : "", helper.prefs),
        personality: helper.prefs.personality};
}

// What it remembers people by (see ChatMemoryUtil).
function getMemoryKey(helper: HelperState): string
{
    return `${helper.roomID}/${helper.objectId}`;
}

// Where it stands, shown to the room. Its collider goes there too, as each browser's does (see
// ClientObjectManager.showObjectTransform), for whatever the server flies or walks past it; the room keeps it at home.
function showAt(helper: HelperState): void
{
    const signal = transformSignal(helper);
    if (PhysicsManager.hasRoom(helper.roomID) && PhysicsManager.hasObject(helper.roomID, helper.objectId))
        PhysicsManager.setObjectTransform(helper.roomID, helper.objectId, signal.transform, true);
    send(helper, "setObjectTransformSignal", signal);
}

function transformSignal(helper: HelperState): SetObjectTransformSignal
{
    const scale = ServerRoomManager.roomRuntimeMemories[helper.roomID]?.room.objectById[helper.objectId]?.transform.scale
        ?? {x: 1, y: 1, z: 1};
    return new SetObjectTransformSignal(helper.roomID, helper.objectId,
        new ObjectTransform(HelperBehaviorUtil.getShownAt(helper), {...UP}, {...scale}), true, true);
}

function facingSignal(helper: HelperState): SetObjectMetadataSignal
{
    return new SetObjectMetadataSignal(helper.roomID, helper.objectId, ObjectMetadataKeyEnumMap.Facing,
        NpcFacingUtil.encode(helper.facing, helper.pitch));
}

function speechSignal(helper: HelperState, text: string): SetObjectMetadataSignal
{
    return new SetObjectMetadataSignal(helper.roomID, helper.objectId, ObjectMetadataKeyEnumMap.SentMessage, text);
}

// Whom its words are for, by their players' objects.
function spokenToSignal(helper: HelperState): SetObjectMetadataSignal
{
    const objectIds = helper.spokenTo.map(userID => ServerUserManager.getPlayerObject(userID)?.objectId)
        .filter(objectId => objectId != undefined);
    return new SetObjectMetadataSignal(helper.roomID, helper.objectId, ObjectMetadataKeyEnumMap.SpokenTo,
        objectIds.join(","));
}

// Whose line its words answer, by their player's object; "" for nobody's.
function answerSignal(helper: HelperState): SetObjectMetadataSignal
{
    const answered = (helper.sayingTo.length > 0) ? ServerUserManager.getPlayerObject(helper.sayingTo) : undefined;
    return new SetObjectMetadataSignal(helper.roomID, helper.objectId, ObjectMetadataKeyEnumMap.AnswerTo,
        answered?.objectId ?? "");
}

function thinkingSignal(helper: HelperState): SetObjectMetadataSignal
{
    return new SetObjectMetadataSignal(helper.roomID, helper.objectId, ObjectMetadataKeyEnumMap.Activity,
        helper.thinking ? SpeakerActivityEnumMap.Typing : SpeakerActivityEnumMap.None);
}

// Shown to the room (or to one user in it), without changing what the room keeps.
function send(helper: HelperState, signalType: string, signal: EncodableData, userID?: string): void
{
    const roomContext = ServerRoomManager.socketRoomContexts[helper.roomID];
    if (roomContext == undefined)
        return;
    if (userID == undefined)
        roomContext.multicastSignal(signalType, signal);
    else
        roomContext.unicastSignal(signalType, signal, userID);
}

// Whose logins are long over, since a login lasts at most until a day without a visit.
function forgetOldLogins(now: number): void
{
    for (const helper of helpers.values())
    {
        for (const [userID, greeted] of helper.greetedLogins)
        {
            if (now - greeted.at > 2 * DAY_IN_MS)
                helper.greetedLogins.delete(userID);
        }
    }
}

// Whom it would tell why it can't answer again anyway.
function forgetOldRefusals(now: number): void
{
    for (const [toldKey, toldAt] of state.refusalToldAt)
    {
        if (now - toldAt >= REFUSAL_RETOLD_AFTER_MS)
            state.refusalToldAt.delete(toldKey);
    }
}

export default HelperAgentUtil;
