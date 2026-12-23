// Prints what pets say in fixed words, by the emotion a pet is in (see PetLineMap): the chats it begins with another
// pet, its words to people, its words on things (on one that stirs nothing in it, and on one that stirs that emotion,
// by what the thing shows), and its words for a moment (a hug, a cry, a strike). Each line with how long it shows: to
// read the lines after changing them (see the gameplay-ai skill). No model is asked, so it costs nothing:
//
//   node dev/scripts/helper/samplePetLines.js [--emotion=sad] [--count=3] [--all]
//
// By default, every emotion, and a few lines of each kind picked as a pet says them, interjections and all; --emotion
// hears one (glad, plain, sad, angry, scared or sleepy), --count takes that many of each kind, and --all prints every
// line as written instead (those of a pet at ease under what each is marked as).

const fs = require("fs");
const path = require("path");
const Module = require("module");

const REPO_ROOT = path.join(__dirname, "../../..");
// Whoever a line said to someone is said to.
const PERSON = "Alice";

function load()
{
    const esbuild = require("esbuild");
    const result = esbuild.buildSync({
        stdin: {
            contents: `export { PET_LINES } from "./src/server/agent/data/petLines";
export { default as PetLineMap } from "./src/shared/object/maps/petLineMap";
export { PetEmotionEnumMap } from "./src/shared/object/types/petEmotion";
export { CANVAS_IMAGE_SUBFOLDER } from "./src/shared/object/types/objectTypeConfig/canvasObjectTypeConfig";
export { default as MessageLinkUtil } from "./src/shared/object/util/messageLinkUtil";
export { PET_MESSAGE_MAX_LENGTH } from "./src/shared/system/sharedConstants";`,
            resolveDir: REPO_ROOT,
            loader: "ts",
        },
        bundle: true,
        write: false,
        platform: "node",
        format: "cjs",
        target: "node20",
        packages: "external",
        logLevel: "silent",
    });
    const entry = path.join(REPO_ROOT, "samplePetLines.bundle.js");
    const module_ = new Module(entry, null);
    module_.filename = entry;
    module_.paths = Module._nodeModulePaths(REPO_ROOT);
    module_._compile(result.outputFiles[0].text, entry);
    return module_.exports;
}

// Every moment a pet has a word for, as the type that names them lists them.
function readCues()
{
    const source = fs.readFileSync(path.join(REPO_ROOT, "src/shared/object/types/petCue.ts"), "utf8");
    return [...source.slice(source.indexOf("export type PetCue")).matchAll(/"(\w+)"/g)].map(match => match[1]);
}

function main()
{
    const args = process.argv.slice(2);
    const option = (name) => args.find(arg => arg.startsWith(`--${name}=`))?.split("=")[1];
    const count = Number(option("count") ?? 3);
    const all = args.includes("--all");

    const m = load();
    const E = m.PetEmotionEnumMap;
    const nameOf = (emotion) => Object.keys(E).find(name => E[name] == emotion).toLowerCase();
    const wanted = option("emotion");
    const emotions = Object.values(E).filter(emotion => wanted == undefined || nameOf(emotion) == wanted.toLowerCase());
    if (emotions.length == 0)
    {
        console.log(`No emotion "${wanted}": ${Object.values(E).map(nameOf).join(", ")}.`);
        return;
    }
    const data = m.PET_LINES;
    let long = 0;
    const print = (line, label = "") => {
        if (line == undefined)
            return;
        const shown = m.MessageLinkUtil.getVisibleLength(line.text);
        long += (shown > m.PET_MESSAGE_MAX_LENGTH) ? 1 : 0;
        console.log(`  (${String(shown).padStart(3)}${shown > m.PET_MESSAGE_MAX_LENGTH ? " LONG" : ""}) ${label}${line.text}`);
    };
    const times = (pick) => Array.from({length: count}, pick);
    // What a line of a pet at ease is marked as: an emotion, or else its mood.
    const markOf = (line) => (line.emotion != undefined) ? nameOf(line.emotion)
        : (line.mood > 0) ? "glad" : (line.mood < 0) ? "sad" : "at ease";
    // The type of a thing that may show each theme: the first of the types that are it, or what shows its pictures.
    const typeByTheme = {};
    for (const [objectType, themes] of Object.entries(data.themes.objectTypes))
        themes.forEach(theme => typeByTheme[theme] ??= objectType);
    for (const [imagePath, themes] of Object.entries(data.themes.pictures))
    {
        const objectType = imagePath.startsWith(`${m.CANVAS_IMAGE_SUBFOLDER}/`) ? "Canvas" : "Prop";
        themes.forEach(theme => typeByTheme[theme] ??= objectType);
    }
    const stirs = (theme, emotion) => ("everyone" in theme) ? theme.everyone == emotion
        : emotion == E.Glad || theme.disliked == emotion;

    if (all)
    {
        console.log("\n== a pet at ease (as written)");
        console.log("-- chats");
        data.talks.forEach(talk => talk.forEach((line, turn) => print(line, `${"AB"[turn % 2]} [${markOf(line)}]: `)));
        for (const [objectType, lines] of Object.entries(data.objectRemarks))
        {
            console.log(`-- on a ${objectType}`);
            lines.forEach(line => print(line, `[${markOf(line)}] `));
        }
        for (const [title, lines] of [["to its owner", data.ownerRemarks], ["to someone else", data.strangerRemarks],
            ["a room's pet, to someone", data.residentRemarks ?? []]])
        {
            console.log(`-- ${title}`);
            lines.forEach(line => print(line, `[${markOf(line)}] `));
        }
    }
    for (const emotion of emotions)
    {
        const of = data.emotions?.[emotion] ?? {};
        console.log(`\n== ${nameOf(emotion)}${all ? " (as written)" : ""}`);
        if (all)
        {
            console.log("-- chats it begins");
            (of.talks ?? []).forEach(talk => talk.forEach((line, turn) => print(line, `${"AB"[turn % 2]}: `)));
            console.log("-- on any thing");
            (of.thingRemarks ?? []).forEach(line => print(line));
            for (const [objectType, lines] of Object.entries(of.objectRemarks ?? {}))
            {
                console.log(`-- on a ${objectType}`);
                lines.forEach(line => print(line));
            }
            for (const [theme, lines] of Object.entries(of.themeRemarks ?? {}))
            {
                console.log(`-- on what shows "${theme}"`);
                lines.forEach(line => print(line));
            }
            for (const [title, lines] of [["to its owner", of.ownerRemarks], ["to someone else", of.strangerRemarks],
                ["a room's pet, to someone", of.residentRemarks]])
            {
                console.log(`-- ${title}`);
                (lines ?? []).forEach(line => print(line));
            }
            continue;
        }
        console.log("-- chats it begins");
        times(() => {
            const topic = m.PetLineMap.pickSmallTalk(true, emotion);
            m.PetLineMap.getSmallTalk(topic ?? -1).forEach((line, turn) => print(line, `${"AB"[turn % 2]}: `));
            console.log("");
        });
        console.log("-- to its owner");
        times(() => print(m.PetLineMap.pickPersonRemark(true, PERSON, true, emotion)));
        console.log("-- to someone else");
        times(() => print(m.PetLineMap.pickPersonRemark(false, PERSON, true, emotion)));
        console.log("-- a room's pet, to someone");
        times(() => print(m.PetLineMap.pickPersonRemark(false, PERSON, false, emotion)));
        console.log("-- on a thing that stirs nothing in it");
        for (const objectType of Object.keys(data.thingNames ?? {}))
            times(() => print(m.PetLineMap.pickObjectRemark(objectType, true, emotion), `[${objectType}] `));
        console.log("-- on a thing that stirs just that in it, by what the thing shows");
        for (const [name, theme] of Object.entries(data.themes.themes))
        {
            if (!stirs(theme, emotion) || typeByTheme[name] == undefined)
                continue;
            times(() => print(m.PetLineMap.pickObjectRemark(typeByTheme[name], true, emotion,
                {emotion, strength: 1, theme: name}), `[${name}: ${typeByTheme[name]}] `));
        }
    }
    if (wanted == undefined)
    {
        console.log("\n== for a moment (as written)");
        for (const cue of readCues())
        {
            console.log(`-- ${cue}`);
            m.PetLineMap.getCueLines(cue, PERSON).forEach(line => print(line));
        }
    }
    console.log(`\n${long} line(s) over ${m.PET_MESSAGE_MAX_LENGTH} characters as shown.`);
}

main();
