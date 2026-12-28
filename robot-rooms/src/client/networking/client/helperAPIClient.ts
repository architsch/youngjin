import App from "../../app";
import RestAPI from "../api/restAPI";
import ChatReplyAction from "../../../shared/object/types/chatReplyAction";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatTaskKind } from "../../../shared/object/types/chatTaskKind";
import { HELPER_API_ROUTE_PATH } from "../../../shared/system/sharedConstants";

const HelperAPIClient =
{
    // What a helper the browser plays in a single-player room answers what the user said to it (see
    // SinglePlayerHelperUtil), in the character its NPC has: "" for nothing to say, as when the server can't be reached.
    // The server is told who put the NPC there, its look and its BehaviorPrefs as its metadata stores them, what is
    // around the helper, whether it leaves its post at all and what it is doing, and tells what the answer has it do, if
    // anything, about one of those things by its place among them (from 1).
    reply: async (npc: {objectId: string, name: string, personality: string, placedBy: string, look: string,
        prefs: string}, text: string, around: ChatSceneSubject[], walksOff: boolean, doing: ChatTaskKind | undefined):
        Promise<{reply: string, task: ChatReplyAction | undefined}> =>
    {
        const response = await RestAPI.post(getURL("reply"),
            { data: { ...npc, text, around, walksOff, doing } });
        if (response.status != 200 || typeof response.data?.reply != "string")
            return {reply: "", task: undefined};
        const {kind, index, remark, told} = response.data.task ?? {};
        const toldRead = (typeof told?.name == "string" && typeof told.answer == "string")
            ? {told: {name: told.name, answer: told.answer}} : {};
        const task = (Number.isInteger(kind) && (index == undefined || Number.isInteger(index)))
            ? {kind, index, remark: (typeof remark == "string") ? remark : "", ...toldRead} : undefined;
        return {reply: response.data.reply, task};
    },
}

function getURL(type: string): string
{
    return `${App.getEnv().rest_api_server_url}/${HELPER_API_ROUTE_PATH}/${type}`;
}

export default HelperAPIClient;
