import App from "../../app";
import RestAPI from "../api/restAPI";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";
import HelperRemarkSubject from "../../../shared/object/types/helperRemarkSubject";
import { FaceExpression } from "../../../shared/object/types/faceExpression";
import FaceExpressionUtil from "../../../shared/object/util/faceExpressionUtil";
import { HELPER_API_ROUTE_PATH } from "../../../shared/system/sharedConstants";

const HelperAPIClient =
{
    // What a helper the browser plays in a single-player room answers what the user said to it (see
    // SinglePlayerHelperUtil), in the character its NPC has: "" for nothing to say, as when the server can't be reached.
    // The server is told who put the NPC there, its look and its BehaviorPrefs as its metadata stores them, what is
    // around the helper, whether it leaves its post at all and what it is doing, and tells what the answer has it do, if
    // anything, about one of those things by its place among them (from 1), and the face it says it with, if any.
    reply: async (npc: {objectId: string, name: string, personality: string, placedBy: string, look: string,
        prefs: string}, text: string, around: ChatSceneSubject[], walksOff: boolean, doing: ChatTaskKind | undefined):
        Promise<{reply: string, task: ChatReplyAction | undefined, face: FaceExpression | undefined}> =>
    {
        const response = await RestAPI.post(getURL("reply"),
            { data: { ...npc, text, around, walksOff, doing } });
        if (response.status != 200 || typeof response.data?.reply != "string")
            return {reply: "", task: undefined, face: undefined};
        const {kind, index, remark} = response.data.task ?? {};
        const task = (Number.isInteger(kind) && (index == undefined || Number.isInteger(index)))
            ? {kind, index, remark: (typeof remark == "string") ? remark : ""} : undefined;
        return {reply: response.data.reply, task, face: FaceExpressionUtil.read(response.data.face)};
    },
    // What two helpers the browser plays in a single-player room say to each other as they chat (see
    // SinglePlayerHelperUtil): each line by its speaker's place among them, and none, as when the server can't be
    // reached, for no chat.
    smallTalk: async (helpers: {name: string, personality: string}[]): Promise<{by: number, text: string}[]> =>
    {
        const response = await RestAPI.post(getURL("smalltalk"), { data: { helpers } });
        const lines: unknown = response.status == 200 ? response.data?.lines : undefined;
        return Array.isArray(lines) && lines.every(line => typeof line?.text == "string"
            && Number.isInteger(line?.by) && line.by >= 0 && line.by < helpers.length) ? lines : [];
    },
    // Which of the things a helper the browser plays in a single-player room could go and look at it does, and what it
    // says of it, with what face (see SinglePlayerHelperUtil): by the thing's place among them, and none, as when the
    // server can't be reached, for no look.
    remark: async (objectId: string, personality: string, things: HelperRemarkSubject[]):
        Promise<{index: number, text: string, face: FaceExpression | undefined} | undefined> =>
    {
        const response = await RestAPI.post(getURL("remark"), { data: { objectId, personality, things } });
        const {index, text, face} = (response.status == 200) ? response.data ?? {} : {};
        return (Number.isInteger(index) && index >= 0 && index < things.length && typeof text == "string"
            && text.length > 0) ? {index, text, face: FaceExpressionUtil.read(face)} : undefined;
    },
}

function getURL(type: string): string
{
    return `${App.getEnv().rest_api_server_url}/${HELPER_API_ROUTE_PATH}/${type}`;
}

export default HelperAPIClient;
