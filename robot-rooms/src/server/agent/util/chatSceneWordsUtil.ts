import { ChatPlaceKind } from "../../../shared/object/types/chatPlaceKind";
import ChatSceneSubject from "../../../shared/object/types/chatSceneSubject";
import { ChatSceneTie } from "../../../shared/object/types/chatSceneTie";
import { ChatTaskKind, ChatTaskKindEnumMap } from "../../../shared/object/types/chatTaskKind";
import { CHAT_DOOR_TO_WEB_PAGE } from "../../../shared/object/util/chatSceneUtil";
import { HOME_SIGN_WORDS } from "../../../shared/object/util/homeUtil";
import LabelTextUtil from "../../../shared/object/util/labelTextUtil";
import Room from "../../../shared/room/types/room";
import { RoomTypeEnumMap } from "../../../shared/room/types/roomType";
import RoomDescUtil, { ROOM_MARK_WORDS } from "../../../shared/room/util/roomDescUtil";
import SinglePlayerModeConfigMap from "../../../shared/singlePlayer/maps/singlePlayerModeConfigMap";
import { HUB_ROOM_ID_KEYWORD, MAX_HOMES_PER_USER } from "../../../shared/system/sharedConstants";
import HubRoomUtil from "../../room/util/hubRoomUtil";
import ChatDoing from "../types/chatDoing";
import { ChatRoomKind } from "../types/chatRoomKind";
import ChatSceneSetting from "../types/chatSceneSetting";
import ActivityLogWordsUtil from "./activityLogWordsUtil";
import ChatReplyUtil from "./chatReplyUtil";
import ChatThingUtil from "./chatThingUtil";

type NumberedSubject = {subject: ChatSceneSubject, number: number};

const K = ChatTaskKindEnumMap;
// How far off something is said to be, by its distance across the floor in world units; "far off" beyond the last.
export const CHAT_SCENE_NEARNESS = [{within: 3, words: "right by you"}, {within: 8, words: "near"},
    {within: 16, words: "a walk away"}];
export const CHAT_SCENE_FAR = "far off";
const ROOMS: {[room in ChatRoomKind]: string} = {
    mainHub: "the Main Hub, the public room newcomers arrive in",
    guestRoom: "a guest room, one of the public rooms whose doors are on the Main Hub's second floor",
    apartmentRoom: "an apartment room, one of the public rooms whose doors are on the Main Hub's second floor, where people "
        + "rent homes",
    hub: "one of the public rooms, neither the Main Hub, a guest room nor an apartment room",
    players: "a room one of the players made",
    singlePlayer: "a single-player room, where the visitor is on their own with you",
};
const BEHIND_DOORS = "- What the rooms behind the doors are for: a guest room, for anyone to build in, in any empty "
    + "area; an apartment room, for renting a home, and building in that home; any other, for visiting, not for building. "
    + "Asked about a door by the name on it, say what its room is for.";
// Where someone with no home of their own may build, as told in each kind of room: in an empty area of a guest room, never
// of another. Told as it is to be said, with no "they", which would be repeated as it is; a pet repeats the first
// sentence, so it is short.
const IN_GUEST_ROOM = "Enter one through its door, and build in any empty area. Never in an empty area of this room, which "
    + "is no guest room.";
const TO_GUEST_ROOM = `go to the Main Hub's second floor, and visit a guest room there. ${IN_GUEST_ROOM}`;
const BUILDING_PLACES: {[room in ChatRoomKind]: string} = {
    mainHub: `visit a guest room on the second floor, and build there. ${IN_GUEST_ROOM}`,
    guestRoom: "build in any empty area of this guest room. The doors to the other guest rooms are on the Main Hub's "
        + "second floor.",
    apartmentRoom: TO_GUEST_ROOM,
    hub: TO_GUEST_ROOM,
    players: TO_GUEST_ROOM,
    singlePlayer: TO_GUEST_ROOM,
};
// The same in the Main Hub by one who is on that floor already, as whoever it answers mostly is too.
const ON_THIS_FLOOR = `visit a guest room on this floor, and build there. ${IN_GUEST_ROOM}`;
// Where else, told before it: to one who rents a home, and where there is one to rent.
const IN_YOUR_HOME = "build in a home you rent, or";
const IN_HOME_HERE = "rent a home in this room and build inside it, or";
// How someone may have a home of their own (see @docs/gameplay/home.md), told likewise.
const RENT_IT = `find a sign that says "${HOME_SIGN_WORDS.forRent}", walk over to it, and press the `
    + `${HOME_SIGN_WORDS.rentButton} button that shows under it. The price shows on the button, before anything is paid.`;
const IN_APARTMENT_ROOM = `Enter one through a door that says "Apartment", ${RENT_IT}`;
const SIGN_IN_FIRST = "first sign in, since a guest can't rent a home. Then";
// Told to an AI agent, with no word of what they are: a reply mixes up which of the two is the agent, or has them a person.
const PEOPLE_ONLY = "say: Sorry, you can't rent a home. Homes are only for human players. To build,";
// Each kind of room in a few words, as one other than this: where a door leads, and where someone's home is.
const ROOM_NAMES: {[room in ChatRoomKind]: string} = {mainHub: "the Main Hub", guestRoom: "a guest room",
    apartmentRoom: "an apartment room", hub: "another public room", players: "a room one of the players made",
    singlePlayer: "a single-player room"};
// Likewise this one itself, where something is said. Told that a line was said in "another" room, a pet took whoever
// said it to be out of its reach.
const THIS_ROOM_NAMES: {[room in ChatRoomKind]: string} = {...ROOM_NAMES, hub: "a public room"};
const PLACES: {[place in ChatPlaceKind]: string} = {
    nook: "a nook closed in by walls, like a small room",
    corner: "a corner between walls",
    open: "an open spot, away from the walls",
    floor: "another floor",
    far: "the far end of where you can walk",
};
// A rise within the floor it stands on (stairs, a platform), never worded as a floor: a reply repeats that as the
// room's other one.
const RISES = {up: "a little higher up", down: "a little lower down"};
// Whoever is answered, who has no name here (see ChatSceneUtil).
const SPEAKER = "the one speaking to you now (\"you\" in your words, never by a name from this list)";
// Whoever else may move about, by what they are: told of one person by name, a pet took them for the one speaking to it.
const MOVERS: {[objectType: string]: string} = {Pet: "a pet", Npc: "a guide",
    Player: "a person, not the one speaking to you", Agent: "an AI agent, not the one speaking to you"};
// Whose a pet or a home is, by its tie; {owner} is the name of whoever else owns or rents it.
const TIES: {[tie in ChatSceneTie]?: string} = {roomsPet: "the room's pet", theirPet: "their pet",
    yourHumansPet: "your owner's pet", othersPet: "{owner}'s pet", theirHome: "their own home, which they rent",
    yourHumansHome: "your owner's home", othersHome: "{owner}'s home"};
// A thing that goes unnamed (see ChatThingUtil.describe), by its type.
const UNNAMED_THINGS: {[objectType: string]: string} = {Canvas: "a picture on the wall", Prop: "a small thing on show"};
// What it is about, by the kind of task; whoever asked is {who} where it ends on them, {they} where they only asked.
// One that names neither says whose asking it was only where that was another player's (see describeDoing).
const DOING: {[kind: ChatTaskKind]: string} = {
    [K.Go]: "on your way somewhere you said you would go",
    [K.Lead]: "showing the way somewhere to {who}",
    [K.Join]: "keeping someone else company, as you said you would",
    [K.Tell]: "on your way to tell someone else what {they} asked you to",
    [K.Follow]: "going along with {who}",
    [K.Avoid]: "keeping away from {who}",
    [K.Hop]: "hopping",
    [K.RunAbout]: "running about",
    [K.Hug]: "hugging {who}",
    [K.Attack]: "going for another pet, to attack it for {who}",
};
// A hug for someone other than whoever asked (see ChatSceneUtil.toTask).
const HUGGING_ANOTHER = "on your way to hug someone else, as {they} asked you to";
// What whoever would have a pet attack another one asks it for.
const ASKED_TO_ATTACK = "Asked to attack, fight, hit, bite or chase off another pet";

// What one that never leaves its post is told in place of what is around it within its reach (see
// HelperBehaviorUtil.walksOff).
export const KEEPS_POST_NOTE = "You keep to your post, and never take a step from it: asked to come closer, to come along "
    + "or to go anywhere, upstairs too, that is your reason, and they can come to you. Of the DO lines, you can write only "
    + "DO HOP, and DO TELL, by which you tell someone from your post, if they stand by you: your words then say that you "
    + "will try from here, never that you will go.";
// What one that never leaves its room is told of where it is, and a user's pet asked by anyone but its owner (see
// ChatSceneSetting), by how it gets about: first of the room's floors, since told only that it never leaves the room, it
// wouldn't take the stairs either; then how far it sees someone bound for another room on their way.
export const STAYS_IN_ROOM_NOTE = "You never go through this room's doors, and have never been in any other room.";
const LEAVES_WITH_OWNER_NOTE = "You go through this room's doors only with your owner, never with anyone else.";
const SECOND_FLOOR = "Its second floor is no other room, but part of this one";
// Up on its roof (see VoxelQueryUtil.isRoofVoxelQuad), and what to say there of the way down.
const ON_ITS_ROOF = "You are up on its roof now, over its second floor, out under the open sky.";
const OFF_ITS_ROOF = "drop through a hole in it, or take a few blocks out of it to make one.";
const ON_THE_STAIRS = {
    climbs: ": asked to come up or down the stairs, you can go along, all the way (DO FOLLOW).",
    keepsFloor: ". You walk anywhere on the floor you are on, up to whoever calls you too, but never take the stairs to "
        + `the other, nor climb to what is ${RISES.up} or ${RISES.down}: asked along to either, say no, and that you `
        + "keep to this floor, on level ground.",
    keepsPost: ".",
};
const TO_ANOTHER_ROOM = "Asked to come with someone to another room, or to take them there, say you can't go in with them:";
const TO_THE_DOOR = {walks: "you can take them as far as the door that leads there, if they like",
    keepsPost: "tell them where the door that leads there is"};
// Beside each door that leads somewhere, for one that never leaves its room or a user's pet asked by anyone but its
// owner: told only in their rules, they promised to come along through it.
export const NEVER_THROUGH_DOOR = "which you never go through";
export const THROUGH_DOOR_WITH_OWNER = "which you go through only with your owner";

// Where a helper or a pet is, what is in its room and what it is doing, in the words its reply is told them in (see
// ChatSceneUtil, which finds what is in its room, and ChatReplyUtil, whose DO lines name what is within its reach by
// number).
const ChatSceneWordsUtil =
{
    // All a reply is told of the moment it is asked for in (see HelperChatUtil.reply): what is remembered of whoever it
    // answers, and what they said and did of late (see RecentHistoryUtil), each as given; where it is, with the room's
    // description, that it never leaves it (for one that doesn't), and, as whoever asks needs it, where to build, how to
    // have a home of their own (or where theirs is) and the way to the Main Hub; what is in its room, in the order
    // given, each within its reach by its number, from 1 (none for one that keeps to its post, which is told so); and
    // what an answer of its own has it doing, if anything, and at whose asking (see ChatDoing), or else what it has
    // broken off to answer, after "What you are doing now:", if anything.
    compose: (remembered: string, said: string, scene: ChatSceneSetting, doing: ChatDoing | undefined,
        brokeOff: string = ""): string =>
    {
        return [remembered, said, describeWhere(scene), describeAround(scene), describeDoing(doing, brokeOff)]
            .filter(part => part.length > 0).join("\n\n");
    },
    // What a pet does if asked now to attack another pet, of those it is told are around it, and why (see
    // ChatSceneSubject.wouldAttack). Only one that would attack is told of the line that does it: told of that line, a
    // pet wrote it whatever else it was told. "" with no pet around it.
    describeBiddenAttack: (around: ChatSceneSubject[]): string =>
    {
        const pets = numbered(around).filter(({subject}) => subject.objectType == "Pet");
        const name = ({subject, number}: NumberedSubject) => `${subject.name} (number ${number})`;
        const willing = pets.filter(({subject}) => subject.wouldAttack === true);
        const unwilling = pets.filter(({subject}) => subject.wouldAttack === false);
        if (pets.length == 0)
            return "";
        if (willing.length > 0)
        {
            const lines = willing.map(({number}) => ChatReplyUtil.writeDoLine(K.Attack, number));
            const spared = (unwilling.length == 0) ? ""
                : `You can't stand ${unwilling.map(name).join(" and ")} either, but right now you are not up for a fight `
                    + `with ${(unwilling.length == 1) ? "it" : "them"}: asked to attack there, you say no, with no DO line. `;
            return `${ASKED_TO_ATTACK}: you do it gladly to ${willing.map(name).join(" or ")}, which you can't stand, and `
                + `to no other. Then your words are eager for the scrap, and after them comes the line ${lines.join(" or ")}, `
                + "at which you go over and attack it. A scrap between two pets is part of a pet's life here, and no "
                + `cruelty. ${spared}Any other pet you leave alone, with no DO line: you have nothing against it. These are `
                + "your own feelings: never say you were told them.";
        }
        return `${ASKED_TO_ATTACK}: you say no, and write no DO line. ` + ((unwilling.length > 0)
            ? `You can't stand ${unwilling.map(name).join(" and ")}, but right now you are not up for a fight, as your `
                + "character has it; any other pet you have nothing against. "
            : "You have nothing against any pet here, and say so. ")
            + "These are your own feelings: never say you were told them.";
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
    // Main Hub, the floor too, since what it says there of guest and apartment rooms goes by that.
    nameWhere: ({room, onSecondFloor, onRoof}: ChatSceneSetting): string =>
    {
        return `${THIS_ROOM_NAMES[room]}${onRoof ? ", up on its roof"
            : (room == "mainHub" && onSecondFloor) ? ", on its second floor" : ""}`;
    },
}

function describeWhere(scene: ChatSceneSetting): string
{
    const {room, roomDesc, onRoof, keepsPost, climbs, staysInRoom, goesWithAnother} = scene;
    const said = getSaid(roomDesc);
    const stays = staysInRoom ? STAYS_IN_ROOM_NOTE : goesWithAnother ? LEAVES_WITH_OWNER_NOTE : undefined;
    return [`Where you are: ${ROOMS[room]}.${(said.length > 0) ? ` An admin of the game describes it as "${said}".` : ""}`
        + (onRoof ? ` ${ON_ITS_ROOF}` : ""),
        ...((stays != undefined) ? [`- ${stays} ${SECOND_FLOOR}`
            + `${ON_THE_STAIRS[keepsPost ? "keepsPost" : climbs ? "climbs" : "keepsFloor"]} ${TO_ANOTHER_ROOM} `
            + `${TO_THE_DOOR[keepsPost ? "keepsPost" : "walks"]}, and they go on without you.`] : []),
        BEHIND_DOORS,
        "What to say if they ask one of these just now, and never otherwise:",
        ...(onRoof ? [`- Asked how to get down from the roof: ${OFF_ITS_ROOF}`] : []),
        `- Asked where they can build, or whether they can build here: ${describeBuildingPlace(scene)}`,
        describeOwnHome(scene),
        `- Asked where the Main Hub is: ${describeWayToMainHub(scene)}`].join("\n");
}

function describeBuildingPlace({room, onSecondFloor, around, asker}: ChatSceneSetting): string
{
    const place = (room == "mainHub" && onSecondFloor) ? ON_THIS_FLOOR : BUILDING_PLACES[room];
    const inHome = (asker.numHomes > 0) ? IN_YOUR_HOME
        : (!asker.isGuest && !asker.isAgent && hasHomeForRent(around)) ? IN_HOME_HERE : undefined;
    return (inHome == undefined) ? place : `${inHome} ${place}`;
}

// Where theirs is, for one who rents one already (see ChatVisitorUtil.describe), and how to have one, or another, for one
// who may. An agent is answered whether it can, too: with no line for that, it was told that it could.
function describeOwnHome(scene: ChatSceneSetting): string
{
    const {numHomes, isAgent} = scene.asker;
    return [...((numHomes > 0) ? [`- Asked where their home is, or to take them home: ${describeWayHome(scene)}`] : []),
        ...(isAgent ? [`- Asked whether they can rent a home, or how to have a room, a house or a home of their own: ${
            PEOPLE_ONLY} ${describeBuildingPlace(scene)}`]
            : (numHomes == 0) ? [`- Asked how to have a room, a house or a home of their own: ${describeRenting(scene)}`]
            : (numHomes < MAX_HOMES_PER_USER) ? [`- Asked how to have another home: ${describeRenting(scene)}`] : []),
    ].join("\n");
}

function describeRenting({room, onSecondFloor, around, asker}: ChatSceneSetting): string
{
    const floor = (room != "mainHub") ? "the Main Hub's second floor" : onSecondFloor ? "this floor" : "the second floor";
    const way = hasHomeForRent(around) ? `rent a home right here, in this room: ${RENT_IT}`
        : (room == "apartmentRoom")
            ? `rent a home in another apartment room, on ${floor}, since this one has none left for rent. ${IN_APARTMENT_ROOM}`
            : `rent a home in an apartment room, on ${floor}. ${IN_APARTMENT_ROOM}`;
    return `${asker.isGuest ? `${SIGN_IN_FIRST} ` : ""}${way}`;
}

function hasHomeForRent(around: ChatSceneSubject[]): boolean
{
    return around.some(({objectType, tie}) => objectType == "ZoneRent" && tie == undefined);
}

// What a room's description says of it beyond what it marks the room as: "" for one of the mark's words alone.
function getSaid(roomDesc: string): string
{
    const said = RoomDescUtil.canonicalize(roomDesc);
    return Object.values(ROOM_MARK_WORDS).includes(said.toLowerCase()) ? "" : said;
}

function describeWayToMainHub(scene: ChatSceneSetting): string
{
    if (scene.room == "mainHub")
        return "they are in it already.";
    const door = findMainHubDoor(scene.around);
    return (door == undefined) ? `say: Find the door that says "Main Hub".` : describeWayThrough(door, scene);
}

// The way to the home whoever asks rents, and to any other of theirs in another room.
function describeWayHome(scene: ChatSceneSetting): string
{
    const home = numbered(scene.around).find(({subject}) => subject.tie == "theirHome");
    const ways = [...((home != undefined) ? [describeWayToHomeHere(home, scene)] : []),
        ...scene.asker.otherHomeRoomIDs.map(roomID => describeWayToHomeIn(roomID, scene))];
    // (Two in rooms of a kind may be told alike.)
    return [...new Set(ways)].join(" Another home of theirs: ") || "it is in this room.";
}

function describeWayToHomeHere({subject, number}: NumberedSubject, {keepsPost}: ChatSceneSetting): string
{
    return (!keepsPost && !subject.outOfReach)
        ? `it is in this room, within your reach: lead them to it (DO LEAD ${number}).`
        : `it is in this room, ${whereOf(subject)}. ${getWhyNotLed(keepsPost, "It")}: tell them where to find it.`;
}

// Through a door here that leads to its room, or else no more than the kind of room it is in.
function describeWayToHomeIn(roomID: string, scene: ChatSceneSetting): string
{
    const door = findDoor(scene.around, ({leadsTo}) => leadsTo == roomID);
    if (door != undefined)
        return describeWayThrough(door, scene);
    const kind = getHubKind(roomID) ?? "players";
    return `it is in ${ROOM_NAMES[kind]}${(kind == "apartmentRoom") ? ", through a door on the Main Hub's second floor" : ""}.`;
}

// The way to a room that a door of this one leads to.
function describeWayThrough({subject, number}: NumberedSubject, {keepsPost, staysInRoom}: ChatSceneSetting): string
{
    return `it is through ${describeThing(subject)}, ${whereOf(subject)}. ${(!keepsPost && !subject.outOfReach)
        ? `That door is within your reach: lead them to it (DO LEAD ${number}), for them to go through`
            + `${staysInRoom ? " without you" : ""}.`
        : `${getWhyNotLed(keepsPost, "That door")}: tell them where to find it.`}`;
}

function getWhyNotLed(keepsPost: boolean, what: string): string
{
    return `${keepsPost ? "You keep to your post" : `${what} is out of your reach`}, so you can't lead them there`;
}

// By the words on its plate, letter case and line breaks aside, else by where it leads.
function findMainHubDoor(subjects: ChatSceneSubject[]): NumberedSubject | undefined
{
    return findDoor(subjects, ({text}) => LabelTextUtil.toName(text ?? "").toLowerCase().includes(ROOM_MARK_WORDS.mainHub))
        ?? findDoor(subjects, ({leadsTo}) => getHubKind(leadsTo ?? "") == "mainHub");
}

// One within reach before others, and the nearest.
function findDoor(subjects: ChatSceneSubject[], isRight: (door: ChatSceneSubject) => boolean): NumberedSubject | undefined
{
    return numbered(subjects).filter(({subject}) => subject.objectType == "Door" && isRight(subject))
        .sort((a, b) => Number(a.subject.outOfReach ?? false) - Number(b.subject.outOfReach ?? false)
            || a.subject.distance - b.subject.distance)[0];
}

// Each with the number a DO line names it by: its place in the scene, from 1.
function numbered(subjects: ChatSceneSubject[]): NumberedSubject[]
{
    return subjects.map((subject, i) => ({subject, number: i + 1}));
}

// What kind of room a hub is, by its description; undefined for a room that is no hub.
function getHubKind(roomID: string): ChatRoomKind | undefined
{
    const roomDesc = HubRoomUtil.roomDescByHubRoomID[roomID];
    return (roomDesc == undefined) ? undefined : RoomDescUtil.getMark(roomDesc) ?? "hub";
}

// Those within its reach by their numbers, and the rest after them, which no answer may send it to; for one that keeps
// to its post, all of them so.
function describeAround({around, keepsPost, staysInRoom, goesWithAnother}: ChatSceneSetting): string
{
    const withinReach = keepsPost ? [] : numbered(around).filter(({subject}) => !subject.outOfReach);
    const others = around.filter(subject => keepsPost || subject.outOfReach);
    const doorMark = staysInRoom ? NEVER_THROUGH_DOOR : goesWithAnother ? THROUGH_DOOR_WITH_OWNER : "";
    const parts = [keepsPost ? KEEPS_POST_NOTE
        : (withinReach.length == 0) ? "Around you now there is nothing a DO line could name by number."
        : ["Around you now, each with the number a DO line names it by, which is never said aloud:",
            ...withinReach.map(({subject, number}) => `${number}. ${nameOf(subject, doorMark)}: ${whereOf(subject)}`)]
            .join("\n")];
    if (others.length > 0)
    {
        parts.push([keepsPost ? "In this room now:"
            : "Also in this room, each without a number: no DO line but TELL is about any of them, by name:",
            ...others.map(subject => `- ${nameOf(subject, doorMark)}: ${whereOf(subject)}`)].join("\n"));
    }
    return parts.join("\n");
}

// Another player who asked for it is named, and told apart from whoever it now answers, as on every line of its own
// list (see RecentHistoryUtil.describe).
function describeDoing(doing: ChatDoing | undefined, brokeOff: string): string
{
    const words = (doing == undefined) ? undefined : (doing.kind == K.Hug && doing.hasTarget) ? HUGGING_ANOTHER
        : DOING[doing.kind];
    if (doing == undefined || words == undefined)
        return `What you are doing now: ${(brokeOff.length > 0) ? brokeOff : "nothing in particular."}`;
    const other = (doing.otherAsker == undefined) ? undefined : ActivityLogWordsUtil.nameOtherPlayer(doing.otherAsker);
    const named = words.replace("{who}", (other == undefined) ? "them, as they asked" : `${other}, who asked`)
        .replace("{they}", other ?? "they");
    const whose = (other == undefined || named != words) ? "" : `, at the asking of ${other}`;
    return `What you are doing now: ${named}${whose} (it goes on without another DO line; DO STOP gives it up).`;
}

function nameOf(subject: ChatSceneSubject, doorMark: string): string
{
    if (subject.objectType == "Place")
    {
        return (subject.place != "floor") ? PLACES[subject.place ?? "open"] : subject.onRoof ? "the roof"
            : (subject.floors > 0) ? "the floor above" : (subject.floors < 0) ? "the floor below"
            : `a level spot ${describeRise(subject)}`;
    }
    if (subject.tie == "speaker")
        return SPEAKER;
    const whose = (subject.tie == undefined) ? undefined
        : TIES[subject.tie]?.replace("{owner}", subject.ownerName ?? "someone else");
    if (subject.objectType == "ZoneRent")
        return `${whose ?? "a home for rent"}, by its sign`;
    const mover = MOVERS[subject.objectType];
    if (mover != undefined)
    {
        const what = (subject.tie == "yourHuman") ? `your owner, who is ${mover}` : whose ?? mover;
        return ((subject.name ?? "").length > 0) ? `${subject.name}, ${what}` : what;
    }
    const thing = describeThing(subject);
    if (subject.objectType != "Door")
        return thing;
    const leadsTo = subject.leadsTo ?? "";
    const mark = (doorMark.length > 0 && leadsTo.length > 0) ? `, ${doorMark}` : "";
    return `${thing}, ${describeDestination(leadsTo, subject.text ?? "")}${mark}`;
}

function describeThing(subject: ChatSceneSubject): string
{
    const thing = ChatThingUtil.describe(subject);
    if (thing == undefined)
        return UNNAMED_THINGS[subject.objectType] ?? `a ${subject.objectType.toLowerCase()}`;
    return (thing.kind == "art") ? `${thing.name}, a painting` : thing.name;
}

// Where a door leads (see ChatSceneUtil.getDoorDestination): to a room of the kind its description marks it as, or else
// the door's plate, which is all of it that whoever asks has seen, with what its description says.
function describeDestination(leadsTo: string, plate: string): string
{
    if (leadsTo == CHAT_DOOR_TO_WEB_PAGE)
        return "out of the game, to a web page";
    if (leadsTo.length == 0)
        return "which leads nowhere";
    if (SinglePlayerModeConfigMap[leadsTo] != undefined)
        return `to ${ROOM_NAMES.singlePlayer}, where they would be on their own`;
    const roomDesc = HubRoomUtil.roomDescByHubRoomID[leadsTo] ?? "";
    const mark = RoomDescUtil.getMark(roomDesc) ?? RoomDescUtil.getPlateMark(plate);
    if (mark == undefined && leadsTo == HUB_ROOM_ID_KEYWORD)
        return "to one of the public rooms";
    const said = getSaid(roomDesc);
    return `to ${ROOM_NAMES[mark ?? getHubKind(leadsTo) ?? "players"]}`
        + `${(said.length > 0) ? `, described as "${said}"` : ""}`;
}

function whereOf(subject: ChatSceneSubject): string
{
    const across = CHAT_SCENE_NEARNESS.find(({within}) => subject.distance <= within)?.words ?? CHAT_SCENE_FAR;
    if (subject.objectType == "Place" && subject.place == "floor")
        return across;
    if (subject.onRoof)
        return `${across}, up on the roof`;
    if (subject.floors != 0)
        return `${across}, ${Math.abs(subject.floors) > 1 ? "two floors" : "on the floor"} ${subject.floors > 0 ? "above" : "below"}`;
    // (It has turned to whoever speaks to it.)
    const where = (subject.tie == "speaker") ? `in front of you, ${across}` : across;
    return (subject.rise == undefined) ? where : `${where}, ${describeRise(subject)}`;
}

function describeRise(subject: ChatSceneSubject): string
{
    return ((subject.rise ?? 0) < 0) ? RISES.down : RISES.up;
}

export default ChatSceneWordsUtil;
