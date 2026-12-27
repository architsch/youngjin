// Prints what pets say, in fixed words, of the pictures canvases and props show (see PET_PICTURE_LINES, PetPictureUtil):
// to read the lines as they are said after adding pictures to the picture map, or after changing the lines. No model is
// asked anything.
//
//   node dev/scripts/helper/listPictureRemarks.js [--new] [--kinds] [<picture path>...]
//
// Each path (2/241), and with --new each picture marked new in the manifest, is printed with its own words, the kinds of
// thing it shows that pets have lines on, and every line they have of it: those of its kinds, then those made out of
// its words, with how many of these were left out as too long for a bubble. A disabled entry, which pets are told
// nothing of, is printed as it would be once enabled. --kinds prints each kind with the pictures of it, to check that
// its lines are true of them all. With neither, a summary: the pictures of no kind, and the kinds no picture is of.

const pictureManifest = require("../../../../public/app/assets/pictures/manifest.json");
const assetSettings = require("../../../../public/app/assets/adminAssetSettings.json");
const { load } = require("./lib/chatSample");

const m = load("listPictureRemarks", `export { PET_LINES } from "./src/server/agent/data/petLines";
export { PET_PICTURE_LINES } from "./src/server/agent/data/petPictureLines";
export { default as PetPictureUtil } from "./src/server/agent/util/petPictureUtil";
export { default as PetLineMap } from "./src/shared/object/maps/petLineMap";`);
const args = process.argv.slice(2);
const entryOf = Object.fromEntries(pictureManifest.images.map(image => [image.path, image]));
const paths = [...args.filter(arg => !arg.startsWith("--")),
    ...(args.includes("--new") ? pictureManifest.images.filter(image => image.isNew).map(image => image.path) : [])];

// An entry's keywords as the picture map would have them (see ImageMapBuilder): the categories the admin's settings
// file it under, marked, then its own.
function keywordsAsBuilt(entry)
{
    const words = [...new Set((entry.keywords ?? `${entry.title},${entry.author}`).split(",")
        .map(word => word.trim().replace(/\s+/g, " ").toLowerCase()).filter(word => word.length > 0))];
    const [subfolder, index] = entry.path.split("/");
    const settings = assetSettings.pictureImageMap;
    const listed = (settings?.categoryTabsBySubfolder[subfolder] ?? []).map(category => category.name);
    const categories = (settings?.categoriesBySubfolderAndIndex[subfolder]?.[index] ?? []).filter(name => listed.includes(name));
    return [...categories.map(name => `${name}*`), ...words.filter(word => !categories.includes(word))].join(",");
}

// The disabled entries asked after, as they would be once enabled.
const previews = Object.fromEntries(paths.map(path => entryOf[path])
    .filter(entry => entry?.disabled && !keywordsAsBuilt(entry).split(",").some(word => m.UNSPOKEN_KEYWORDS.includes(word)))
    .map(entry => [entry.path, m.PetPictureUtil.getWords(entry, keywordsAsBuilt(entry))]));
const pictures = {...m.PET_LINES.pictures, ...previews};
m.PetLineMap.use({...m.PET_LINES, pictures});

for (const path of paths)
{
    const words = pictures[path];
    console.log(`\n${path}  ${entryOf[path]?.title ?? "(not in the manifest)"}${previews[path] ? "  (disabled: as once enabled)" : ""}`);
    if (words == undefined)
    {
        if (entryOf[path] != undefined)
            console.log("  Never spoken of: pets are told nothing of it, and say what they say of any thing of its type.");
        continue;
    }
    console.log(`  ${words.sort}; ${Object.entries(words.slots).map(([slot, word]) => `${slot}: ${word}`).join("; ")}`);
    console.log(`  kinds: ${words.kinds.join(", ") || "none"}`);
    const said = m.PetLineMap.getPictureRemarks(path);
    for (const line of said)
        console.log(`    ${line.owned ? "(owned) " : ""}${line.text}`);
    const leftOut = m.PET_LINES.pictureTemplates[words.sort].length - (said.length
        - words.kinds.reduce((count, kind) => count + m.PET_LINES.pictureRemarks[kind].length, 0));
    if (leftOut > 0)
        console.log(`  (${leftOut} of the lines made for any ${words.sort} left out: too long with its words, or no word for a slot)`);
}

const kinds = Object.keys(m.PET_PICTURE_LINES.kinds);
const pathsOf = kind => Object.keys(pictures).filter(path => pictures[path].kinds.includes(kind));
const titled = path => `${entryOf[path].title} [${path}]`;
if (args.includes("--kinds"))
{
    for (const kind of kinds)
    {
        console.log(`\n${kind} (${m.PET_PICTURE_LINES.kinds[kind].words.join(", ")}): ${pathsOf(kind).map(titled).join("; ")}`);
        for (const line of m.PET_PICTURE_LINES.kinds[kind].lines)
            console.log(`    ${line.owned ? "(owned) " : ""}${line.text}`);
    }
}
if (paths.length == 0 && !args.includes("--kinds"))
{
    const ofNoKind = Object.keys(pictures).filter(path => pictures[path].kinds.length == 0);
    console.log(`${Object.keys(pictures).length} pictures pets have words of, ${kinds.length} kinds.`);
    console.log(`Of no kind (${ofNoKind.length}): ${ofNoKind.map(titled).join("; ") || "none"}`);
    console.log(`Kinds no picture is of: ${kinds.filter(kind => pathsOf(kind).length == 0).join(", ") || "none"}`);
}
