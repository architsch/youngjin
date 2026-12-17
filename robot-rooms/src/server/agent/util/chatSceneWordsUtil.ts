import { ChatPlaceKind } from "../../../shared/object/types/chatPlaceKind";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatSceneTie } from "../../../shared/object/types/chatSceneTie";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import { CHAT_DOOR_TO_WEB_PAGE } from "../../../shared/object/util/chatSceneUtil";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import RoomDescUtil, { ROOM_MARK_WORDS } from "../../../shared/room/util/roomDescUtil";
import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { HUB_ROOM_ID_KEYWORD } from "../../../shared/system/sharedConstants";
import HubRoomUtil from "../../room/util/hubRoomUtil";
import { ChatRoomKind } from "../types/chatRoomKind";
import ChatSceneSetting from "../types/chatSceneSetting";
import HelperRemarkUtil from "./helperRemarkUtil";

const K = ChatTaskKindEnumMap;
// How far off something is said to be, by its distance across the floor in world units; "far off" beyond the last.
export const CHAT_SCENE_NEARNESS = [{within: 3, words: "right by you"}, {within: 8, words: "near"},
    {within: 16, words: "a walk away"}];
export const CHAT_SCENE_FAR = "far off";
const ROOMS: {[room in ChatRoomKind]: string} = {
    mainHub: "the Main Hub, the public room newcomers arrive in",
    guestRoom: "a guest room, one of the public rooms whose doors are on the Main Hub's second floor",
    hub: "one of the public rooms, neither the Main Hub nor a guest room",
    players: "a room one of the players made",
    singlePlayer: "a single-player room, where the visitor is on their own with you",
};
// Where someone may have a place of their own, as told in each kind of room: an empty area of a guest room, never of
// another. Told as it is to be said, with no "they", which would be repeated as it is; a pet repeats the first sentence,
// so it is short.
const IN_GUEST_ROOM = "Enter one through its door, and build in any empty area that nobody has reserved. Never in an empty "
    + "area of this room, which is no guest room.";
const BY_MAIN_HUB = `go to the Main Hub's second floor, and visit a guest room there. ${IN_GUEST_ROOM}`;
// Said in the Main Hub by one who is on that floor already, as whoever it answers mostly is too.
const ON_THIS_FLOOR = `visit a guest room on this floor, and build there. ${IN_GUEST_ROOM}`;
const OWN_PLACES: {[room in ChatRoomKind]: string} = {
    mainHub: `visit a guest room on the second floor, and build there. ${IN_GUEST_ROOM}`,
    guestRoom: "build in any empty area of this guest room that nobody has reserved. The doors to the other guest rooms "
        + "are on the Main Hub's second floor.",
    hub: BY_MAIN_HUB,
    players: BY_MAIN_HUB,
    singlePlayer: BY_MAIN_HUB,
};
// Each kind of room in a few words: where a door leads, and where something was said.
const ROOM_NAMES: {[room in ChatRoomKind]: string} = {mainHub: "the Main Hub", guestRoom: "a guest room",
    hub: "another public room", players: "a room one of the players made", singlePlayer: "a single-player room"};
const PLACES: {[place in ChatPlaceKind]: string} = {
    nook: "a nook closed in by walls, like a small room",
    corner: "a corner between walls",
    open: "an open spot, away from the walls",
    floor: "another floor",
    far: "the far end of where you can walk",
};
// Whoever may move about, by what they are.
const MOVERS: {[objectType: string]: string} = {Pet: "a pet", Npc: "a guide", Player: "a person", Agent: "an AI agent"};
// Whose a pet is, by its tie; {owner} is the name of whoever else owns it.
const PET_TIES: {[tie in ChatSceneTie]?: string} = {roomsPet: "the room's pet", theirPet: "their pet",
    yourHumansPet: "your human's pet", othersPet: "{owner}'s pet"};
// A thing no remark could name (see HelperRemarkUtil.describe), by its type.
const UNNAMED_THINGS: {[objectType: string]: string} = {Canvas: "a picture on the wall", Prop: "a small thing on show"};
// What it is about, by the kind of task; {who} is whoever asked.
const DOING: {[kind: ChatTaskKind]: string} = {
    [K.Go]: "on your way somewhere you said you would go",
    [K.Lead]: "showing {who} the way somewhere",
    [K.Join]: "keeping someone else company, as you said you would",
    [K.Follow]: "going along with {who}",
    [K.Avoid]: "keeping away from {who}",
    [K.Hop]: "hopping",
    [K.RunAbout]: "running about",
};

// What one that never leaves its post is told in place of what is around it within its reach (see
// HelperBehaviorUtil.walksOff).
export const KEEPS_POST_NOTE = "You keep to your post, and never leave it: of the DO lines, you can write only DO HOP.";
// What one that never leaves its room is told of where it is (see ChatSceneSetting.staysInRoom), before how far it sees
// someone bound for another room on their way (see TO_THE_DOOR).
export const STAYS_IN_ROOM_NOTE = "You never leave this room: you can't go through its doors, and have never been in any "
    + "other room. Asked to come with someone to another room, or to take them there, say you can't go in with them:";
const TO_THE_DOOR = {walks: "you can take them as far as the door that leads there, if they like",
    keepsPost: "tell them where the door that leads there is"};

// Where a helper or a pet is, what is in its room and what it is doing, in the words its reply is told them in (see
// ChatSceneUtil, which finds what is in its room, and ChatReplyUtil, whose DO lines name what is within its reach by
// number).
const ChatSceneWordsUtil =
{
    // All a reply is told of the moment it is asked for in (see HelperChatUtil.reply): what is remembered of whoever it
    // answers, as given; where it is, with the room's description, that it never leaves it (for one that doesn't), how to
    // have a place of one's own and the way to the Main Hub; what is in its room, in the order given, each within its
    // reach by its number, from 1 (none for one that keeps to its post, which is told so); and what an answer of its own
    // has it doing, if anything, and whether for whoever it now answers, or else what it has broken off to answer, after
    // "What you are doing now:", if anything.
    compose: (remembered: string, scene: ChatSceneSetting, doing: ChatTaskKind | undefined, doingForThem: boolean,
        brokeOff: string = ""): string =>
    {
        return [remembered, describeWhere(scene), describeAround(scene), describeDoing(doing, doingForThem, brokeOff)]
            .filter(part => part.length > 0).join("\n\n");
    },
    // The kind of room a helper or a pet in this one answers in: what its description marks it as, if anything (see
    // RoomDescUtil); a room the server doesn't hold, one a player made.
    getRoomKind: (room: Room | undefined): ChatRoomKind =>
    {
        if (room?.roomType == RoomTypeEnumMap.SinglePlayer)
            return "singlePlayer";
        return RoomDescUtil.getMark(room?.roomDesc ?? "") ?? ((room?.roomType == RoomTypeEnumMap.Hub) ? "hub" : "players");
    },
    // The room in words, after "in" (see HelperIdentity.place).
    describeRoom: (room: ChatRoomKind): string =>
    {
        return ROOMS[room];
    },
    // Likewise where it is, in a few words, as a line of a pet's talk is marked with it (see PetChatUtil.reply): of the
    // Main Hub, the floor too, since what it says there of a guest room goes by that.
    nameWhere: ({room, onSecondFloor}: ChatSceneSetting): string =>
    {
        return `${ROOM_NAMES[room]}${(room == "mainHub" && onSecondFloor) ? ", on its second floor" : ""}`;
    },
}

function describeWhere({room, roomDesc, onSecondFloor, around, keepsPost, staysInRoom}: ChatSceneSetting): string
{
    const said = getSaid(roomDesc);
    const ownPlace = (room == "mainHub" && onSecondFloor) ? ON_THIS_FLOOR : OWN_PLACES[room];
    return [`Where you are: ${ROOMS[room]}.${(said.length > 0) ? ` An admin of the game describes it as "${said}".` : ""}`,
        ...(staysInRoom ? [`- ${STAYS_IN_ROOM_NOTE} ${TO_THE_DOOR[keepsPost ? "keepsPost" : "walks"]}, and they go on `
            + "without you."] : []),
        `- Asked where they can build, whether they can build here, or how to have a room or a house of their own: ${ownPlace}`,
        `- Asked where the Main Hub is: ${describeWayToMainHub(room, around, keepsPost, staysInRoom)}`].join("\n");
}

// What a room's description says of it beyond what it marks the room as: "" for one of the mark's words alone.
function getSaid(roomDesc: string): string
{
    const said = RoomDescUtil.canonicalize(roomDesc);
    return Object.values(ROOM_MARK_WORDS).includes(said.toLowerCase()) ? "" : said;
}

function describeWayToMainHub(room: ChatRoomKind, subjects: ChatSceneSubject[], keepsPost: boolean,
    staysInRoom: boolean): string
{
    if (room == "mainHub")
        return "they are in it already.";
    const door = findMainHubDoor(subjects);
    if (door == undefined)
        return `say: Find the door that says "Main Hub".`;
    if (!keepsPost && !door.subject.outOfReach)
    {
        return `its door is within your reach: lead them to it (DO LEAD ${door.number}), for them to go through`
            + `${staysInRoom ? " without you" : ""}.`;
    }
    return `it is through ${describeThing(door.subject)}, ${whereOf(door.subject)}. `
        + `${keepsPost ? "You keep to your post" : "That door is out of your reach"}, so you can't lead them there: `
        + "tell them where to find it.";
}

// The door to the Main Hub: by the words on its plate, letter case and line breaks aside, else by where it leads; one
// within reach before others, and the nearest. With its place in the scene, from 1.
function findMainHubDoor(subjects: ChatSceneSubject[]): {subject: ChatSceneSubject, number: number} | undefined
{
    const doors = subjects.map((subject, i) => ({subject, number: i + 1}))
        .filter(({subject}) => subject.objectType == "Door")
        .sort((a, b) => Number(a.subject.outOfReach ?? false) - Number(b.subject.outOfReach ?? false)
            || a.subject.distance - b.subject.distance);
    return doors.find(({subject}) =>
        LabelTextUtil.toName(subject.text ?? "").toLowerCase().includes(ROOM_MARK_WORDS.mainHub))
        ?? doors.find(({subject}) =>
            RoomDescUtil.getMark(HubRoomUtil.roomDescByHubRoomID[subject.leadsTo ?? ""] ?? "") == "mainHub");
}

// Those within its reach by their numbers, and the rest after them, which no answer may send it to; for one that keeps
// to its post, all of them so.
function describeAround({around, keepsPost}: ChatSceneSetting): string
{
    const numbered = keepsPost ? []
        : around.map((subject, i) => ({subject, number: i + 1})).filter(({subject}) => !subject.outOfReach);
    const others = around.filter(subject => keepsPost || subject.outOfReach);
    const parts = [keepsPost ? KEEPS_POST_NOTE
        : (numbered.length == 0) ? "Around you now there is nothing a DO line could name by number."
        : ["Around you now, each with the number a DO line names it by, which is never said aloud (whoever you answer is "
            + "none of these):",
            ...numbered.map(({subject, number}) => `${number}. ${nameOf(subject)}: ${whereOf(subject)}`)].join("\n")];
    if (others.length > 0)
    {
        parts.push([keepsPost ? "In this room now (whoever you answer is none of these):"
            : "Also in this room, which no DO line names:",
            ...others.map(subject => `- ${nameOf(subject)}: ${whereOf(subject)}`)].join("\n"));
    }
    return parts.join("\n");
}

function describeDoing(kind: ChatTaskKind | undefined, forThem: boolean, brokeOff: string): string
{
    const doing = (kind == undefined) ? undefined : DOING[kind];
    return (doing == undefined) ? `What you are doing now: ${(brokeOff.length > 0) ? brokeOff : "nothing in particular."}`
        : `What you are doing now: ${doing.replace("{who}", forThem ? "them, as they asked" : "someone else, who asked")}`
            + " (DO STOP gives it up).";
}

function nameOf(subject: ChatSceneSubject): string
{
    if (subject.objectType == "Place")
    {
        return (subject.place != "floor") ? PLACES[subject.place ?? "open"]
            : (subject.floors > 0) ? "the floor above" : "the floor below";
    }
    const mover = MOVERS[subject.objectType];
    if (mover != undefined)
    {
        const whose = (subject.tie == undefined) ? undefined
            : PET_TIES[subject.tie]?.replace("{owner}", subject.ownerName ?? "someone else");
        const what = (subject.tie == "yourHuman") ? `your human, ${mover}` : whose ?? mover;
        return ((subject.name ?? "").length > 0) ? `${subject.name}, ${what}` : what;
    }
    const thing = describeThing(subject);
    return (subject.objectType == "Door") ? `${thing}, ${describeDestination(subject.leadsTo ?? "")}` : thing;
}

function describeThing(subject: ChatSceneSubject): string
{
    const thing = HelperRemarkUtil.describe(subject);
    if (thing == undefined)
        return UNNAMED_THINGS[subject.objectType] ?? `a ${subject.objectType.toLowerCase()}`;
    return (thing.kind == "art") ? `${thing.name}, a painting` : thing.name;
}

// Where a door leads (see ChatSceneUtil.getDoorDestination): to a hub, with what its description marks it as and says.
function describeDestination(leadsTo: string): string
{
    if (leadsTo == CHAT_DOOR_TO_WEB_PAGE)
        return "out of the game, to a web page";
    if (leadsTo.length == 0)
        return "which leads nowhere";
    if (leadsTo == HUB_ROOM_ID_KEYWORD)
        return "to one of the public rooms";
    const hubDesc = HubRoomUtil.roomDescByHubRoomID[leadsTo];
    if (hubDesc != undefined)
    {
        const said = getSaid(hubDesc);
        return `to ${ROOM_NAMES[RoomDescUtil.getMark(hubDesc) ?? "hub"]}`
            + `${(said.length > 0) ? `, described as "${said}"` : ""}`;
    }
    if (SinglePlayerModeConfigMap[leadsTo] != undefined)
        return `to ${ROOM_NAMES.singlePlayer}, where they would be on their own`;
    return `to ${ROOM_NAMES.players}`;
}

function whereOf(subject: ChatSceneSubject): string
{
    const across = CHAT_SCENE_NEARNESS.find(({within}) => subject.distance <= within)?.words ?? CHAT_SCENE_FAR;
    const isFloor = subject.objectType == "Place" && subject.place == "floor";
    return (subject.floors == 0 || isFloor) ? across : `${across}, on the floor ${subject.floors > 0 ? "above" : "below"}`;
}

export default ChatSceneWordsUtil;
