// What the samplers of helpers' and pets' replies share (see sampleHelperReplies.js, samplePetReplies.js): the game's
// source bundled for them, with what it may spend of the helpers' API credit kept within the samplers' own daily budget
// (see samplingBudget.js), the game as the server would know it, made up (visitors, their rows' memory, a room around
// whoever answers), and how what a reply does and has remembered is printed (see ChatReplyUtil).

const path = require("path");
const Module = require("module");
const pictureManifest = require("../../../../../public/app/assets/pictures/manifest.json");
const { guardSpending } = require("./samplingBudget");

const REPO_ROOT = path.join(__dirname, "../../../..");
const MOVERS = ["Pet", "Npc", "Player", "Agent"];
// What every such sampler needs of the source, beside its own.
const SHARED_EXPORTS = `export { default as HelperChatUtil } from "./src/server/agent/util/helperChatUtil";
export { default as ChatMemoryUtil, CHAT_MEMORY_GENERAL_KEY } from "./src/server/agent/util/chatMemoryUtil";
export { default as ChatSceneWordsUtil } from "./src/server/agent/util/chatSceneWordsUtil";
export { default as ChatVisitorUtil } from "./src/server/agent/util/chatVisitorUtil";
export { default as ChatThingUtil, UNSPOKEN_KEYWORDS } from "./src/server/agent/util/chatThingUtil";
export { default as SaidLinesUtil } from "./src/server/agent/util/saidLinesUtil";
export { default as DBChatMemoryUtil } from "./src/server/db/util/dbChatMemoryUtil";
export { default as ServerUserManager } from "./src/server/user/serverUserManager";
export { default as ChatSceneUtil } from "./src/shared/object/util/chatSceneUtil";
export { default as ObjectTypeConfigMap } from "./src/shared/object/maps/objectTypeConfigMap";
export { default as MessageLinkUtil } from "./src/shared/object/util/messageLinkUtil";
export { default as AddObjectSignal } from "./src/shared/object/types/addObjectSignal";
export { default as ObjectTransform } from "./src/shared/object/types/objectTransform";
export { ChatTaskKindEnumMap } from "./src/shared/object/types/chatTaskKind";
export { FaceExpressionEnumMap } from "./src/shared/object/types/faceExpression";
export { CANVAS_IMAGE_SUBFOLDER } from "./src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
export { UserTypeEnumMap } from "./src/shared/user/types/userType";
export { CHAT_ROOM_KINDS } from "./src/server/agent/types/chatRoomKind";
export { default as HubRoomUtil } from "./src/server/room/util/hubRoomUtil";
export { ROOM_MARK_WORDS } from "./src/shared/room/util/roomDescUtil";
export { HELPER_MODEL_PRICES } from "./src/server/system/serverConstants";`;
// The Main Hub, the hubs its doors lead to (a guest room, an apartment room and a maze), and a room a player made, as a
// door may lead to any.
const MAIN_HUB_ID = "sampleMainHubAAAAAAA";
const GUEST_HUB_ID = "sampleGuestHubAAAAAA";
const APARTMENT_HUB_ID = "sampleApartmentHubAA";
const MAZE_HUB_ID = "sampleMazeHubAAAAAAA";
const PLAYERS_ROOM_ID = "samplePlayersRoomAAA";

// The source a sampler asks for (as the lines of a module that exports it), with what they all need, as one module.
function load(name, ownExports)
{
    const esbuild = require("esbuild");
    const result = esbuild.buildSync({
        stdin: {contents: `${SHARED_EXPORTS}\n${ownExports}`, resolveDir: REPO_ROOT, loader: "ts"},
        bundle: true,
        write: false,
        platform: "node",
        format: "cjs",
        target: "node20",
        packages: "external",
        logLevel: "silent",
    });
    const entry = path.join(REPO_ROOT, `${name}.bundle.js`);
    const module_ = new Module(entry, null);
    module_.filename = entry;
    module_.paths = Module._nodeModulePaths(REPO_ROOT);
    module_._compile(result.outputFiles[0].text, entry);
    guardSpending(module_.exports.HELPER_MODEL_PRICES);
    return module_.exports;
}

// Has the server's own code find made-up users where it looks for connected ones, and keep what is remembered of them
// in the rows returned, by user id, in place of the database. visitors: by user id, each one's userName, email,
// loginCount and userType, and the homes they rent (see HomeRent), if any.
function standIn(m, visitors)
{
    const playerTypeIndex = m.ObjectTypeConfigMap.getIndexByType("Player");
    const players = Object.fromEntries(Object.entries(visitors).map(([userID, visitor]) => [userID,
        new m.AddObjectSignal("sample-room", userID, visitor.userName, playerTypeIndex, `player-${userID}`,
            new m.ObjectTransform({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}), {})]));
    const contexts = Object.fromEntries(Object.entries(visitors).map(([userID, visitor]) => [userID,
        {loginCount: visitor.loginCount, homeRents: visitor.homeRents ?? [], saidLines: [],
            user: {id: userID, ...visitor}}]));
    m.ServerUserManager.getSocketUserContext = userID => contexts[userID];
    m.ServerUserManager.getPlayerObject = userID => players[userID];
    m.ServerUserManager.hasReadPlayerMetadata = userID => players[userID] != undefined;
    const rows = {};
    m.DBChatMemoryUtil.load = async userID => ({...(rows[userID] ?? {})});
    m.DBChatMemoryUtil.save = async (userID, texts) => {
        rows[userID] = Object.fromEntries(Object.entries({...rows[userID], ...texts})
            .filter(([, text]) => text != undefined));
        return true;
    };
    return rows;
}

// The hubs, as the server registers them as it starts, each described as an admin would: the Main Hub, the guest room and
// the apartment room by the words that mark them alone, and the maze as mazeDesc says ("" for a room nobody has
// described).
function registerHubs(m, mazeDesc)
{
    const descs = {[MAIN_HUB_ID]: m.ROOM_MARK_WORDS.mainHub, [GUEST_HUB_ID]: m.ROOM_MARK_WORDS.guestRoom,
        [APARTMENT_HUB_ID]: m.ROOM_MARK_WORDS.apartmentRoom, [MAZE_HUB_ID]: mazeDesc};
    for (const [hubID, roomDesc] of Object.entries(descs))
    {
        m.HubRoomUtil.registerHub(hubID, "");
        m.HubRoomUtil.describeHub(hubID, roomDesc);
    }
}

// A made-up room around whoever answers, as whoever plays it would describe it (see ChatSceneUtil), in the order it
// would: within its reach, whoever it answers, a painting and a purple lamp, as the picture map and the light palette
// have them, a door to a room a player made, someone's pet, a helper, a person and a few places; and beyond it, someone
// on another floor. room: the kind of room it is (see ChatRoomKind); the Main Hub also has its doors to a maze and, on
// the second floor, to a guest room and an apartment room, and an apartment room has a home for rent, one someone else
// rents, and, with hasHome, one that whoever it answers rents. hubDoor: a door to the Main Hub within its reach
// ("near"), beyond it ("far"), or none ("none"). stays: for one that keeps to its post, all of it beyond its reach, and
// no place. climbs: false for one that keeps to its floor, with all on the other beyond its reach. mazeDesc: how the
// maze is described. onSecondFloor: where it stands, and all that is not told as on another floor, as anyone may in the
// Main Hub. raised: has that someone stand a little higher up on its own floor instead, as on stairs. props: pictures
// of the picture map, each on a prop within its reach (see propsOf). Each with a stand-in for where it is, for what an
// answer does about it to be worked out (see ChatSceneUtil.toTask).
function makeScene(m, {room = "mainHub", hubDoor = "near", stays = false, climbs = true, mazeDesc = "",
    onSecondFloor = false, hasHome = false, raised = false, props = []} = {})
{
    registerHubs(m, mazeDesc);
    const painting = pictureManifest.images.find(picture => !picture.disabled
        && picture.path.startsWith(`${m.CANVAS_IMAGE_SUBFOLDER}/`)
        && m.ChatThingUtil.describe({objectType: "Canvas", picture: picture.path})?.kind == "art");
    const purple = [...Array(64).keys()].find(color =>
        m.ChatThingUtil.describe({objectType: "Lamp", color})?.name == "the purple lamp");
    const mainHubDoor = {objectType: "Door", text: "Main Hub", leadsTo: MAIN_HUB_ID,
        distance: (hubDoor == "near") ? 8 : 26, floors: 0};
    const onFloor = subject => climbs || subject.floors == 0;
    const near = [
        {objectType: "Player", name: "", tie: "speaker", distance: 2, floors: 0},
        ...(painting == undefined ? [] : [{objectType: "Canvas", picture: painting.path, distance: 9, floors: 0}]),
        ...props.map((picture, i) => ({objectType: "Prop", picture, distance: 3 + i, floors: 0})),
        ...(purple == undefined ? [] : [{objectType: "Lamp", color: purple, distance: 14, floors: 0}]),
        ...(room == "apartmentRoom" ? [
            ...(hasHome ? [{objectType: "ZoneRent", tie: "theirHome", distance: 12, floors: 0}] : []),
            {objectType: "ZoneRent", distance: 9, floors: 0},
            {objectType: "ZoneRent", tie: "othersHome", ownerName: "Bob", distance: 5, floors: 0},
        ] : []),
        {objectType: "Door", text: "Library", leadsTo: PLAYERS_ROOM_ID, distance: 6, floors: 0},
        ...(room == "mainHub" ? [
            {objectType: "Door", text: "Maze", leadsTo: MAZE_HUB_ID, distance: 10, floors: onSecondFloor ? -1 : 0},
            {objectType: "Door", text: "Guest Room 1", leadsTo: GUEST_HUB_ID, distance: 13, floors: onSecondFloor ? 0 : 1},
            {objectType: "Door", text: "Apartment 1", leadsTo: APARTMENT_HUB_ID, distance: 15,
                floors: onSecondFloor ? 0 : 1},
        ] : []),
        ...(hubDoor == "near" ? [mainHubDoor] : []),
        {objectType: "Pet", name: "Husky", tie: "othersPet", ownerName: "Bob", distance: 5, floors: 0},
        {objectType: "Npc", name: "Mira", distance: 12, floors: 0},
        {objectType: "Player", name: "Bob", distance: 7, floors: 0},
    ];
    const places = [
        {objectType: "Place", place: "nook", distance: 11, floors: 0},
        {objectType: "Place", place: "open", distance: 4, floors: 0},
        {objectType: "Place", place: "floor", distance: 15, floors: onSecondFloor ? -1 : 1},
    ].filter(onFloor);
    const withinReach = near.filter(onFloor);
    const beyondReach = [...near.filter(subject => !onFloor(subject)), ...(hubDoor == "far" ? [mainHubDoor] : []),
        {objectType: "Player", name: "Ann", distance: 20,
            ...(raised ? {floors: 0, rise: 1} : {floors: onSecondFloor ? -1 : 1})}];
    const subjects = stays ? [...withinReach, ...beyondReach].map(subject => ({...subject, outOfReach: true}))
        : [...withinReach, ...places, ...beyondReach.map(subject => ({...subject, outOfReach: true}))];
    return subjects.map((subject, index) => ({subject, objectId: `sample-${index}`, at: {x: 0, y: 0, z: 0},
        moves: MOVERS.includes(subject.objectType)}));
}

// How an admin describes the room whoever answers is in, as a sampler's --desc gives it: by default, by the words that
// mark it as what --in names, if any do (see RoomDescUtil).
function roomDescOf(m, args, room)
{
    return args.find(arg => arg.startsWith("--desc="))?.slice("--desc=".length) ?? m.ROOM_MARK_WORDS[room] ?? "";
}

// How the maze the Main Hub has a door to is described, as a sampler's --mazeDesc gives it: not at all by default.
function mazeDescOf(args)
{
    return args.find(arg => arg.startsWith("--mazeDesc="))?.slice("--mazeDesc=".length) ?? "";
}

// The kind of room a sampler's --in names (see ChatRoomKind), the Main Hub by default.
function roomKindOf(m, args)
{
    const named = args.find(arg => arg.startsWith("--in="))?.slice("--in=".length);
    if (named != undefined && !m.CHAT_ROOM_KINDS.includes(named))
        throw new Error(`--in takes one of ${m.CHAT_ROOM_KINDS.join(", ")}`);
    return named ?? "mainHub";
}

// Where a sampler's --hubDoor puts the door to the Main Hub (see makeScene): near by default, but in the Main Hub itself.
function hubDoorOf(args, room)
{
    const named = args.find(arg => arg.startsWith("--hubDoor="))?.slice("--hubDoor=".length)
        ?? ((room == "mainHub") ? "none" : "near");
    if (!["near", "far", "none"].includes(named))
        throw new Error("--hubDoor takes near, far or none");
    return named;
}

// The pictures a sampler's --prop names (see makeScene), each by its path in the picture map ("2/241"): to hear what
// is said of a picture, a newly added one above all. An entry still disabled, which nobody is told of, is told here as
// it would be once enabled. Refuses one a helper or a pet is told nothing of.
function propsOf(m, args)
{
    const paths = args.filter(arg => arg.startsWith("--prop=")).map(arg => arg.slice("--prop=".length));
    const disabled = pictureManifest.images.filter(image => paths.includes(image.path) && image.disabled
        && !(image.keywords ?? "").split(",").some(word => m.UNSPOKEN_KEYWORDS.includes(word.trim())));
    const describe = m.ChatThingUtil.describe;
    m.ChatThingUtil.describe = subject =>
    {
        const image = disabled.find(image => image.path == subject.picture);
        return describe(subject) ?? (image && m.ChatThingUtil.namePicture(subject.objectType, image));
    };
    const unknown = paths.find(path => m.ChatThingUtil.describe({objectType: "Prop", picture: path}) == undefined);
    if (unknown != undefined)
        throw new Error(`--prop takes a picture a prop shows and is told by name, which "${unknown}" is not`);
    return paths;
}

// Begins anew a visitor's talk of late (see SaidLinesUtil): the lines a sampler's --said and --heard give, in their
// order, a minute apart, the last a minute before. A --said one they said to another pet, called Dot, or, given as
// "Bob|...", to another player, called Bob; a --heard one, given as "Bob|...", that player said to them, face to face.
function beginSaid(m, args, userID, room, now)
{
    const context = m.ServerUserManager.getSocketUserContext(userID);
    context.saidLines = [];
    const given = args.filter(arg => /^--(said|heard)=/.test(arg));
    for (const [i, arg] of given.entries())
    {
        const [, kind, playerName = "", text] = /^--(said|heard)=(?:([^|]+)\|)?(.*)$/s.exec(arg);
        const at = now - (given.length - i) * 60 * 1000;
        if (kind == "heard")
        {
            m.SaidLinesUtil.noteHeard(context, playerName, {text, at, roomID: room, heardBy: [], facedPlayerName: ""}, true);
            continue;
        }
        const line = m.SaidLinesUtil.note(context, text, room, playerName, at);
        if (playerName.length == 0)
            line.heardBy.push({key: "sample-other-pet", name: "Dot", isPet: true});
    }
}

// Keeps what a helper or a pet answered a visitor in their talk of late, as the server does (see
// HelperAgentUtil.noteAnswerWords).
function noteReply(m, userID, speaker, text, room, now)
{
    m.SaidLinesUtil.noteAnswer(m.ServerUserManager.getSocketUserContext(userID), speaker, text, room, now);
}

// What whoever hears a visitor's line (by the key of its memory, its name and whether it is a pet) is told of their talk
// of late, as the server notes that line and tells it, and what the line's mark ends in, said facing the player a
// sampler's --facing names, if any.
function hearLine(m, args, userID, listener, room, line, now)
{
    const context = m.ServerUserManager.getSocketUserContext(userID);
    const facedName = args.find(arg => arg.startsWith("--facing="))?.slice("--facing=".length) ?? "";
    const heard = m.SaidLinesUtil.note(context, line, room, facedName, now);
    heard.heardBy.push(listener);
    return {said: m.SaidLinesUtil.describe(context, listener.key, room, [heard], now),
        faced: m.SaidLinesUtil.describeFaced([heard])};
}

// Watches what is asked of the model and what it writes back, as sent and received: the last of each, for a sampler to
// print (see printRaw).
function watchModel()
{
    const realFetch = global.fetch;
    const last = {asked: undefined, written: undefined};
    global.fetch = async (url, init) => {
        last.asked = JSON.parse(init.body);
        const response = await realFetch(url, init);
        last.written = await response.clone().json().then(data =>
            (data.content ?? []).filter(block => block.type == "text").map(block => block.text).join("\n"), () => undefined);
        return response;
    };
    return last;
}

function printTold(about)
{
    console.log(about.split("\n").map(told => `  | ${told}`).join("\n"));
}

// Prints what the model wrote for the last reply, line breaks and all, before it was read into its parts.
function printRaw(written)
{
    console.log((written ?? "(nothing)").split("\n").map(line => `        ~ ${line}`).join("\n"));
}

// Prints the face a pet's reply has it show, what a reply has its speaker do and have remembered, as it wrote them, and
// returns the kind of thing it is then doing, if any (see ChatSceneUtil.toTask), or else what it was doing before.
function printParts(m, reply, entries, doing)
{
    const kindNames = Object.fromEntries(Object.entries(m.ChatTaskKindEnumMap).map(([name, kind]) => [kind, name]));
    const faceNames = Object.fromEntries(Object.entries(m.FaceExpressionEnumMap).map(([name, face]) => [face, name]));
    if (reply.face != undefined)
        console.log(`        FACE ${faceNames[reply.face]}`);
    if (reply.action != undefined)
    {
        const {kind, index, remark} = reply.action;
        const task = m.ChatSceneUtil.toTask(kind, index, remark, entries);
        doing = (task == undefined || task.kind == m.ChatTaskKindEnumMap.Stop) ? undefined : task.kind;
        console.log(`        DO ${kindNames[kind]}${index == undefined ? "" : ` ${index}`}`
            + `${remark.length > 0 ? ` | ${remark}` : ""}`
            + `${task == undefined ? "  (names nothing around it: not done)" : ""}`);
    }
    for (const edit of reply.edits)
    {
        console.log(`        NOTE ${edit.scope == "general" ? "G" : "Y"}${edit.line ?? "+"} `
            + `${edit.text.length > 0 ? edit.text : "(removed)"}`);
    }
    return doing;
}

// Prints what a user's row keeps of them, once the last of it is written (which puts a new row in the old one's place).
async function printRemembered(rows, userID)
{
    await new Promise(resolve => setTimeout(resolve, 50));
    console.log(`\n  Remembered:\n${Object.entries(rows[userID] ?? {}).map(([key, text]) =>
        `  [${key}]\n${text.split("\n").map(kept => `    ${kept}`).join("\n")}`).join("\n") || "  (nothing)"}`);
}

// The homes a sampler's visitor rents: as many as it is given --home, all in the apartment room.
function homeRentsOf(args)
{
    const rentEndTime = Date.now() + 20 * 24 * 60 * 60 * 1000;
    return args.filter(arg => arg == "--home").map((_, i) =>
        ({roomID: APARTMENT_HUB_ID, zoneName: `Home ${i + 3}`, rentEndTime}));
}

// Who asks (see ChatAsker), in a room of that kind.
function askerIn(m, userID, room)
{
    return m.ChatVisitorUtil.getAsker(userID, (room == "apartmentRoom") ? APARTMENT_HUB_ID : "");
}

module.exports = { load, standIn, makeScene, homeRentsOf, askerIn, roomKindOf, roomDescOf, mazeDescOf, hubDoorOf,
    propsOf, beginSaid, noteReply, hearLine, watchModel, printTold, printRaw, printParts, printRemembered };
