import Vec3 from "../../math/types/vec3";
import ChatTalk from "../types/chatTalk";
import NpcFacingUtil from "./npcFacingUtil";

// A talk is over once nothing has been said, answered or typed in it for this long.
export const TALK_KEPT_MS = 30_000;

// Whom someone is talking with, so that they go on being answered by the same helper and pet, whoever steps in front of
// those (see HelperBehaviorUtil.pickListener). The server keeps it of every user (see HelperAgentUtil), and a browser of
// its own user (see ChatListenerUtil).
const ChatTalkUtil =
{
    // Once they have said a line: with whoever it was for, and nobody else.
    afterLine: (heardBy: ({objectId: string} | undefined)[], now: number): ChatTalk | undefined =>
    {
        const objectIds = heardBy.flatMap(one => (one == undefined) ? [] : [one.objectId]);
        return (objectIds.length > 0) ? {objectIds, at: now} : undefined;
    },
    // As they go on typing a line, which takes up no talk that was over before.
    afterTyping: (talk: ChatTalk | undefined, now: number): ChatTalk | undefined =>
    {
        const current = ChatTalkUtil.getCurrent(talk, now);
        return (current == undefined) ? undefined : {...current, at: now};
    },
    // Once they have been answered, however late: the talk goes on, or begins, unless their last line was for others.
    afterAnswer: (talk: ChatTalk | undefined, answererId: string, now: number): ChatTalk =>
    {
        const {objectIds} = talk ?? {objectIds: [answererId]};
        return (talk == undefined || objectIds.includes(answererId)) ? {objectIds, at: now} : talk;
    },
    // The talk, unless it is over.
    getCurrent: (talk: ChatTalk | undefined, now: number): ChatTalk | undefined =>
    {
        return (talk != undefined && now - talk.at <= TALK_KEPT_MS) ? talk : undefined;
    },
    // Whether someone still faces one they are talking with: turned away, they have it out of the middle of their view.
    keeps: (talk: ChatTalk | undefined, one: {objectId: string, at: Vec3}, speaker: Vec3, facing: Vec3,
        viewDegrees: number): boolean =>
    {
        return talk != undefined && talk.objectIds.includes(one.objectId)
            && NpcFacingUtil.isCentered(speaker, facing, one.at, viewDegrees);
    },
}

export default ChatTalkUtil;
