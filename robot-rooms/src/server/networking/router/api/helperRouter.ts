import express from "express";
import { Request, Response } from "express";
import User from "../../../../shared/user/types/user";
import StringUtil from "../../../../shared/math/util/stringUtil";
import MessageLinkUtil from "../../../../shared/object/util/messageLinkUtil";
import { DOCUMENT_ID_MAX_LENGTH, NPC_DESC_MAX_LENGTH, OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH,
    OBJECT_LABEL_MAX_LENGTH, OBJECT_MESSAGE_MAX_LENGTH, OBJECT_NAME_MAX_LENGTH,
    OBJECT_USER_NAME_MAX_LENGTH } from "../../../../shared/system/sharedConstants";
import BehaviorPrefsUtil from "../../../../shared/object/util/behaviorPrefsUtil";
import UserIdentificationUtil from "../../../user/util/userIdentificationUtil";
import HelperAgentUtil from "../../../agent/util/helperAgentUtil";
import { MAX_SIGHTS } from "../../../../shared/object/util/helperBehaviorUtil";
import { CHAT_PLACE_KINDS } from "../../../../shared/object/types/chatPlaceKind";
import ChatSceneSubject from "../../../../shared/object/types/chatSceneSubject";
import { ChatTaskKindEnumMap } from "../../../../shared/object/types/chatTaskKind";
import { CHAT_SCENE_TIES } from "../../../../shared/object/types/chatSceneTie";
import { CHAT_SCENE_MAX_DOORS, CHAT_SCENE_MAX_HOMES, CHAT_SCENE_MAX_MOVERS, CHAT_SCENE_MAX_MOVERS_ELSEWHERE,
    CHAT_SCENE_MAX_THINGS } from "../../../../shared/object/util/chatSceneUtil";

const HelperRouter = express.Router();

// What the user said to it, at most a few chat lines' worth, links and all (see MessageLinkUtil), and the id of the NPC
// they said it to.
export const MAX_LINES = 4;
const MAX_TEXT_LENGTH = MAX_LINES * MessageLinkUtil.getMaxLength(OBJECT_MESSAGE_MAX_LENGTH);
export const MAX_OBJECT_ID_LENGTH = 64;
// Each thing a helper could go and look at, as HelperRemarkSubject describes it.
const MAX_OBJECT_TYPE_LENGTH = 16;
const MAX_PICTURE_LENGTH = 32;
const MAX_COLOR_INDEX = 93;
// What is in a helper's room, as ChatSceneUtil lists it at most: things, homes, doors, whoever may move within its reach
// and beyond it, and a place of each kind.
const MAX_SCENE = CHAT_SCENE_MAX_THINGS + CHAT_SCENE_MAX_HOMES + CHAT_SCENE_MAX_DOORS + CHAT_SCENE_MAX_MOVERS
    + CHAT_SCENE_MAX_MOVERS_ELSEWHERE + CHAT_PLACE_KINDS.length;
const TASK_KINDS = Object.values(ChatTaskKindEnumMap);
// An NPC's look and its BehaviorPrefs, its description with them, as long as its metadata holds them.
export const MAX_LOOK_LENGTH = OBJECT_INSTANCED_MESH_COMPOSITION_METADATA_MAX_LENGTH;
export const MAX_PREFS_LENGTH = BehaviorPrefsUtil.canonicalize("").length + NPC_DESC_MAX_LENGTH;

// What a helper in the user's single-player room answers what they said to it, as the browser that plays it asks (see
// HelperAgentUtil.answerAlone): "" for nothing to say. The browser may say who put its NPC there, its look and its
// BehaviorPrefs, what is around the helper (see ChatSceneUtil), whether it leaves its post at all and what it is doing,
// and is then told what its answer has it do, if anything, about one of those things by its place among them (from 1).
HelperRouter.post("/reply", UserIdentificationUtil.identifyAnyUser, async (req: Request, res: Response): Promise<void> => {
    const user = User.fromString((req as any).userString);
    const { objectId, name, personality, placedBy, look, prefs, text, around, walksOff, doing } = req.body ?? {};
    if (!isTextUpTo(objectId, MAX_OBJECT_ID_LENGTH) || !isTextUpTo(name, OBJECT_NAME_MAX_LENGTH)
        || !isTextUpTo(personality, OBJECT_NAME_MAX_LENGTH) || !isTextUpTo(text, MAX_TEXT_LENGTH)
        || (placedBy != undefined && !isOneLineUpTo(placedBy, OBJECT_USER_NAME_MAX_LENGTH))
        || (look != undefined && !isTextUpTo(look, MAX_LOOK_LENGTH))
        || (prefs != undefined && !isTextUpTo(prefs, MAX_PREFS_LENGTH))
        || text.trim().length == 0 || MessageLinkUtil.getVisibleLength(text) > MAX_LINES * OBJECT_MESSAGE_MAX_LENGTH
        || (around != undefined && !(Array.isArray(around) && around.length <= MAX_SCENE && around.every(isSceneSubject)))
        || (walksOff != undefined && typeof walksOff != "boolean")
        || (doing != undefined && !TASK_KINDS.includes(doing)))
    {
        res.status(400).send("Invalid request.");
        return;
    }
    const subjects: ChatSceneSubject[] = (around ?? []).map((subject: ChatSceneSubject) => ({
        objectType: subject.objectType, picture: subject.picture, color: subject.color, text: subject.text,
        name: subject.name, tie: subject.tie, ownerName: subject.ownerName, place: subject.place,
        leadsTo: subject.leadsTo, distance: subject.distance, floors: subject.floors,
        outOfReach: subject.outOfReach }));
    const { reply, task } = await HelperAgentUtil.answerAlone(user.id,
        { objectId, name, personality, placedBy: placedBy?.trim(), look, prefs }, text.trim(),
        { subjects, walksOff: walksOff === true, doing });
    res.status(200).json({ reply, task });
});

// What two helpers in the user's single-player room say as they chat, as the browser that plays them asks (see
// HelperAgentUtil.smallTalkAlone): each by its name and personality, and each line by its speaker's place among them.
HelperRouter.post("/smalltalk", UserIdentificationUtil.identifyAnyUser, (req: Request, res: Response): void => {
    const user = User.fromString((req as any).userString);
    const { helpers } = req.body ?? {};
    if (!Array.isArray(helpers) || helpers.length != 2 || !helpers.every(helper => isTextUpTo(helper?.name,
        OBJECT_NAME_MAX_LENGTH) && isTextUpTo(helper?.personality, OBJECT_NAME_MAX_LENGTH)))
    {
        res.status(400).send("Invalid request.");
        return;
    }
    const lines = HelperAgentUtil.smallTalkAlone(user.id,
        helpers.map(helper => ({ name: helper.name, personality: helper.personality })));
    res.status(200).json({ lines });
});

// Which of the things a helper in the user's single-player room could go and look at it does, and what it says of it,
// as the browser that plays it asks (see HelperAgentUtil.remarkAlone): the NPC by its id and personality, and the
// thing by its place among them, -1 for none.
HelperRouter.post("/remark", UserIdentificationUtil.identifyAnyUser, (req: Request, res: Response): void => {
    const user = User.fromString((req as any).userString);
    const { objectId, personality, things } = req.body ?? {};
    if (!isTextUpTo(objectId, MAX_OBJECT_ID_LENGTH) || !isTextUpTo(personality, OBJECT_NAME_MAX_LENGTH)
        || !Array.isArray(things) || things.length == 0 || things.length > MAX_SIGHTS || !things.every(isThing))
    {
        res.status(400).send("Invalid request.");
        return;
    }
    const remark = HelperAgentUtil.remarkAlone(user.id, { objectId, personality }, things.map(thing => ({
        objectType: thing.objectType, picture: thing.picture, color: thing.color, text: thing.text })));
    res.status(200).json(remark ?? { index: -1, text: "" });
});

function isTextUpTo(value: unknown, maxLength: number): value is string
{
    return typeof value == "string" && StringUtil.truncateByCodePoints(value, maxLength) == value;
}

// Text of one line, with no control character: a name, as it is told.
function isOneLineUpTo(value: unknown, maxLength: number): value is string
{
    return isTextUpTo(value, maxLength) && !/\p{Cc}/u.test(value);
}

// A thing as HelperRemarkSubject describes it: its type, and maybe its picture, its light's color and its words.
function isThing(thing: any): boolean
{
    return isTextUpTo(thing?.objectType, MAX_OBJECT_TYPE_LENGTH)
        && (thing.picture == undefined || isTextUpTo(thing.picture, MAX_PICTURE_LENGTH))
        && (thing.color == undefined || (Number.isInteger(thing.color) && thing.color >= 0
            && thing.color <= MAX_COLOR_INDEX))
        && (thing.text == undefined || isTextUpTo(thing.text, OBJECT_LABEL_MAX_LENGTH));
}

// Something in a helper's room as ChatSceneSubject describes it: a thing (a door with where it leads), or someone by name
// (a pet with whose it is), or a place by its kind, with how far off it is and on which floor, and whether it is out of
// the helper's reach.
function isSceneSubject(subject: any): boolean
{
    return isThing(subject)
        && (subject.name == undefined || isTextUpTo(subject.name, OBJECT_NAME_MAX_LENGTH))
        && (subject.tie == undefined || CHAT_SCENE_TIES.includes(subject.tie))
        && (subject.ownerName == undefined || isTextUpTo(subject.ownerName, OBJECT_NAME_MAX_LENGTH))
        && (subject.place == undefined || CHAT_PLACE_KINDS.includes(subject.place))
        && (subject.leadsTo == undefined || isTextUpTo(subject.leadsTo, DOCUMENT_ID_MAX_LENGTH))
        && typeof subject.distance == "number" && Number.isFinite(subject.distance) && subject.distance >= 0
        && Number.isInteger(subject.floors) && Math.abs(subject.floors) <= 1
        && (subject.outOfReach == undefined || typeof subject.outOfReach == "boolean");
}

export default HelperRouter;
