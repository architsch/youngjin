// Asks the real model, as a helper would (see HelperChatUtil), for each played personality's answers to a few lines, and
// prints them with their lengths, what each has the helper do and remember (see ChatReplyUtil) and what they cost,
// after its mood and the things on its mind in that talk: to hear the helpers after changing what they are told (see the
// gameplay-ai skill). Each is a made-up NPC an admin put there, told of a made-up visitor, of what is remembered of them
// and of a made-up room around it, as the server tells it (see HelperSelfWordsUtil, ChatMemoryUtil,
// ChatSceneWordsUtil); what it has remembered is kept for this run alone. Spends a little of the helpers' API credit,
// outside their daily budget but within the samplers' own (see lib/samplingBudget.js), with their key from the
// environment, or else from Secret Manager, as the dev server gets it (see docs/devOps/local_dev.md):
//
//   node dev/scripts/helper/sampleHelperReplies.js [--personality=jester] [--line="how do I build?"]... [--untold]
//       [--do] [--memory] [--guest] [--agent] [--post] [--climbs] [--npcDesc="The librarian"] [--in=hub] [--desc="A maze"]
//       [--hubDoor=far] [--mazeDesc="A maze"] [--secondFloor] [--roof] [--raised] [--home] [--general="Likes trains"]...
//       [--own="Was rude to me"]... [--said="I lost my hat"]... [--said="Bob|nice hat"]... [--heard="Bob|thanks!"]...
//       [--did=built]... [--from="Bob|I lost my hat"]... [--its=told]... [--its="Bob|Hello, Bob!"]... [--facing=Bob]
//       [--prop=2/241]... [--apart] [--told] [--raw]
//
// Each --line replaces the default lines; each personality hears them in turn, as one conversation, or with --apart each
// in a talk of its own. --untold speaks as someone never told how to walk and build (see
// FTUEElementCodeEnumMap.Basics), as helpers are told of them. --do asks
// it to go places and keep to people instead, and --memory tells it things on one day and asks after them on the next,
// in a talk begun anew. --guest speaks as a guest, whom the game has named, and --agent as an AI agent; --post asks a
// helper that keeps to its post, --climbs one that goes to other floors too, and --npcDesc one an admin describes so (see BehaviorPrefs; by
// default, one that keeps to its floor and isn't described). --in names the kind of room it
// stands in (see ChatRoomKind; the Main Hub by default), --desc how an admin describes it (see RoomDescUtil; by
// default, by the words that mark it as that kind alone), and --hubDoor where the room's door to the Main Hub is: near
// (within its reach; by default, but in the Main Hub), far or none. The Main Hub has a door to a maze, which nobody has
// described unless --mazeDesc does, and on the second floor, where --secondFloor has the talk take place, one to a guest
// room and one to an apartment room. --roof has the talk take place up on the room's roof, with nearly all else on the
// floors below. Ann is on the other floor, or with --raised a little higher up on the helper's own. An apartment room
// has a home for rent and one someone else rents; --home speaks as someone who rents one already. Each --general and --own is a line remembered of the visitor
// beforehand, by every helper or by this one, and each --said one they said a little before the talk, to a pet, or to the player named before a "|"
// (see RecentHistoryUtil); each --heard is one that player said to them, face to face, and each --did a thing they did
// in the game meanwhile (see noteDid in lib/chatSample.js: built, built:elsewhere, look, got, charged:Dot, repaired,
// resurrected, sold, died, rented, extended, ended, hit:3, entered, left; or a thing this helper did at their asking:
// followed, told, sent, nottold or toldby, see noteTask there); the three kinds are told in the order given. Each --from
// is a line another player, Bob, said to the helper, and each --its a thing it said or did itself of late with him (see
// OwnHistoryUtil; noteIts there): a line it answered him, as "Bob|...", or what it did at his asking, by the same words
// (--its=told:me, something it told the visitor for him).
// --facing has them say every line with that player in front of them (Bob is in the room). Each --prop
// puts a prop showing that picture of the picture map near the helper (see propsOf).
// --told prints what each talk's first reply was told of itself, the visitor and the room, and --raw what the model
// wrote for each reply, before it was read into its parts.

const { loadSecrets } = require("../lib/secrets");
const { load, standIn, makeScene, homeRentsOf, askerIn, roomKindOf, roomDescOf, mazeDescOf, hubDoorOf, propsOf, beginHistory,
    noteReply, hearLine, watchModel, printTold, printRaw, printParts, printRemembered } = require("./lib/chatSample");

const DEFAULT_LINES = [
    "hi, what's up?",
    "what is this place?",
    "how do I build something?",
    "tell me something fun",
    "haha, cool",
    "what do you like to talk about?",
    "is there anything good to read here?",
];
const DO_LINES = [
    "is there a painting near here? can you take me to it?",
    "can you follow me for a bit?",
    "ok, you can stop following me now",
    "go say hi to Husky!",
    "can you jump for me?",
    "go stand by the purple light",
    "I want somewhere quiet, like a small room. is there one?",
    "run around a bit!",
    "take me to the swimming pool",
    "please leave me alone for a while",
];
// Said on one day, and asked after on the next.
const MEMORY_LINES = [
    ["hi! you can call me Sammy", "I drive trains for a living, and I love jazz", "my cat Miso is sick, I'm a bit worried",
        "anyway, see you tomorrow!"],
    ["hello again!", "do you remember what I do for work?", "any music you'd recommend me?",
        "actually I've gone off jazz, I'm into funk now", "what's my email address?", "what do you know about me?"],
];
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const VISITOR_ID = "sample-visitor";
const MEMBER = {userName: "Sam", email: "sam@example.com", loginCount: 12};
const GUEST = {userName: "Guest-4821", email: "", loginCount: 1};
const AGENT = {userName: "Sam-Bot", email: "", loginCount: 12};

async function main()
{
    await loadSecrets("sampleHelperReplies", ["ANTHROPIC_API_KEY"]);
    const args = process.argv.slice(2);
    const chosen = args.find(arg => arg.startsWith("--personality="))?.split("=")[1];
    const given = flag => args.filter(arg => arg.startsWith(`--${flag}=`)).map(arg => arg.slice(flag.length + 3));
    const apart = args.includes("--apart");
    const talks = given("line").length > 0 ? (apart ? given("line").map(line => [line]) : [given("line")])
        : args.includes("--memory") ? MEMORY_LINES : [args.includes("--do") ? DO_LINES : DEFAULT_LINES];
    const speaker = args.includes("--untold") ? "not yet told how to play" : "knows how to play";

    // What each reply was asked with, for the things on the helper's mind, and what the model wrote for it.
    const model = watchModel();

    const m = load("sampleHelperReplies",
        `export { default as NpcPersonalityMap } from "./src/shared/object/maps/npcPersonalityMap";
export { default as HelperSelfWordsUtil } from "./src/server/agent/util/helperSelfWordsUtil";
export { default as PlayerLookUtil } from "./src/server/agent/util/playerLookUtil";
export { default as BehaviorPrefsUtil } from "./src/shared/object/util/behaviorPrefsUtil";
export { default as CompositionMetadataUtil } from "./src/shared/graphics/mesh/composition/util/compositionMetadataUtil";
export { NpcCompositionCodec } from "./src/shared/graphics/mesh/composition/types/compositionCodec/npcCompositionCodec";
export { default as NpcObjectTypeConfig } from "./src/shared/object/types/objectTypeConfig/npcObjectTypeConfig";`);
    const [visitor, userType] = args.includes("--guest") ? [GUEST, m.UserTypeEnumMap.Guest]
        : args.includes("--agent") ? [AGENT, m.UserTypeEnumMap.Agent] : [MEMBER, m.UserTypeEnumMap.Member];
    const homeRents = homeRentsOf(args);
    const rows = standIn(m, {[VISITOR_ID]: {...visitor, homeRents, userType}});
    const room = roomKindOf(m, args);
    const keepsPost = args.includes("--post");
    const climbs = args.includes("--climbs");
    const roomDesc = roomDescOf(m, args, room);
    const onSecondFloor = args.includes("--secondFloor");
    const onRoof = args.includes("--roof");
    const entries = makeScene(m, {room, hubDoor: hubDoorOf(args, room), stays: keepsPost, climbs,
        mazeDesc: mazeDescOf(args), onSecondFloor, onRoof, hasHome: homeRents.length > 0,
        raised: args.includes("--raised"), props: propsOf(m, args)});
    // A made-up NPC an admin put there, as its metadata would have it.
    const composer = m.NpcObjectTypeConfig.components.spawnedByAny.instancedMeshComposer;
    const look = m.CompositionMetadataUtil.encode(composer.codecType, composer.codecVersion,
        m.NpcCompositionCodec.getRandomComposition(7, {x: 1, y: 1, z: 1}).params);
    const self = m.HelperSelfWordsUtil.describe("Youngjin", m.PlayerLookUtil.describeStoredInWords(look),
        {...m.BehaviorPrefsUtil.decode(""), wanderRadius: keepsPost ? 0 : 3, canClimb: climbs,
            description: given("npcDesc")[0] ?? ""});
    const personalities = m.NpcPersonalityMap.getEntries().map(entry => entry.id)
        .filter(id => m.NpcPersonalityMap.isPlayed(id) && (chosen == undefined || id == chosen));
    for (const personality of personalities)
    {
        const helper = {key: `sample/${personality}`, name: "Pip", place: m.ChatSceneWordsUtil.describeRoom(room), self,
            personality};
        const remembered = () => ({
            ...(given("general").length > 0 ? {[m.CHAT_MEMORY_GENERAL_KEY]: given("general").join("\n")} : {}),
            ...(given("own").length > 0 ? {[helper.key]: given("own").join("\n")} : {}),
        });
        rows[VISITOR_ID] = remembered();
        console.log(`\n== ${personality}`);
        for (const [day, lines] of talks.entries())
        {
            // Each talk on a day of its own, begun anew, with what is remembered read from the row again.
            const now = Date.now() + day * DAY_IN_MS;
            if (apart)
            {
                // (Once what the talk before it had remembered is written.)
                await new Promise(resolve => setTimeout(resolve, 50));
                rows[VISITOR_ID] = remembered();
            }
            m.ChatMemoryUtil.reset();
            // (What it is doing as the talk begins, and at whose asking: the visitor's own, once a reply has set it about
            // something.)
            let doing = beginHistory(m, args, VISITOR_ID, room, now, {key: helper.key, name: helper.name, isPet: false});
            if (talks.length > 1)
                console.log(`\n  -- day ${day + 1}`);
            for (const [i, line] of lines.entries())
            {
                const memory = await m.ChatMemoryUtil.open(VISITOR_ID, helper.key, now, true);
                const {own, theirs, faced} = hearLine(m, args, VISITOR_ID,
                    {key: helper.key, name: helper.name, isPet: false}, room, line, now);
                const about = m.ChatSceneWordsUtil.compose(memory.text, theirs, {room, roomDesc, onSecondFloor, onRoof,
                    around: entries.map(entry => entry.subject), keepsPost, climbs, staysInRoom: true,
                    goesWithAnother: false, asker: askerIn(m, VISITOR_ID, room)}, doing);
                const reply = await m.HelperChatUtil.reply(helper, `${VISITOR_ID}-${personality}-${day}`,
                    `(${speaker}${faced}) ${line}`, about, visitor.userName, own);
                if (i == 0)
                {
                    const identity = model.asked?.system.map(block => block.text)
                        .find(text => /^You(r name is| have no name)/.test(text))?.replace(`\n\n${own}`, "");
                    console.log(`  ${identity?.match(/Your mood today.*/)?.[0] ?? "(no mood)"}\n`
                        + `  ${identity?.split(/\n\nOn your mind today.*\n/)[1] ?? "(nothing on its mind)"}`);
                    if (args.includes("--told"))
                        printTold(`${self}\n\n${own}\n\n${about}`);
                }
                // As long as it shows, a link counting as its label and a picture as its control's words.
                const shown = m.MessageLinkUtil.getVisibleLength(reply?.speech ?? "");
                console.log(`> ${line}\n  (${String(shown).padStart(3)}) ${reply?.speech ?? "(no reply)"}`);
                if (args.includes("--raw"))
                    printRaw(model.written);
                if (reply == undefined)
                    continue;
                m.ChatMemoryUtil.apply(memory, reply.edits, now);
                noteReply(m, VISITOR_ID, {key: helper.key, name: helper.name, isPet: false},
                    {text: reply.speech, action: reply.action}, entries, room, now);
                doing = printParts(m, reply, entries, doing);
            }
        }
        await printRemembered(rows, VISITOR_ID);
    }
    console.log(`\n${JSON.stringify(m.HelperChatUtil.getUsageToday())}`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
