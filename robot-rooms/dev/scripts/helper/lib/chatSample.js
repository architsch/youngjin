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
export { default as RecentHistoryUtil } from "./src/server/agent/util/recentHistoryUtil";
export { default as OwnHistoryUtil } from "./src/server/agent/util/ownHistoryUtil";
export { default as RecentHistoryCookieUtil } from "./src/server/agent/util/recentHistoryCookieUtil";
export { default as ActivityLogUtil } from "./src/server/agent/util/activityLogUtil";
export { default as DBChatMemoryUtil } from "./src/server/db/util/dbChatMemoryUtil";
export { default as ServerUserManager } from "./src/server/user/serverUserManager";
export { default as ChatSceneUtil, CHAT_SCENE_MAX_FLOORS } from "./src/shared/object/util/chatSceneUtil";
export { default as ObjectTypeConfigMap } from "./src/shared/object/maps/objectTypeConfigMap";
export { default as MessageLinkUtil } from "./src/shared/object/util/messageLinkUtil";
export { default as AddObjectSignal } from "./src/shared/object/types/addObjectSignal";
export { default as ObjectTransform } from "./src/shared/object/types/objectTransform";
export { ChatTaskKindEnumMap } from "./src/shared/object/types/chatTaskKind";
export { PetFrightCauseEnumMap } from "./src/shared/object/types/petFrightCause";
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
// The other player whoever answers has said and done things with (see noteIts), who is in its room (see makeScene), and
// the words that one sent to tell someone something says there, with their word back (see noteTask).
const OTHER_PLAYER = {userID: "sample-bob", name: "Bob"};
const TOLD_WORDS = {said: "Hello! I'm to tell you that the race starts at noon.", answer: "At noon? Thanks, I'll be there!"};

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
        {loginCount: visitor.loginCount, homeRents: visitor.homeRents ?? [], recentHistory: [],
            user: {id: userID, ...visitor}}]));
    m.ServerUserManager.getSocketUserContext = userID => contexts[userID];
    // No page keeps what a made-up user said and did.
    m.RecentHistoryCookieUtil.keep = () => {};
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
// Main Hub. onRoof: has it stand up on the room's roof, with whoever it answers and someone's pet, and all else on the
// floors below. raised: has that someone stand a little higher up on its own floor instead, as on stairs. props: pictures
// of the picture map, each on a prop within its reach (see propsOf). foe: for a pet, whether it attacks the other pet
// there if asked now (true or false), which it is hostile to then (see PetBiddenAttackUtil), or "mixed": it would, and
// a second pet is there, Pixel, which it is hostile to and would not; none by default. Each with
// a stand-in for where it is, for what an answer does about it to be worked out (see ChatSceneUtil.toTask).
function makeScene(m, {room = "mainHub", hubDoor = "near", stays = false, climbs = true, mazeDesc = "",
    onSecondFloor = false, onRoof = false, hasHome = false, raised = false, props = [], foe = undefined} = {})
{
    registerHubs(m, mazeDesc);
    const painting = pictureManifest.images.find(picture => !picture.disabled
        && picture.path.startsWith(`${m.CANVAS_IMAGE_SUBFOLDER}/`)
        && m.ChatThingUtil.describe({objectType: "Canvas", picture: picture.path})?.kind == "art");
    const purple = [...Array(64).keys()].find(color =>
        m.ChatThingUtil.describe({objectType: "Lamp", color})?.name == "the purple lamp");
    const mainHubDoor = {objectType: "Door", text: "Main Hub", leadsTo: MAIN_HUB_ID,
        distance: (hubDoor == "near") ? 8 : 26, floors: 0};
    const onFloor = subject => (climbs && !onRoof) || subject.floors == 0;
    const fromRoof = subject => (onRoof && subject.tie != "speaker" && subject.name != "Husky")
        ? {...subject, floors: subject.floors - m.CHAT_SCENE_MAX_FLOORS} : subject;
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
        {objectType: "Pet", name: "Husky", tie: "othersPet", ownerName: "Bob", distance: 5, floors: 0,
            ...(foe == undefined ? {} : {wouldAttack: foe != false})},
        ...(foe == "mixed" ? [{objectType: "Pet", name: "Pixel", tie: "roomsPet", distance: 8, floors: 0,
            wouldAttack: false}] : []),
        {objectType: "Npc", name: "Mira", distance: 12, floors: 0},
        {objectType: "Player", name: "Bob", distance: 7, floors: 0},
    ].map(fromRoof);
    const places = [
        ...(onRoof ? [] : [{objectType: "Place", place: "nook", distance: 11, floors: 0}]),
        {objectType: "Place", place: "open", distance: 4, floors: 0},
        {objectType: "Place", place: "floor", distance: 15, floors: onSecondFloor ? -1 : 1},
    ].filter(onFloor);
    const withinReach = near.filter(onFloor);
    const beyondReach = [...near.filter(subject => !onFloor(subject)), ...(hubDoor == "far" ? [mainHubDoor] : []),
        {objectType: "Player", name: "Ann", distance: 20,
            ...(raised ? {floors: 0, rise: 1} : {floors: onSecondFloor || onRoof ? -1 : 1})}];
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

// Begins anew what a visitor said and did of late (see RecentHistoryUtil), and what whoever answers them said and did
// itself (see OwnHistoryUtil): the lines a sampler's --said and --heard give, the doings its --did gives (see noteDid)
// and, of the answerer's own, the lines its --from gives, what its --its gives (see noteIts) and what its --befell gives
// (see noteBefell), in their order, a minute apart, the last a minute before. A --said one they said to another pet,
// called Dot, or, given as "Bob|...", to another player, called Bob; a --heard one, given as "Bob|...", that player said
// to them, face to face; and a --from one, given so too, that player said to whoever answers. answerer: whoever answers
// (the key of its memory, its name and whether it is a pet). Returns what the last of them leaves it doing still, if
// anything, as it is told (see ChatDoing): at the visitor's asking, or at Bob's.
function beginHistory(m, args, userID, room, now, answerer)
{
    const context = m.ServerUserManager.getSocketUserContext(userID);
    context.recentHistory = [];
    m.OwnHistoryUtil.reset();
    const given = args.filter(arg => /^--(said|heard|did|from|its|befell)=/.test(arg));
    const toDoing = (kind, otherAsker) => (kind == undefined) ? undefined
        : {kind, hasTarget: kind == m.ChatTaskKindEnumMap.Tell, ...(otherAsker == undefined) ? {} : {otherAsker}};
    let left = undefined;
    for (const [i, arg] of given.entries())
    {
        const [, kind, playerName = "", text] = /^--(said|heard|did|from|its|befell)=(?:([^|]+)\|)?(.*)$/s.exec(arg);
        const at = now - (given.length - i) * 60 * 1000;
        left = undefined;
        if (kind == "did")
            left = toDoing(noteDid(m, context, text, room, at, answerer));
        else if (kind == "its")
            left = toDoing(noteIts(m, context, playerName, text, room, at, answerer), OTHER_PLAYER.name);
        else if (kind == "from")
            noteFrom(m, playerName, text, room, at, answerer);
        else if (kind == "befell")
            noteBefell(m, text, at, answerer);
        else if (kind == "heard")
            m.RecentHistoryUtil.noteHeard(context, playerName, {text, at, roomID: room, heardBy: [], facedPlayerName: ""}, true);
        else
        {
            const line = m.RecentHistoryUtil.noteLine(context, text, room, playerName, at);
            if (playerName.length == 0)
                line.heardBy.push({key: "sample-other-pet", name: "Dot", isPet: true});
        }
    }
    return left;
}

// One thing a sampler's --did has the visitor have done, noted as the server notes it (see ActivityLogUtil): "built" (a
// made-up run of edits of the room that took four minutes, or with "built:elsewhere" of another room), "look" (a new
// look of their own and a shape unlocked for it, which the run of edits before it takes, if one is), "got", "charged",
// "repaired", "resurrected" or "sold" (the pet that answers, or their own pet of the name after a ":"; Dot, where a
// helper answers), "died" (their own pet of the name after a ":", or Dot), "rented", "extended" or "ended" (a home's
// rent), "hit" (by a cannon ball, or by as many as follow a ":"), "entered" or "left" (the room), or what whoever
// answers did at their asking (see noteTask, whose task still under way this returns).
function noteDid(m, context, did, room, at, answerer)
{
    const [what, detail = ""] = did.split(":");
    const pet = answerer?.isPet ? {key: answerer.key, name: answerer.name} : undefined;
    const task = noteTask(m, context, context, what, detail, answerer, room, at);
    if (task != undefined)
        return task.doing;
    const typeIndexOf = objectType => m.ObjectTypeConfigMap.getIndexByType(objectType);
    // A run of edits is told by how long it took: at least so many minutes, as one made in edit mode takes.
    const spend = minutes => {
        const run = m.RecentHistoryUtil.getLatest(context, at);
        run.spentMs = Math.max(run.spentMs, minutes * 60 * 1000);
    };
    if (what == "built")
    {
        const roomID = (detail == "elsewhere") ? "sample-other-room" : room;
        for (let quadIndex = 0; quadIndex < 15; ++quadIndex)
            m.ActivityLogUtil.noteBlockEdit(context, roomID, (quadIndex < 12) ? "added" : "removed", quadIndex, at);
        for (const [i, objectType] of ["Lamp", "Lamp", "Canvas"].entries())
        {
            m.ActivityLogUtil.noteObjectEdit(context, roomID, "added",
                {objectTypeIndex: typeIndexOf(objectType), objectId: `sample-added-${i}`}, at);
        }
        m.ActivityLogUtil.noteObjectEdit(context, roomID, "moved",
            {objectTypeIndex: typeIndexOf("Fan"), objectId: "sample-moved"}, at);
        spend(4);
    }
    else if (what == "look")
    {
        m.ActivityLogUtil.noteLookChange(context, room, at);
        m.ActivityLogUtil.noteShapeUnlock(context, room, at);
        spend(1);
    }
    else if (["got", "charged", "repaired", "resurrected", "sold", "died"].includes(what))
    {
        const isAnswerer = what != "died" && detail.length == 0 && pet != undefined;
        m.ActivityLogUtil.notePet(context, what, isAnswerer ? {...pet, own: true}
            : {key: "sample-other-pet", name: detail || "Dot", own: true}, at);
    }
    else if (["rented", "extended", "ended"].includes(what))
        m.ActivityLogUtil.noteHome(context, what, at);
    else if (what == "hit")
    {
        for (let i = 0; i < Math.max(1, Number(detail) || 1); ++i)
            m.ActivityLogUtil.noteHit(context, at);
    }
    else if (what == "entered")
        m.ActivityLogUtil.noteEntered(context, room, at);
    else if (what == "left")
        m.ActivityLogUtil.noteLeft(context, room, at);
    else
        throw new Error(`--did takes built, look, got, charged, repaired, resurrected, sold, died, rented, extended, ended, `
            + `hit, entered, left, told, sent, nottold, toldby or followed, not "${did}"`);
}

// One thing done at someone's asking, noted as the server notes it (see ActivityLogUtil.noteTask), if what names such a
// thing: "followed" (whoever answers began to go along with the asker), "told" (it went and told someone, who had a
// word back: Husky, the other pet in its room, or whoever is named after a ":": Mira, the helper there, a player, or
// with "me" the visitor), "sent" (it has set off to and has not told them yet), "nottold" (it never got to), or
// "toldby" (another pet, Dot or the one named, was sent to tell whoever answers, which had a word back). With it, as it
// came about: the asker's line to whoever did it, and its answer to them. Returns, for such a thing, the kind of task
// whoever answers is still at with it (doing), if any.
// asker: the context of whoever asked. visitor: the context of whoever is answered.
function noteTask(m, visitor, asker, what, detail, answerer, room, at)
{
    const K = m.ChatTaskKindEnumMap;
    if (!["followed", "told", "sent", "nottold", "toldby"].includes(what))
        return undefined;
    const name = detail || ((what == "toldby") ? "Dot" : "Husky");
    const other = (name == "me") ? {key: visitor.user.id, name: visitor.user.userName, kind: "player"}
        : {key: `sample-told-${name}`, name, kind: (name == "Mira") ? "guide" : ["Bob", "Ann"].includes(name) ? "player" : "pet"};
    const doer = (what == "toldby") ? {key: other.key, name, isPet: true} : answerer;
    const to = (what == "toldby") ? {key: answerer.key, name: answerer.name, kind: answerer.isPet ? "pet" : "guide"} : other;
    const asked = {userID: asker.user.id, name: asker.user.userName};
    const [request, reply] = (what == "followed") ? ["come with me!", "Coming!"]
        : [`go and tell ${to.name} that the race starts at noon`, `Sure, I'll go and tell ${to.name}!`];
    m.RecentHistoryUtil.noteLine(asker, request, room, "", at).heardBy.push(doer);
    m.OwnHistoryUtil.file(m.RecentHistoryUtil.noteAnswer(asker, doer, reply, room, at), asked);
    if (what == "followed")
    {
        m.ActivityLogUtil.noteTask(asked, answerer, K.Follow, undefined, at);
        return {doing: K.Follow};
    }
    const log = m.ActivityLogUtil.noteTask(asked, doer, K.Tell, to, at);
    if (what == "nottold")
        m.ActivityLogUtil.noteNeverTold(log);
    else if (what != "sent")
    {
        m.ActivityLogUtil.noteTold(log, TOLD_WORDS.said);
        if (log.to.kind != "player")
            m.ActivityLogUtil.noteAnswer(log, TOLD_WORDS.answer);
    }
    return {doing: (what == "sent") ? K.Tell : undefined};
}

// One thing a sampler's --its has whoever answers have said or done itself of late, with another player, Bob, who is in
// its room (see OwnHistoryUtil): given as "Bob|...", a line it answered that player with; else what it did at that
// player's asking (see noteTask), or, where a pet answers, what that player did for it ("charged", "repaired" or
// "resurrected"). visitor: the context of whoever is answered. Returns the kind of task it is still at with it, if any.
function noteIts(m, visitor, playerName, did, room, at, answerer)
{
    const context = {recentHistory: [], user: {id: OTHER_PLAYER.userID, userName: playerName || OTHER_PLAYER.name}};
    const other = {userID: context.user.id, name: context.user.userName};
    const [what, detail = ""] = did.split(":");
    if (playerName.length > 0)
        m.OwnHistoryUtil.file(m.RecentHistoryUtil.noteAnswer(context, answerer, did, room, at), other);
    else if (answerer.isPet && ["charged", "repaired", "resurrected"].includes(what))
        m.ActivityLogUtil.notePet(context, what, {key: answerer.key, name: answerer.name, own: false}, at);
    else
    {
        const task = noteTask(m, visitor, context, what, detail, answerer, room, at);
        if (task == undefined)
        {
            throw new Error(`--its takes "Bob|a line", told, sent, nottold, toldby, followed, or for a pet charged, repaired `
                + `or resurrected, not "${did}"`);
        }
        return task.doing;
    }
    return undefined;
}

// A line another player, Bob or the one named, said to whoever answers.
function noteFrom(m, playerName, text, room, at, answerer)
{
    const context = {recentHistory: [], user: {id: OTHER_PLAYER.userID, userName: playerName || OTHER_PLAYER.name}};
    const line = m.RecentHistoryUtil.noteLine(context, text, room, "", at);
    line.heardBy.push(answerer);
    m.OwnHistoryUtil.file(line, {userID: context.user.id, name: context.user.userName});
}

// One fright or fight a sampler's --befell has the pet that answers have had of late, noted as the server notes it (see
// PetIncidentUtil): "burst" or "bounce" (a cannon ball), "gust", "rain", "snow" or "fight" (Husky set on Dot near it), which
// had it panic, or with ":ran" run away, or with ":stayed" stay to talk; "attacked" (Husky, Bob's pet, set on it, and it
// fought back, or with ":ran" ran away); or "attack" (it set on Husky unasked).
function noteBefell(m, what, at, answerer)
{
    const [kind, did = ""] = what.split(":");
    const C = m.PetFrightCauseEnumMap;
    const cause = {burst: C.Burst, bounce: C.Bounce, gust: C.Gust, fight: C.Fight, rain: C.Rain, snow: C.Snow}[kind];
    const husky = {key: "sample-told-Husky", name: "Husky", owner: OTHER_PLAYER};
    const log = (cause != undefined) ? {kind: "fright", cause, did: did || "panicked",
            ...(cause == C.Fight) ? {fight: {by: husky, on: {key: "sample-told-Dot", name: "Dot"}}} : {}}
        : (kind == "attacked") ? {kind, by: husky, did: did || "foughtBack"} : (kind == "attack") ? {kind, on: husky} : undefined;
    if (log == undefined || !answerer.isPet)
        throw new Error(`--befell takes, for a pet, burst, bounce, gust, fight, rain, snow, attacked or attack, not "${what}"`);
    m.OwnHistoryUtil.fileIncident(answerer.key, {at, ...log});
}

// Keeps what a helper or a pet answered a visitor in their talk of late and among its own words, as the server does
// (see HelperAgentUtil.noteAnswerWords), and with it what the reply set it about at their asking, as the server notes
// that once it is at it (see ActivityLogUtil.noteTask): nothing comes of it here, so one sent to tell someone something
// stays on its way. reply: its words (text), and what it does (action), if anything. entries: what is around it.
function noteReply(m, userID, speaker, reply, entries, room, now)
{
    const context = m.ServerUserManager.getSocketUserContext(userID);
    const asker = {userID, name: context.user.userName};
    m.OwnHistoryUtil.file(m.RecentHistoryUtil.noteAnswer(context, speaker, reply.text, room, now), asker);
    const {kind, index, remark, told} = reply.action ?? {};
    const task = (reply.action == undefined) ? undefined : m.ChatSceneUtil.toTask(kind, index, remark, entries, told);
    if (task == undefined)
        return;
    const subject = entries.find(entry => entry.objectId == task.targetId)?.subject;
    const toKind = {Pet: "pet", Npc: "guide", Player: "player"}[subject?.objectType];
    const to = (subject == undefined) ? (task.told == undefined ? undefined : {key: "", name: task.told.name, kind: ""})
        : (subject.tie == "speaker") ? {key: userID, name: asker.name, kind: "player"}
        : (toKind == undefined) ? undefined : {key: `sample-told-${subject.name}`, name: subject.name, kind: toKind};
    m.ActivityLogUtil.noteTask(asker, speaker, task.kind, to, now);
}

// What whoever hears a visitor's line (by the key of its memory, its name and whether it is a pet) is told of its own
// last few minutes (own) and of theirs (theirs), as the server notes that line and tells it, and what the line's mark
// ends in, said facing the player a sampler's --facing names, if any.
function hearLine(m, args, userID, listener, room, line, now)
{
    const context = m.ServerUserManager.getSocketUserContext(userID);
    const facedName = args.find(arg => arg.startsWith("--facing="))?.slice("--facing=".length) ?? "";
    const heard = m.RecentHistoryUtil.noteLine(context, line, room, facedName, now);
    heard.heardBy.push(listener);
    return {...m.RecentHistoryUtil.describe(context, listener.key, room, [heard], now),
        faced: m.RecentHistoryUtil.describeFaced([heard])};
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
// returns what it is then doing at the visitor's asking, if anything (see ChatSceneUtil.toTask, ChatDoing), or else what
// it was doing before.
function printParts(m, reply, entries, doing)
{
    const kindNames = Object.fromEntries(Object.entries(m.ChatTaskKindEnumMap).map(([name, kind]) => [kind, name]));
    const faceNames = Object.fromEntries(Object.entries(m.FaceExpressionEnumMap).map(([name, face]) => [face, name]));
    if (reply.face != undefined)
        console.log(`        FACE ${faceNames[reply.face]}`);
    if (reply.action != undefined)
    {
        const {kind, index, remark, told} = reply.action;
        const task = m.ChatSceneUtil.toTask(kind, index, remark, entries, told);
        doing = (task == undefined || task.kind == m.ChatTaskKindEnumMap.Stop) ? undefined
            : {kind: task.kind, hasTarget: task.targetId.length > 0};
        const whom = (index != undefined) ? ` ${index}` : (told != undefined && told.name.length > 0) ? ` ${told.name}` : "";
        // (One it is to tell something, as its task has them: by the name it will say, and whether they are in its room.)
        const tells = (task?.told == undefined) ? ""
            : `  (tells ${task.told.name}${task.targetId.length > 0 ? "" : ", whom nobody around it is"})`;
        console.log(`        DO ${kindNames[kind]}${whom}`
            + `${remark.length > 0 ? ` | ${remark}` : ""}`
            + `${told != undefined && told.answer.length > 0 ? ` | ${told.answer}` : ""}`
            + `${task == undefined ? "  (names nothing around it: not done)" : tells}`);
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
    propsOf, beginHistory, noteReply, hearLine, watchModel, printTold, printRaw, printParts, printRemembered };
