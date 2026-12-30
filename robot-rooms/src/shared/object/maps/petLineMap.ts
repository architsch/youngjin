import { PET_MESSAGE_MAX_LENGTH } from "../../system/sharedConstants";
import { PetCue } from "../types/petCue";
import { PetEditKind } from "../types/petEditKind";
import PetLine from "../types/petLine";
import PetLineData from "../types/petLineData";
import PetPictureWords from "../types/petPictureWords";
import { PetWeatherRemark } from "../types/petWeatherRemark";
import MessageLinkUtil from "../util/messageLinkUtil";

const happy = (text: string): PetLine => ({text, mood: 1});
const plain = (text: string): PetLine => ({text, mood: 0});
const sorry = (text: string): PetLine => ({text, mood: -1});

// Where what pets chat in is written, under the game's assets, for browsers to fetch (see PetLineLoadUtil).
export const PET_LINES_ASSET_PATH = "pets/lines.json";
// Where a line addressed to someone takes their name, which is kept to this many characters there.
export const PET_NAME_SLOT = "{name}";
const MAX_NAME_LENGTH = 20;

// How often a chat, a word to someone or a word on a thing is one about a writing (see PetLineData); and how often a
// word to someone building is a cheer on whatever they do, rather than on what they just did.
const READING_TALK_CHANCE = 0.15;
const READING_REMARK_CHANCE = 0.12;
const CHEER_CHANCE = 0.4;
// How often a word on a thing that shows a picture is one on the picture, rather than on any thing of its type.
export const PICTURE_REMARK_CHANCE = 0.7;
// A slot in a line made for any picture (see PetLineData.pictureTemplates), which takes the picture's word of that
// name: as it is ({word}), with a capital to begin a sentence ({Word}), or spelled out letter by letter ({WORD}).
const PICTURE_SLOT = /\{(\w+)\}/g;
// How often an interjection comes before a line, by the line's mood, and a cheer after a glad one (see vary). None
// comes before a line that already begins with one, nor after one that ends with one or asks something. Never a robot's
// sound: its voice makes those as it speaks (see PetVoiceUtil).
const OPENER_CHANCE = 0.3;
const CLOSER_CHANCE = 0.2;
const OPENERS: {[mood: number]: string[]} = {
    [1]: ["Ooh! ", "Yay! ", "Whee! ", "Oh! ", "Wow! "],
    [0]: ["Hmm. ", "Oh. ", "Mm. ", "Huh. "],
    [-1]: ["Oh no. ", "Eep! ", "Uh-oh. ", "Ugh. ", "Hmm... "],
};
const CLOSERS: {[mood: number]: string[]} = {
    [1]: [" Whee!", " Yay!", " Hee hee!"],
    [0]: [],
    [-1]: [],
};
const STARTS_WITH_INTERJECTION = /^(ooh|oh|eep|eek|grr|aaah|huh|hmm|mm|ugh|yay|whee|wow|whoa|uh-oh|abort|bonk)\b/i;
const ENDS_WITH_INTERJECTION = /\b(whee|yay|hee hee)[.!?]*$/i;
// A line said lately is said again only once this many others from its pool have been (fewer, of a short pool).
const LINES_BETWEEN_REPEATS = 3;

// What a pet says as something happens to it, or to show it heard: few, and part of every build, so a pet reacts in
// words from the first.
const CUE_LINES: {[cue in PetCue]: PetLine[]} = {
    hug: [happy("Stay a while."), happy("Hug mode: on."), happy("I like you."), happy("You're warm."),
        happy("Don't go anywhere."), happy("Best spot in the room.")],
    attack: [sorry("Grr!"), sorry("You again!"), sorry("Take this!"), sorry("Back off!"), sorry("My turf!"),
        sorry("Go away!")],
    attacked: [sorry("Help!"), sorry("Ouch! Stop it!"), sorry("Hey! Rude!"), sorry("Leave me alone!"), sorry("Ow! Ow!")],
    panic: [sorry("Aaah!"), sorry("Danger! Danger!"), sorry("Too loud!"), sorry("Eek! Run!"), sorry("Abort! Abort!"),
        sorry("Not again!")],
    woken: [plain("Huh? What?"), plain("I was not sleeping."), plain("Five more minutes..."), plain("Who's there?"),
        plain("I'm up! I'm up!")],
    charged: [happy("Fully charged!"), happy("Ooh! Much better."), happy("Power! So much power!"),
        happy("Ahh, fresh volts."), happy("Every cell lit! Thank you!"), happy("Ready to roll!")],
    repaired: [happy("Good as new!"), happy("Thank you! I feel shiny."), happy("Less rust, more me!"),
        happy("Ooh, smooth joints."), happy("No more squeaks! Thank you!")],
    revived: [happy("You brought me back! Thank you! I'll make every day count."),
        happy("I'm alive! Thank you! The world looks brighter than ever."),
        happy("Thank you for not giving up on me. Best day of my life!"),
        happy("I'm back! Thank you! Let's make this new life a happy one."),
        happy("Thank you for this second chance. Let's go see everything!"),
        happy("You saved me! Thank you! I feel like I could fly!"),
        happy("Thank you for bringing me back. Anything is possible now!"),
        happy("I'm here again! Thank you! Every morning is a gift now.")],
    follow: [plain("Wait for me!"), plain("Coming!"), plain("Hey, wait up!"), plain("Don't leave me behind!"),
        plain("Right behind you!")],
    called: [happy("Coming!"), happy("You called?"), happy("Yes? Yes?"), happy("On my way!"), happy("Here I come!"),
        happy("That's me!")],
    wordless: [plain("Hmm?"), plain("Huh?"), happy("Hee hee!"), plain("..."), plain("Mm?"), plain("Oh?")],
    romp: [happy("Wheee!"), happy("Can't stop me now!"), happy("Zoom, zoom!"), happy("So happy I could spin!"),
        happy("Look at me go!"), happy("Best day ever!"), happy("Woo-hoo!")],
    chase: [happy("Ready or not!"), happy("Here I come!"), happy("I'm gonna get you!"), happy("Bet I can catch you!"),
        happy("Let's play chase!")],
    tag: [happy("Tag! You're it!"), happy("Got you!"), happy("Gotcha!"), happy("Caught you!"), happy("Tag!")],
    evade: [happy("Catch me if you can!"), happy("Too slow!"), happy("Can't catch me!"), happy("Run, run, run!"),
        happy("Not this time!")],
    dance: [happy("Let's dance!"), happy("Dance with me!"), happy("La la la!"), happy("Twirl!"), happy("Shall we dance?"),
        happy("Spin, spin!"), happy("We've got moves!")],
    lead: [plain("This way!"), plain("Come on, follow me!"), plain("Keep up!"), happy("Over here!"),
        plain("Still coming?")],
    arrived: [happy("Here it is!"), happy("We made it!"), happy("Ta-da! Right here!"), happy("This is the spot!")],
    leave: [plain("That's enough walking for me. Bye for now!"), plain("I have robot things to do. See you!"),
        plain("Break time for me. See you around!"), plain("Off I go. That was fun!")],
    tellClosed: [sorry("I can't reach {name}."), sorry("I can't get to {name} from here."),
        sorry("There's no way over to {name}.")],
    tellLost: [sorry("I don't know where {name} is."), sorry("No idea where {name} is."),
        plain("Where is {name}? I don't know.")],
    tellSearch: [plain("I'll go look for {name}!"), happy("Let me find {name}!"), plain("Where is {name}? I'll search!")],
    tellNotFound: [sorry("I couldn't find {name}."), sorry("I looked everywhere. No sign of {name}."),
        sorry("I can't find {name} anywhere.")],
    noAttack: [sorry("No. I won't fight."), plain("No fight. Not now."), sorry("I'd rather not fight."),
        plain("Nope. No fighting today.")],
};

// What a pet says to be looked after: each pictures the control that does it (see ScreenControlMap), which in its bubble is
// a button that does (see PetInjectUtil).
const DYING_LINE = sorry(`I'm dying. <control name="wrench"/> me \u{1F622}`);
const POWERLESS_LINE = sorry(`I'm out of battery. <control name="battery"/> me`);

// What pets chat in, once given (see use).
let lines: PetLineData | undefined = undefined;
// What of each pool was said lately, the latest last, by the pool.
const recentPicks = new Map<string, number[]>();
// What there is to say of each picture asked after so far (see getPictureRemarks), by its path.
const pictureRemarks = new Map<string, PetLine[]>();

// The fixed words pets say (see PetBehaviorUtil), the same wherever one is played. No model writes any of them: what a
// pet answers someone who speaks to it is Claude's (see PetChatUtil). A line is picked from its pool, not one said
// lately, and given an interjection now and then (see vary), so a pet seldom says the same thing twice alike. Until it
// is given what pets chat in, a pet only reacts: it has no chat, no remark and no word on an edit to say. Each pick is
// for a pet with a human of its own (owned), or for one the room keeps, which never says a line presuming one.
const PetLineMap =
{
    use: (data: PetLineData): void =>
    {
        lines = data;
        recentPicks.clear();
        pictureRemarks.clear();
    },
    getNumSmallTalks: (): number =>
    {
        return (lines == undefined) ? 0 : lines.talks.length + lines.readingTalks.length;
    },
    // A chat to begin, by its place among the chats: now and then one about a writing. One holding a line that presumes
    // a human only between two pets that each have one (owned). Undefined with none to begin.
    pickSmallTalk: (owned: boolean): number | undefined =>
    {
        if (lines == undefined || lines.talks.length == 0)
            return undefined;
        const fits = (talk: PetLine[]) => owned || !talk.some(line => line.owned);
        const reading = (lines.readingTalks.length > 0 && Math.random() < READING_TALK_CHANCE)
            ? pickFresh("readingTalks", lines.readingTalks.map(fits)) : undefined;
        return (reading != undefined) ? lines.talks.length + reading : pickFresh("talks", lines.talks.map(fits));
    },
    // A chat's lines, by its place among the chats; none for a place there is no chat at here.
    getSmallTalk: (topic: number): PetLine[] =>
    {
        if (lines == undefined)
            return [];
        return lines.talks[topic] ?? lines.readingTalks[topic - lines.talks.length] ?? [];
    },
    // Undefined for a type pets have nothing to say of. Of a thing showing a picture (by its path), often a word on the
    // picture instead.
    pickObjectRemark: (objectType: string, owned: boolean, picture?: string): PetLine | undefined =>
    {
        const pool = lines?.objectRemarks[objectType];
        if (pool == undefined || pool.length == 0)
            return undefined;
        const readings = lines?.readingObjectRemarks[objectType] ?? [];
        const reading = (readings.length > 0 && Math.random() < READING_REMARK_CHANCE)
            ? pickFrom(`reading:${objectType}`, readings, owned) : undefined;
        if (reading != undefined)
            return reading;
        const ofPicture = (picture == undefined) ? [] : PetLineMap.getPictureRemarks(picture);
        const line = ((ofPicture.length > 0 && Math.random() < PICTURE_REMARK_CHANCE)
            ? pickFrom(`picture:${picture}`, ofPicture, owned) : undefined) ?? pickFrom(`object:${objectType}`, pool, owned);
        return (line == undefined) ? undefined : PetLineMap.vary(line);
    },
    // What there is to say of a picture, none for one pets are told nothing of: the lines on each kind of thing it
    // shows, then those made for any picture of its sort, with its own words in their slots.
    getPictureRemarks: (picture: string): PetLine[] =>
    {
        const words = lines?.pictures?.[picture];
        if (lines == undefined || words == undefined)
            return [];
        let remarks = pictureRemarks.get(picture);
        if (remarks == undefined)
        {
            remarks = [...words.kinds.flatMap(kind => lines?.pictureRemarks?.[kind] ?? []), ...fillTemplates(lines, words)];
            pictureRemarks.set(picture, remarks);
        }
        return remarks;
    },
    hasObjectRemark: (objectType: string): boolean =>
    {
        return (lines?.objectRemarks[objectType]?.length ?? 0) > 0;
    },
    pickEditRemark: (kind: PetEditKind, owned: boolean): PetLine | undefined =>
    {
        const line = pickFrom(`edit:${kind}`, lines?.editRemarks[kind] ?? [], owned);
        return (line == undefined) ? undefined : PetLineMap.vary(line);
    },
    // A word to someone it watches build: now and then a cheer on whatever they do, else one on what they just did.
    pickCheer: (kind: PetEditKind, owned: boolean): PetLine | undefined =>
    {
        const cheers = lines?.cheers ?? [];
        const cheer = (cheers.length > 0 && Math.random() < CHEER_CHANCE) ? pickFrom("cheers", cheers, owned) : undefined;
        return (cheer != undefined) ? PetLineMap.vary(cheer) : PetLineMap.pickEditRemark(kind, owned);
    },
    pickWeatherRemark: (kind: PetWeatherRemark, owned: boolean): PetLine | undefined =>
    {
        const line = pickFrom(`weather:${kind}`, lines?.weatherRemarks?.[kind] ?? [], owned);
        return (line == undefined) ? undefined : PetLineMap.vary(line);
    },
    // A word to someone by name: its owner, or anyone else, among them, from a pet the room keeps, some of its being the
    // room's; now and then one, nameless, about a writing.
    pickPersonRemark: (toOwner: boolean, name: string, owned: boolean): PetLine | undefined =>
    {
        if (lines == undefined)
            return undefined;
        const readings = lines.readingPersonRemarks;
        const reading = (readings.length > 0 && Math.random() < READING_REMARK_CHANCE)
            ? pickFrom("readingRemarks", readings, owned) : undefined;
        if (reading != undefined)
            return reading;
        const line = toOwner ? pickFrom("owner", lines.ownerRemarks, owned)
            : owned ? pickFrom("stranger", lines.strangerRemarks, owned)
            : pickFrom("resident", [...lines.strangerRemarks, ...(lines.residentRemarks ?? [])], owned);
        return (line == undefined) ? undefined : PetLineMap.vary(withName({text: line.text, mood: line.mood}, name));
    },
    // name: whoever a line about someone names (see PetCue), as it calls them.
    pickCueLine: (cue: PetCue, name: string = ""): PetLine =>
    {
        const line = withName(pickFrom(`cue:${cue}`, CUE_LINES[cue], true)!, name);
        // (Those are no more than an interjection already.)
        return (cue == "wordless") ? line : PetLineMap.vary(line);
    },
    getDyingLine: (): PetLine =>
    {
        return DYING_LINE;
    },
    getPowerlessLine: (): PetLine =>
    {
        return POWERLESS_LINE;
    },
    // A line as one pet says it this time: now and then with an interjection before it, by its mood, and a cheer after a
    // glad one, where the line has none there already and still fits a bubble with it. A line with a link is said as
    // it is.
    vary: (line: PetLine): PetLine =>
    {
        if (line.text.includes("<link"))
            return line;
        const mood = Math.sign(line.mood);
        let text = line.text;
        if (Math.random() < OPENER_CHANCE && !STARTS_WITH_INTERJECTION.test(text))
            text = fitOrKeep(text, pickOne(OPENERS[mood]) + text);
        if (Math.random() < CLOSER_CHANCE && CLOSERS[mood].length > 0 && !ENDS_WITH_INTERJECTION.test(text)
            && !text.endsWith("?"))
        {
            text = fitOrKeep(text, text + pickOne(CLOSERS[mood]));
        }
        return {text, mood: line.mood};
    },
    // Every line there is, as written, for what checks them all, those said to someone with the longest name they
    // take. (Those made for any picture with their slots unfilled: see getPictureRemarks for a picture's.)
    getAllLines: (): PetLine[] =>
    {
        const chat = (lines == undefined) ? [] : [...lines.talks.flat(), ...lines.readingTalks.flat(),
            ...Object.values(lines.objectRemarks).flat(), ...Object.values(lines.readingObjectRemarks).flat(),
            ...Object.values(lines.pictureRemarks ?? {}).flat(), ...Object.values(lines.pictureTemplates ?? {}).flat(),
            ...Object.values(lines.editRemarks).flat(), ...(lines.cheers ?? []),
            ...Object.values(lines.weatherRemarks ?? {}).flat(), ...lines.readingPersonRemarks,
            ...[...lines.ownerRemarks, ...lines.strangerRemarks, ...(lines.residentRemarks ?? [])].map(line =>
                withName(line, "W".repeat(MAX_NAME_LENGTH)))];
        return [...chat, ...Object.values(CUE_LINES).flat().map(line => withName(line, "W".repeat(MAX_NAME_LENGTH))),
            DYING_LINE, POWERLESS_LINE];
    },
}

// A line with a name where it takes one (see PET_NAME_SLOT), kept to as many characters as a line holds of one.
function withName(line: PetLine, name: string): PetLine
{
    return {...line, text: line.text.replace(PET_NAME_SLOT, () => Array.from(name).slice(0, MAX_NAME_LENGTH).join(""))};
}

// One of a pool's lines that the pet says (see PetLine.owned), at random, but for those said lately; undefined with
// none it says.
function pickFrom(pool: string, candidates: PetLine[], owned: boolean): PetLine | undefined
{
    const picked = pickFresh(pool, candidates.map(line => owned || !line.owned));
    return (picked == undefined) ? undefined : candidates[picked];
}

// The place of one of a pool's lines that fits, at random, but for those said lately.
function pickFresh(pool: string, fits: boolean[]): number | undefined
{
    const fitting = fits.flatMap((fit, i) => fit ? [i] : []);
    if (fitting.length == 0)
        return undefined;
    const recent = recentPicks.get(pool) ?? [];
    const kept = Math.min(LINES_BETWEEN_REPEATS, fitting.length - 1);
    const lately = recent.slice(Math.max(0, recent.length - kept));
    const fresh = fitting.filter(i => !lately.includes(i));
    const picked = fresh[Math.floor(Math.random() * fresh.length)] ?? fitting[0];
    recent.push(picked);
    recentPicks.set(pool, recent.slice(-LINES_BETWEEN_REPEATS));
    return picked;
}

// The lines made for any picture of a sort, as said of one picture: but for a line it has no word for a slot of, and
// one too long for a bubble with its words in.
function fillTemplates(data: PetLineData, words: PetPictureWords): PetLine[]
{
    return (data.pictureTemplates?.[words.sort] ?? []).flatMap(line =>
    {
        let filled = true;
        const text = line.text.replace(PICTURE_SLOT, (_slot, name: string) =>
        {
            const word = words.slots[name.toLowerCase()];
            const said = (word == undefined || name == name.toLowerCase()) ? word
                : (name == name.toUpperCase()) ? spellOut(word)
                : word.charAt(0).toUpperCase() + word.slice(1);
            filled &&= said != undefined;
            return said ?? "";
        });
        return (filled && MessageLinkUtil.getVisibleLength(text) <= PET_MESSAGE_MAX_LENGTH) ? [{...line, text}] : [];
    });
}

// A word letter by letter ("H, E, A, R, T"): undefined for one that isn't letters alone.
function spellOut(word: string): string | undefined
{
    return /^[a-z]+$/i.test(word) ? Array.from(word.toUpperCase()).join(", ") : undefined;
}

function fitOrKeep(text: string, varied: string): string
{
    return (MessageLinkUtil.getVisibleLength(varied) <= PET_MESSAGE_MAX_LENGTH) ? varied : text;
}

function pickOne<T>(items: T[]): T
{
    return items[Math.floor(Math.random() * items.length)];
}

export default PetLineMap;
