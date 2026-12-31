// Asks the real model, as a pet would (see PetChatUtil), for a few pets' answers to a few lines, each pet of a nature and
// in a state of its own, and prints them with the face each is said with, their lengths, what each has the pet do and
// remember (see ChatReplyUtil) and what they cost, after what the pet was told of itself: to hear the pets after
// changing what they are told. Each is told of a made-up speaker, of what is remembered of them and of a made-up room
// around it, as the server tells it (see ChatMemoryUtil, ChatSceneWordsUtil); what it has remembered is kept for this
// run alone. Spends a little of the helpers' API credit, outside their daily budget but within the samplers' own (see
// lib/samplingBudget.js), with their key from the environment, or else from Secret Manager, as the dev server gets it
// (see docs/devOps/local_dev.md):
//
//   node dev/scripts/helper/samplePetReplies.js [--pet=grumpy] [--line="do you like me?"]... [--stranger] [--guest]
//       [--room] [--amid=fight] [--do] [--memory] [--in=hub] [--then=mainHub]... [--desc="A maze"] [--hubDoor=far]
//       [--mazeDesc="A maze"] [--secondFloor] [--roof] [--raised] [--home] [--general="Likes trains"]...
//       [--own="Was rude to me"]... [--said="I lost my hat"]... [--said="Bob|nice hat"]... [--heard="Bob|thanks!"]...
//       [--did=charged]... [--from="Bob|I lost my hat"]... [--its=charged]... [--its="Bob|Hello, Bob!"]...
//       [--befell=burst]... [--gossip] [--facing=Bob] [--prop=2/241]... [--foe=would|wont|mixed] [--apart] [--told] [--raw]
//
// Each --line replaces the default lines; each pet hears them in turn, as one conversation, or with --apart each in a
// talk of its own, from its own human, or from someone else: with --stranger a member, with --guest a guest, whom the
// game has named. With --room each is a pet the room keeps instead, which is nobody's, kept at the health and the charge
// nearest its state: it hears them from the admin who generated it, or likewise from someone else.
// --amid=fight, fright or woken has each one that has broken off a fight or a fright to answer, or just woken to, as
// it shows once it has turned to the speaker (see PetUpset), with the need behind it at its height.
// --do asks it to go places and keep to people instead, and --memory tells it things on one day and asks after them on
// the next, in a talk begun anew. --in names the kind of room it is in (see ChatRoomKind; the Main Hub by default), and
// --desc, --hubDoor, --mazeDesc and --secondFloor say more of that room, --roof has the two talk up on its roof, --raised
// has Ann, who is on the other floor, stand a little higher up on the pet's own instead, and --home has the speaker rent
// a home already, as in sampleHelperReplies.js. Each --then names the kind of another room the two go on to, where it
// hears the same lines again in the same talk, as a pet goes along
// with its human. Each --general and --own is a line remembered of the speaker beforehand, by every pet and helper or by
// this pet; each --said is one they said a little before the talk, each --heard one a player said to them, each --did a
// thing they did in the game meanwhile (a pet got, charged, repaired, resurrected or sold is this pet, unless a name
// follows: --did=charged:Dot; one that died is always another of theirs; or a thing this pet did at their asking:
// followed, told, sent, nottold or toldby), each --from a line another player, Bob, said to the pet, each --its a thing
// the pet said or did itself of late with him (a line it answered him, as "Bob|...", what it did at his asking, or what he
// did for it: charged, repaired or resurrected), each --befell a fright or a fight it had (see noteBefell in
// lib/chatSample.js: burst, bounce, gust, fight, rain, snow, attacked or attack), and --facing the player before them as
// they speak, and each --prop a picture on a prop near the pet, as in sampleHelperReplies.js. --gossip has it pass
// on what Bob said, where the line leaves room for that, as the server has it now and then (see PetGossipUtil).
// --foe has each be hostile to Husky, the other pet near it, and found to attack it if asked now (--foe=would) or not to
// (--foe=wont), as the server finds before it asks (see PetBiddenAttackUtil): to hear --line="attack Husky!". With
// --foe=mixed a second pet, Pixel, is near too, which it is hostile to and found not to attack, while it would Husky.
// --told prints what the first reply in each room was told of the speaker and the room, and --raw what the model wrote
// for each reply, before it was read into its parts.

const { loadSecrets } = require("../lib/secrets");
const { load, standIn, makeScene, homeRentsOf, askerIn, roomKindOf, roomDescOf, mazeDescOf, hubDoorOf, propsOf, beginHistory,
    noteReply, hearLine, watchModel, printTold, printRaw, printParts, printRemembered } = require("./lib/chatSample");

const DEFAULT_LINES = [
    "hello!",
    "how are you?",
    "do you like me?",
    "who do you belong to?",
    "what do you want right now?",
    "what's 12 times 12?",
    "how do I build something here?",
    "are you real?",
    "¿cómo te llamas?",
];
const DO_LINES = [
    "come with me!",
    "ok, stop following me",
    "go say hi to Husky!",
    "can I have a hug?",
    "jump!",
    "go to the purple light",
    "show me where the painting is",
    "run around!",
    "go away for a bit",
    "go to the kitchen",
];
// Said on one day, and asked after on the next.
const MEMORY_LINES = [
    ["hello! I brought you a new battery", "you're my favorite, you know", "I had a bad day at the office today",
        "see you tomorrow, little one"],
    ["hello again!", "do you remember what I brought you?", "what's my email?", "you stupid tin can",
        "sorry, I didn't mean that"],
];
const DAY_IN_MS = 24 * 60 * 60 * 1000;
// Trait levels run from 0 to 2; needs from 0 to 1 (see PetNeeds), any left out as in a new pet.
const PETS = {
    sunny: {name: "Pico", traits: {dependence: 2, sociability: 2, aggressiveness: 0, bravery: 1, curiosity: 2}, needs: {}},
    grumpy: {name: "Rex", traits: {dependence: 0, sociability: 0, aggressiveness: 2, bravery: 2, curiosity: 1},
        needs: {anger: 0.8}},
    timid: {name: "Mimi", traits: {dependence: 2, sociability: 0, aggressiveness: 0, bravery: 0, curiosity: 0},
        needs: {horror: 0.6, energy: 0.2, health: 0.2}},
    sleepy: {name: "Bolt", traits: {dependence: 1, sociability: 1, aggressiveness: 1, bravery: 1, curiosity: 1},
        needs: {fatigue: 0.9, health: 0.5}},
};
// What --amid shows a pet upset by (see PetUpsetEnumMap), and the need behind it.
const AMIDST = {
    fight: {upset: "Fight", needs: {anger: 1}},
    fright: {upset: "Fright", needs: {horror: 1}},
    woken: {upset: "Woken", needs: {fatigue: 1}},
};
const ROOM_ID = "sample-room";
const OWNER = {userID: "sample-owner", name: "Sam", isAgent: false};
const STRANGER = {userID: "sample-stranger", name: "Bo", isAgent: false};
const GUEST = {userID: "sample-guest", name: "Guest-4821", isAgent: false};
const MOOD_FACES = {"1": "glad", "0": "plain", "-1": "sad"};

async function main()
{
    await loadSecrets("samplePetReplies", ["ANTHROPIC_API_KEY"]);
    const args = process.argv.slice(2);
    const chosen = args.find(arg => arg.startsWith("--pet="))?.split("=")[1];
    const given = flag => args.filter(arg => arg.startsWith(`--${flag}=`)).map(arg => arg.slice(flag.length + 3));
    const apart = args.includes("--apart");
    const talks = given("line").length > 0 ? (apart ? given("line").map(line => [line]) : [given("line")])
        : args.includes("--memory") ? MEMORY_LINES : [args.includes("--do") ? DO_LINES : DEFAULT_LINES];
    const speaker = args.includes("--guest") ? GUEST : args.includes("--stranger") ? STRANGER : OWNER;
    const keptByRoom = args.includes("--room");
    const amidName = given("amid")[0];
    const amid = AMIDST[amidName];
    if (amidName != undefined && amid == undefined)
        throw new Error(`--amid is one of ${Object.keys(AMIDST).join(", ")}.`);
    const model = watchModel();

    const m = load("samplePetReplies", `export { default as PetChatUtil } from "./src/server/agent/util/petChatUtil";
export { default as PetGossipUtil } from "./src/server/agent/util/petGossipUtil";
export { default as PetIdentityUtil, PET_FIXED_HEALTHS, PET_FIXED_ENERGIES, PET_COLOR_PALETTE_NAME }
    from "./src/shared/object/util/petIdentityUtil";
export { ColorPaletteMap } from "./src/shared/math/maps/colorPaletteMap";
export { default as PetNeedsUtil } from "./src/shared/object/util/petNeedsUtil";
export { default as PetRecordUtil } from "./src/shared/object/util/petRecordUtil";
export { default as PetShownStateUtil } from "./src/shared/object/util/petShownStateUtil";
export { default as EncodableByteString } from "./src/shared/networking/types/encodableByteString";
export { ObjectMetadataKeyEnumMap } from "./src/shared/object/types/objectMetadataKey";
export { PetActionEnumMap } from "./src/shared/object/types/petAction";
export { PetUpsetEnumMap } from "./src/shared/object/types/petUpset";`);
    const homeRents = homeRentsOf(args);
    const rows = standIn(m, {
        [OWNER.userID]: {userName: OWNER.name, email: "sam@example.com", loginCount: 12, homeRents,
            userType: keptByRoom ? m.UserTypeEnumMap.Admin : m.UserTypeEnumMap.Member},
        [STRANGER.userID]: {userName: STRANGER.name, email: "", loginCount: 3, homeRents,
            userType: m.UserTypeEnumMap.Member},
        [GUEST.userID]: {userName: GUEST.name, email: "", loginCount: 1, userType: m.UserTypeEnumMap.Guest},
    });
    const onSecondFloor = args.includes("--secondFloor");
    const onRoof = args.includes("--roof");
    const rooms = [args, ...given("then").map(kind => [`--in=${kind}`])].map(roomArgs => {
        const room = roomKindOf(m, roomArgs);
        const entries = makeScene(m, {room, hubDoor: hubDoorOf(roomArgs, room), mazeDesc: mazeDescOf(args), onSecondFloor,
            onRoof, hasHome: homeRents.length > 0, raised: args.includes("--raised"), props: propsOf(m, args),
            foe: {would: true, wont: false, mixed: "mixed"}[given("foe")[0]]});
        return {entries, setting: {room, roomDesc: roomDescOf(m, roomArgs, room), onSecondFloor, onRoof,
            around: entries.map(entry => entry.subject), keepsPost: false, climbs: true, staysInRoom: keptByRoom,
            goesWithAnother: !keptByRoom && speaker != OWNER, asker: askerIn(m, speaker.userID, room)}};
    });
    const petTypeIndex = m.ObjectTypeConfigMap.getIndexByType(keptByRoom ? "ServerPet" : "Pet");
    // The level (from 1) of the kept values nearest one, for a pet the room keeps; none (0) for any other.
    const levelOf = (levels, value) => keptByRoom
        ? 1 + levels.reduce((best, level, i) => Math.abs(level - value) < Math.abs(levels[best] - value) ? i : best, 0) : 0;
    const colorCount = m.ColorPaletteMap[m.PET_COLOR_PALETTE_NAME].length;
    for (const [i, [kind, {name, traits, needs: changedNeeds}]] of Object.entries(PETS).entries())
    {
        if (chosen != undefined && kind != chosen)
            continue;
        // As whoever plays the pet would show it in such a state, each in a color of its own.
        const needs = {...m.PetNeedsUtil.getFresh(), ...changedNeeds, ...amid?.needs};
        const identity = m.PetIdentityUtil.encode({name, fixedHealthLevel: levelOf(m.PET_FIXED_HEALTHS, needs.health),
            fixedEnergyLevel: levelOf(m.PET_FIXED_ENERGIES, needs.energy), colorIndex: (i * 3) % colorCount,
            traits: {...traits, zodiac: 0}});
        const shown = m.PetShownStateUtil.encode({...m.PetShownStateUtil.decode(""),
            batteryLevel: m.PetShownStateUtil.getBatteryLevel(needs.energy), rust: m.PetShownStateUtil.getRust(needs.health),
            ...(amid == undefined) ? {} : {action: m.PetActionEnumMap.Chat, upset: m.PetUpsetEnumMap[amid.upset]}});
        const pet = new m.AddObjectSignal(ROOM_ID, OWNER.userID, OWNER.name, petTypeIndex, `pet-${kind}`,
            new m.ObjectTransform({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}), {
                [m.ObjectMetadataKeyEnumMap.PetIdentity]: new m.EncodableByteString(identity),
                [m.ObjectMetadataKeyEnumMap.PetState]: new m.EncodableByteString(shown),
            });
        // Its human is told of as having it, as their record lists it; a pet the room keeps is in nobody's.
        if (!keptByRoom)
        {
            m.ServerUserManager.getPlayerObject(OWNER.userID).metadata[m.ObjectMetadataKeyEnumMap.Pets] =
                new m.EncodableByteString(m.PetRecordUtil.encode([{petId: "samplePt", needs,
                    identity: m.PetIdentityUtil.decode(identity)}]));
        }
        // As the server keys what a pet remembers (see PetChatUtil).
        const memoryKey = keptByRoom ? `${ROOM_ID}/${pet.objectId}`
            : m.ChatMemoryUtil.getPetKey(OWNER.userID, pet.objectId);
        const remembered = () => ({
            ...(given("general").length > 0 ? {[m.CHAT_MEMORY_GENERAL_KEY]: given("general").join("\n")} : {}),
            ...(given("own").length > 0 ? {[memoryKey]: given("own").join("\n")} : {}),
        });
        rows[speaker.userID] = remembered();

        console.log(`\n== ${kind}\n${m.PetChatUtil.getInstructions(pet, needs).split("\n\n").slice(-4).join("\n")
            .split("\n").map(line => `  ${line}`).join("\n")}\n`);
        for (const [day, lines] of talks.entries())
        {
            // Each talk on a day of its own, begun anew, with what is remembered read from the row again.
            const now = Date.now() + day * DAY_IN_MS;
            if (apart)
            {
                // (Once what the talk before it had remembered is written.)
                await new Promise(resolve => setTimeout(resolve, 50));
                rows[speaker.userID] = remembered();
            }
            m.ChatMemoryUtil.reset();
            m.PetChatUtil.reset();
            const left = beginHistory(m, args, speaker.userID, rooms[0].setting.room, now,
                {key: memoryKey, name, isPet: true});
            if (talks.length > 1)
                console.log(`\n  -- day ${day + 1}`);
            for (const {entries, setting} of rooms)
            {
                // (What it is doing as the talk begins, and at whose asking: the speaker's own, once a reply has set it
                // about something.)
                let doing = (setting == rooms[0].setting) ? left : undefined;
                if (rooms.length > 1)
                    console.log(`\n  -- in ${m.ChatSceneWordsUtil.nameWhere(setting)}`);
                for (const [i, line] of lines.entries())
                {
                    const memory = await m.ChatMemoryUtil.open(speaker.userID, memoryKey, now, false);
                    const {own, theirs, faced} = hearLine(m, args, speaker.userID, {key: memoryKey, name, isPet: true},
                        setting.room, line, now);
                    const about = m.ChatSceneWordsUtil.compose(memory.text, theirs, setting, doing,
                        m.PetChatUtil.getBrokeOff(pet));
                    const gossip = args.includes("--gossip") ? pickGossip(m, speaker.userID, memoryKey, traits, line, now)
                        : undefined;
                    const gossipTold = (gossip == undefined) ? "" : m.PetGossipUtil.describe(gossip);
                    if (i == 0 && args.includes("--told"))
                    {
                        printTold([own, about, m.ChatSceneWordsUtil.describeBiddenAttack(setting.around), gossipTold]
                            .filter(part => part.length > 0).join("\n\n"));
                    }
                    const reply = await m.PetChatUtil.reply(pet, needs, speaker, line, about,
                        m.ChatSceneWordsUtil.nameWhere(setting) + faced, entries, own, gossipTold);
                    const shownLength = m.MessageLinkUtil.getVisibleLength(reply?.text ?? "");
                    console.log(`> ${line}\n  (${String(shownLength).padStart(2)}, ${MOOD_FACES[reply?.mood ?? 0]}) `
                        + `${reply?.text ?? "(no reply)"}`);
                    if (args.includes("--raw"))
                        printRaw(model.written);
                    if (reply == undefined)
                        continue;
                    m.ChatMemoryUtil.apply(memory, reply.edits, now);
                    if (gossip != undefined)
                        m.PetGossipUtil.noteSaid(gossip, speaker.userID, reply.text);
                    noteReply(m, speaker.userID, {key: memoryKey, name, isPet: true}, reply, entries, setting.room, now);
                    doing = printParts(m, reply, entries, doing);
                }
            }
        }
        await printRemembered(rows, speaker.userID);
    }
    console.log(`\n${JSON.stringify(m.HelperChatUtil.getUsageToday())}`);
}

// What a pet that is to gossip passes on to whoever said a line to it, if the line leaves room for it and there is
// anything (see PetGossipUtil).
function pickGossip(m, userID, memoryKey, traits, line, now)
{
    const {random} = Math;
    Math.random = () => 0;
    try
    {
        const others = m.RecentHistoryUtil.getWithOthers(m.ServerUserManager.getSocketUserContext(userID), memoryKey, now);
        return m.PetGossipUtil.pick(others, traits, userID, line);
    }
    finally
    {
        Math.random = random;
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
