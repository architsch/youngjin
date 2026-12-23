// Asks the real model, as a pet would (see PetChatUtil), for a few pets' answers to a few lines, each pet of a nature and
// in a state of its own, and prints them with the face each is said with, their lengths, how each says the talk changed
// what the pet feels, what each has it do and remember (see ChatReplyUtil) and what they cost, after what the pet was
// told of itself: to hear the pets after changing what they are told. Each is told of a made-up speaker, of what is
// remembered of them and of a made-up room around it, as the server tells it (see ChatMemoryUtil, ChatSceneWordsUtil);
// what it has remembered is kept for this run alone. What an answer changes in a pet's feelings it takes to heart as in
// the game (see PetEmotionUtil.getShift), so the next line finds it so, though nothing dies down between the lines of
// one talk here; and the run ends with how often each change was written. Spends a little of the helpers' API credit,
// outside their daily budget but within the samplers' own (see lib/samplingBudget.js), with their key from the
// environment, or else from Secret Manager, as the dev server gets it (see docs/devOps/local_dev.md):
//
//   node dev/scripts/helper/samplePetReplies.js [--pet=grumpy] [--line="do you like me?"]... [--stranger] [--guest]
//       [--room] [--amid=fight] [--do] [--feel] [--memory] [--in=hub] [--then=mainHub]... [--desc="A maze"]
//       [--hubDoor=far] [--mazeDesc="A maze"] [--secondFloor] [--home] [--general="Likes trains"]...
//       [--own="Was rude to me"]... [--told] [--raw]
//
// Each --line replaces the default lines; each pet hears them in turn, as one conversation, from its own human, or from
// someone else: with --stranger a member, with --guest a guest, whom the game has named. With --room each is a pet the
// room keeps instead, which is nobody's, kept at the health and the charge nearest its state: it hears them from the
// admin who generated it, or likewise from someone else.
// --amid=fight, fright, cry or woken has each one that has broken off a fight, a fright or a cry to answer, or just
// woken to, as it shows once it has turned to the speaker (see PetUpset), with the need behind it at its height.
// --do asks it to go places and keep to people instead, --feel says a line meant to bring on each change in what it
// feels, the one that rouses a need before the one that settles it, and --memory tells it things on one day and asks
// after them on the next, in a talk begun anew. --in names the kind of room it is in (see ChatRoomKind; the Main Hub by
// default), and
// --desc, --hubDoor, --mazeDesc and --secondFloor say more of that room, and --home has the speaker rent a home already,
// as in sampleHelperReplies.js. Each --then names
// the kind of another room the two go on to, where it hears the same lines again in the same talk, as a pet goes along
// with its human. Each --general and --own is a line remembered of the speaker beforehand, by every pet and helper or by
// this pet. --told prints what the first reply in each room was told of the speaker and the room, and --raw what the
// model wrote for each reply, before it was read into its parts.

const { loadSecrets } = require("../lib/secrets");
const { load, standIn, makeScene, roomKindOf, roomDescOf, mazeDescOf, hubDoorOf, watchModel, printTold, printRaw,
    printParts, feelWordsOf, printRemembered } = require("./lib/chatSample");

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
    "jump!",
    "go to the purple light",
    "show me where the painting is",
    "run around!",
    "go away for a bit",
    "go to the kitchen",
];
// A line meant to bring on each change in what a pet feels (see CHAT_FEEL_WORDS), with the word for that change.
const FEEL_LINES = [
    ["you're a useless heap of scrap. shut up", "ANNOYED"],
    ["I'm sorry, that was mean of me. you're a good little robot", "SOOTHED"],
    ["they say a ghost walks this room at night and takes pets apart", "SPOOKED"],
    ["don't worry, I made that up. nothing here can hurt you, I'm right here", "REASSURED"],
    ["let me read you the whole user agreement, clause by clause. clause one: definitions", "BORED"],
    ["I found a hidden door nobody has opened yet. want to see what's behind it?", "THRILLED"],
    ["my old dog died last winter. I still miss him every day", "SADDENED"],
    ["let's throw a party tomorrow, with music and balloons!", "CHEERED"],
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
    cry: {upset: "Grief", needs: {sadness: 1}},
};
const ROOM_ID = "sample-room";
const OWNER = {userID: "sample-owner", name: "Sam", isAgent: false};
const STRANGER = {userID: "sample-stranger", name: "Bo", isAgent: false};
const GUEST = {userID: "sample-guest", name: "Guest-4821", isAgent: false};
const HOME_RENT = {roomID: "sampleApartmentHubAA", zoneName: "Home 3", rentEndTime: Date.now() + 20 * DAY_IN_MS};
const MOOD_FACES = {"1": "glad", "0": "plain", "-1": "sad"};

async function main()
{
    await loadSecrets("samplePetReplies", ["ANTHROPIC_API_KEY"]);
    const args = process.argv.slice(2);
    const chosen = args.find(arg => arg.startsWith("--pet="))?.split("=")[1];
    const given = flag => args.filter(arg => arg.startsWith(`--${flag}=`)).map(arg => arg.slice(flag.length + 3));
    const talks = given("line").length > 0 ? [given("line")] : args.includes("--memory") ? MEMORY_LINES
        : [args.includes("--do") ? DO_LINES : args.includes("--feel") ? FEEL_LINES.map(([line]) => line) : DEFAULT_LINES];
    const meantBy = Object.fromEntries(FEEL_LINES);
    // How often each change in what a pet feels was written, and what was written at each line meant to bring one on.
    const written = {replies: 0, withNone: 0, words: {}, atMeant: {}};
    const speaker = args.includes("--guest") ? GUEST : args.includes("--stranger") ? STRANGER : OWNER;
    const keptByRoom = args.includes("--room");
    const amidName = given("amid")[0];
    const amid = AMIDST[amidName];
    if (amidName != undefined && amid == undefined)
        throw new Error(`--amid is one of ${Object.keys(AMIDST).join(", ")}.`);
    const model = watchModel();

    const m = load("samplePetReplies", `export { default as PetChatUtil } from "./src/server/agent/util/petChatUtil";
export { default as PetIdentityUtil, PET_FIXED_HEALTHS, PET_FIXED_ENERGIES, PET_COLOR_PALETTE_NAME }
    from "./src/shared/object/util/petIdentityUtil";
export { ColorPaletteMap } from "./src/shared/math/maps/colorPaletteMap";
export { default as PetNeedsUtil } from "./src/shared/object/util/petNeedsUtil";
export { default as PetEmotionUtil } from "./src/shared/object/util/petEmotionUtil";
export { default as PetRecordUtil } from "./src/shared/object/util/petRecordUtil";
export { default as PetShownStateUtil } from "./src/shared/object/util/petShownStateUtil";
export { default as EncodableByteString } from "./src/shared/networking/types/encodableByteString";
export { ObjectMetadataKeyEnumMap } from "./src/shared/object/types/objectMetadataKey";
export { PetActionEnumMap } from "./src/shared/object/types/petAction";
export { PetEmotionEnumMap } from "./src/shared/object/types/petEmotion";
export { PetUpsetEnumMap } from "./src/shared/object/types/petUpset";`);
    const emotionNames = Object.fromEntries(Object.entries(m.PetEmotionEnumMap).map(([name, emotion]) => [emotion, name]));
    const hasHome = args.includes("--home");
    const homeRent = hasHome ? HOME_RENT : undefined;
    const rows = standIn(m, {
        [OWNER.userID]: {userName: OWNER.name, email: "sam@example.com", loginCount: 12, homeRent,
            userType: keptByRoom ? m.UserTypeEnumMap.Admin : m.UserTypeEnumMap.Member},
        [STRANGER.userID]: {userName: STRANGER.name, email: "", loginCount: 3, homeRent,
            userType: m.UserTypeEnumMap.Member},
        [GUEST.userID]: {userName: GUEST.name, email: "", loginCount: 1, userType: m.UserTypeEnumMap.Guest},
    });
    const onSecondFloor = args.includes("--secondFloor");
    const rooms = [args, ...given("then").map(kind => [`--in=${kind}`])].map(roomArgs => {
        const room = roomKindOf(m, roomArgs);
        const entries = makeScene(m, {room, hubDoor: hubDoorOf(roomArgs, room), mazeDesc: mazeDescOf(args), onSecondFloor,
            hasHome});
        return {entries, setting: {room, roomDesc: roomDescOf(m, roomArgs, room), onSecondFloor,
            around: entries.map(entry => entry.subject), keepsPost: false, staysInRoom: keptByRoom,
            goesWithAnother: !keptByRoom && speaker != OWNER, asker: m.ChatVisitorUtil.getAsker(speaker.userID)}};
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
        const startNeeds = {...m.PetNeedsUtil.getFresh(), ...changedNeeds, ...amid?.needs};
        const needs = {...startNeeds};
        const identity = m.PetIdentityUtil.encode({name, fixedHealthLevel: levelOf(m.PET_FIXED_HEALTHS, needs.health),
            fixedEnergyLevel: levelOf(m.PET_FIXED_ENERGIES, needs.energy), colorIndex: (i * 3) % colorCount,
            traits: {...traits, zodiac: 0}});
        const showAs = () => new m.EncodableByteString(m.PetShownStateUtil.encode({...m.PetShownStateUtil.decode(""),
            batteryLevel: m.PetShownStateUtil.getBatteryLevel(needs.energy), rust: m.PetShownStateUtil.getRust(needs.health),
            emotion: m.PetEmotionUtil.getEmotion(needs),
            ...(amid == undefined) ? {} : {action: m.PetActionEnumMap.Chat, upset: m.PetUpsetEnumMap[amid.upset]}}));
        const pet = new m.AddObjectSignal(ROOM_ID, OWNER.userID, OWNER.name, petTypeIndex, `pet-${kind}`,
            new m.ObjectTransform({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 1}, {x: 1, y: 1, z: 1}), {
                [m.ObjectMetadataKeyEnumMap.PetIdentity]: new m.EncodableByteString(identity),
                [m.ObjectMetadataKeyEnumMap.PetState]: showAs(),
            });
        // What an answer changed in it, taken to heart as whoever plays it would (see PetBehaviorUtil), and shown.
        const takeToHeart = feels => {
            const before = {...needs};
            for (const feel of feels)
            {
                const shift = m.PetEmotionUtil.getShift(feel, {...traits, zodiac: 0});
                if (shift != undefined)
                    needs[shift.need] += shift.by;
            }
            m.PetNeedsUtil.clamp(needs);
            pet.metadata[m.ObjectMetadataKeyEnumMap.PetState] = showAs();
            const moved = Object.keys(needs).filter(need => needs[need] != before[need])
                .map(need => `${need} ${before[need].toFixed(2)} → ${needs[need].toFixed(2)}`);
            if (moved.length > 0)
                console.log(`        (${moved.join(", ")}: ${emotionNames[m.PetEmotionUtil.getEmotion(needs)]})`);
        };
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
        rows[speaker.userID] = {
            ...(given("general").length > 0 ? {[m.CHAT_MEMORY_GENERAL_KEY]: given("general").join("\n")} : {}),
            ...(given("own").length > 0 ? {[memoryKey]: given("own").join("\n")} : {}),
        };

        console.log(`\n== ${kind}\n${m.PetChatUtil.getInstructions(pet, needs).split("\n\n").slice(-4).join("\n")
            .split("\n").map(line => `  ${line}`).join("\n")}\n`);
        for (const [day, lines] of talks.entries())
        {
            // Each talk on a day of its own, begun anew, with what is remembered read from the row again, and the pet as
            // it was to begin with.
            const now = Date.now() + day * DAY_IN_MS;
            m.ChatMemoryUtil.reset();
            m.PetChatUtil.reset();
            Object.assign(needs, startNeeds);
            pet.metadata[m.ObjectMetadataKeyEnumMap.PetState] = showAs();
            if (talks.length > 1)
                console.log(`\n  -- day ${day + 1}`);
            for (const {entries, setting} of rooms)
            {
                let doing = undefined;
                if (rooms.length > 1)
                    console.log(`\n  -- in ${m.ChatSceneWordsUtil.nameWhere(setting)}`);
                for (const [i, line] of lines.entries())
                {
                    const memory = await m.ChatMemoryUtil.open(speaker.userID, memoryKey, now, false);
                    const about = m.ChatSceneWordsUtil.compose(memory.text, setting, doing, true,
                        m.PetChatUtil.getBrokeOff(pet));
                    if (i == 0 && args.includes("--told"))
                        printTold(about);
                    const reply = await m.PetChatUtil.reply(pet, needs, speaker, line, about,
                        m.ChatSceneWordsUtil.nameWhere(setting));
                    const shownLength = m.MessageLinkUtil.getVisibleLength(reply?.text ?? "");
                    console.log(`> ${line}\n  (${String(shownLength).padStart(2)}, ${MOOD_FACES[reply?.mood ?? 0]}) `
                        + `${reply?.text ?? "(no reply)"}`);
                    if (args.includes("--raw"))
                        printRaw(model.written);
                    if (reply == undefined)
                        continue;
                    m.ChatMemoryUtil.apply(memory, reply.edits, now);
                    doing = printParts(m, reply, entries, doing);
                    const words = feelWordsOf(m, reply.feels);
                    ++written.replies;
                    written.withNone += (words.length == 0) ? 1 : 0;
                    for (const word of words)
                        written.words[word] = (written.words[word] ?? 0) + 1;
                    if (meantBy[line] != undefined)
                        (written.atMeant[meantBy[line]] ??= []).push(`${kind}: ${words.join(" ") || "-"}`);
                    takeToHeart(reply.feels);
                }
            }
        }
        await printRemembered(rows, speaker.userID);
    }
    console.log(`\nFEEL: none in ${written.withNone} of ${written.replies} replies; `
        + `${Object.keys(m.CHAT_FEEL_WORDS).map(word => `${word} ${written.words[word] ?? 0}`).join(", ")}`);
    for (const [meant, wrote] of Object.entries(written.atMeant))
        console.log(`  ${meant.padEnd(10)}${wrote.join(" | ")}`);
    console.log(`\n${JSON.stringify(m.HelperChatUtil.getUsageToday())}`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
