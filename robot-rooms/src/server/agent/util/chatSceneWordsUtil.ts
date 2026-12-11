import ObjectTypeConfigMap from "../../../shared/object/maps/objectTypeConfigMap";
import { ChatPlaceKind } from "../../../shared/object/types/chatPlaceKind";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatSceneTie } from "../../../shared/object/types/chatSceneTie";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import ChatSceneUtil, { CHAT_DOOR_TO_WEB_PAGE } from "../../../shared/object/util/chatSceneUtil";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { HUB_ROOM_ID_KEYWORD } from "../../../shared/system/sharedConstants";
import RoomPickerUtil from "../../room/util/roomPickerUtil";
import { ChatRoomKind } from "../types/chatRoomKind";
import HelperRemarkUtil from "./helperRemarkUtil";

const K = ChatTaskKindEnumMap;
// How far off something is said to be, by its distance across the floor in world units; "far off" beyond the last.
export const CHAT_SCENE_NEARNESS = [{within: 3, words: "right by you"}, {within: 8, words: "near"},
    {within: 16, words: "a walk away"}];
export const CHAT_SCENE_FAR = "far off";
// A door's plate holding these words, letter case and line breaks aside, names the door to the Main Hub.
export const MAIN_HUB_PLATE_WORDS = "main hub";
const ROOMS: {[room in ChatRoomKind]: string} = {
    mainHub: "the Main Hub, the public room newcomers arrive in",
    guestRoom: "a guest room, one of the public rooms whose doors are on the Main Hub's second floor",
    hub: "one of the public hubs",
    players: "a room one of the players made",
    singlePlayer: "a single-player room, where the visitor is on their own with you",
};
// Where someone may have a place of their own, as told in each kind of room.
const GUEST_ROOM_AREA = "they can visit a guest room on the Main Hub's second floor, and claim one of its empty areas.";
const OWN_PLACES: {[room in ChatRoomKind]: string} = {
    mainHub: "they can go to a guest room on the second floor, and claim one of its empty areas.",
    guestRoom: "they can claim an empty area of this guest room. The doors to the other guest rooms are on the Main "
        + "Hub's second floor.",
    hub: GUEST_ROOM_AREA,
    players: GUEST_ROOM_AREA,
    singlePlayer: GUEST_ROOM_AREA,
};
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

// Where a helper or a pet is, what is in its room and what it is doing, in the words its reply is told them in (see
// ChatSceneUtil, which finds what is in its room, and ChatReplyUtil, whose DO lines name what is within its reach by
// number).
const ChatSceneWordsUtil =
{
    // All a reply is told of the moment it is asked for in (see HelperChatUtil.reply): what is remembered of whoever it
    // answers, as given; where it is, with how to have a place of one's own and the way to the Main Hub; what is in its
    // room, in the order given, each within its reach by its number, from 1 (none for one that keeps to its post, which
    // is told so); and what an answer of its own has it doing, if anything, and whether for whoever it now answers.
    compose: (remembered: string, scene: {room: ChatRoomKind, around: ChatSceneSubject[], keepsPost: boolean},
        doing: ChatTaskKind | undefined, doingForThem: boolean): string =>
    {
        return [remembered, describeWhere(scene.room, scene.around, scene.keepsPost),
            describeAround(scene.room, scene.around, scene.keepsPost), describeDoing(doing, doingForThem)]
            .filter(part => part.length > 0).join("\n\n");
    },
    // The kind of room a helper or a pet in this one answers in; a room the server doesn't hold, one a player made.
    getRoomKind: (room: Room | undefined): ChatRoomKind =>
    {
        if (room?.roomType == RoomTypeEnumMap.SinglePlayer)
            return "singlePlayer";
        if (room == undefined || room.roomType != RoomTypeEnumMap.Hub)
            return "players";
        const mainHubID = RoomPickerUtil.getMainHubRoomID();
        if (room.id == mainHubID)
            return "mainHub";
        return Object.values(room.objectById).some(obj => isDoor(obj.objectTypeIndex)
            && ChatSceneUtil.getDoorDestination(obj) == mainHubID) ? "guestRoom" : "hub";
    },
    // The room in words, after "in" (see HelperIdentity.place).
    describeRoom: (room: ChatRoomKind): string =>
    {
        return ROOMS[room];
    },
}

function describeWhere(room: ChatRoomKind, subjects: ChatSceneSubject[], keepsPost: boolean): string
{
    return [`Where you are: ${ROOMS[room]}.`,
        `- Asked how to have a room or a place of their own: ${OWN_PLACES[room]}`,
        `- Asked where the Main Hub is: ${describeWayToMainHub(room, subjects, keepsPost)}`].join("\n");
}

function describeWayToMainHub(room: ChatRoomKind, subjects: ChatSceneSubject[], keepsPost: boolean): string
{
    if (room == "mainHub")
        return "they are in it already.";
    const door = findMainHubDoor(subjects);
    if (door == undefined)
        return `say: Find the door that says "Main Hub".`;
    if (!keepsPost && !door.subject.outOfReach)
        return `its door is within your reach: lead them to it (DO LEAD ${door.number}), for them to go through.`;
    return `it is through ${describeThing(door.subject)}, ${whereOf(door.subject)}. `
        + `${keepsPost ? "You keep to your post" : "That door is out of your reach"}, so you can't lead them there: `
        + "tell them where to find it.";
}

// The door to the Main Hub: by the words on its plate, else by where it leads; one within reach before others, and
// the nearest. With its place in the scene, from 1.
function findMainHubDoor(subjects: ChatSceneSubject[]): {subject: ChatSceneSubject, number: number} | undefined
{
    const mainHubID = RoomPickerUtil.getMainHubRoomID();
    const doors = subjects.map((subject, i) => ({subject, number: i + 1}))
        .filter(({subject}) => subject.objectType == "Door")
        .sort((a, b) => Number(a.subject.outOfReach ?? false) - Number(b.subject.outOfReach ?? false)
            || a.subject.distance - b.subject.distance);
    return doors.find(({subject}) => LabelTextUtil.toName(subject.text ?? "").toLowerCase().includes(MAIN_HUB_PLATE_WORDS))
        ?? doors.find(({subject}) => mainHubID.length > 0 && subject.leadsTo == mainHubID);
}

// Those within its reach by their numbers, and the rest after them, which no answer may send it to; for one that keeps
// to its post, all of them so.
function describeAround(room: ChatRoomKind, subjects: ChatSceneSubject[], keepsPost: boolean): string
{
    const numbered = keepsPost ? []
        : subjects.map((subject, i) => ({subject, number: i + 1})).filter(({subject}) => !subject.outOfReach);
    const others = subjects.filter(subject => keepsPost || subject.outOfReach);
    const parts = [keepsPost ? KEEPS_POST_NOTE
        : (numbered.length == 0) ? "Around you now there is nothing a DO line could name by number."
        : ["Around you now, each with the number a DO line names it by (whoever you answer is none of these):",
            ...numbered.map(({subject, number}) => `${number}. ${nameOf(subject, room)}: ${whereOf(subject)}`)].join("\n")];
    if (others.length > 0)
    {
        parts.push([keepsPost ? "In this room now (whoever you answer is none of these):"
            : "Also in this room, which no DO line names:",
            ...others.map(subject => `- ${nameOf(subject, room)}: ${whereOf(subject)}`)].join("\n"));
    }
    return parts.join("\n");
}

function describeDoing(kind: ChatTaskKind | undefined, forThem: boolean): string
{
    const doing = (kind == undefined) ? undefined : DOING[kind];
    return (doing == undefined) ? "What you are doing now: nothing in particular."
        : `What you are doing now: ${doing.replace("{who}", forThem ? "them, as they asked" : "someone else, who asked")}`
            + " (DO STOP gives it up).";
}

function nameOf(subject: ChatSceneSubject, room: ChatRoomKind): string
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
    return (subject.objectType == "Door") ? `${thing}, ${describeDestination(subject.leadsTo ?? "", room)}` : thing;
}

function describeThing(subject: ChatSceneSubject): string
{
    const thing = HelperRemarkUtil.describe(subject);
    if (thing == undefined)
        return UNNAMED_THINGS[subject.objectType] ?? `a ${subject.objectType.toLowerCase()}`;
    return (thing.kind == "art") ? `${thing.name}, a painting` : thing.name;
}

// Where a door leads (see ChatSceneUtil.getDoorDestination), from a room of this kind: another hub is a guest room as
// seen from the Main Hub.
function describeDestination(leadsTo: string, room: ChatRoomKind): string
{
    if (leadsTo == CHAT_DOOR_TO_WEB_PAGE)
        return "out of the game, to a web page";
    if (leadsTo.length == 0)
        return "which leads nowhere";
    if (leadsTo == HUB_ROOM_ID_KEYWORD)
        return "to one of the public hubs";
    if (leadsTo == RoomPickerUtil.getMainHubRoomID())
        return "to the Main Hub";
    if (RoomPickerUtil.isHubRoomID(leadsTo))
        return (room == "mainHub") ? "to a guest room" : "to another public hub";
    if (SinglePlayerModeConfigMap[leadsTo] != undefined)
        return "to a single-player room, where they would be on their own";
    return "to a room one of the players made";
}

function whereOf(subject: ChatSceneSubject): string
{
    const across = CHAT_SCENE_NEARNESS.find(({within}) => subject.distance <= within)?.words ?? CHAT_SCENE_FAR;
    const isFloor = subject.objectType == "Place" && subject.place == "floor";
    return (subject.floors == 0 || isFloor) ? across : `${across}, on the floor ${subject.floors > 0 ? "above" : "below"}`;
}

function isDoor(objectTypeIndex: number): boolean
{
    return ObjectTypeConfigMap.getConfigByIndex(objectTypeIndex).objectType == "Door";
}

export default ChatSceneWordsUtil;
