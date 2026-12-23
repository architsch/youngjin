import { PET_MESSAGE_MAX_LENGTH } from "../../system/sharedConstants";
import { PetCue } from "../types/petCue";
import { PetEditKind } from "../types/petEditKind";
import { PetEmotion, PetEmotionEnumMap } from "../types/petEmotion";
import PetLine from "../types/petLine";
import PetLineData from "../types/petLineData";
import PetThingFeeling from "../types/petThingFeeling";
import MessageLinkUtil from "../util/messageLinkUtil";
import PetThemeMap from "./petThemeMap";

const E = PetEmotionEnumMap;
const happy = (text: string): PetLine => ({text, mood: 1});
const plain = (text: string): PetLine => ({text, mood: 0});
const sorry = (text: string): PetLine => ({text, mood: -1});
const angry = (text: string): PetLine => ({text, mood: -1, emotion: E.Angry});
const scared = (text: string): PetLine => ({text, mood: -1, emotion: E.Scared});

// Where what pets chat in is written, under the game's assets, for browsers to fetch (see PetLineLoadUtil).
export const PET_LINES_ASSET_PATH = "pets/lines.json";
// Where a line addressed to someone takes their name, which is kept to this many characters there; and where a line on
// any thing takes what a thing of that type is called (see PetLineData.thingNames).
export const PET_NAME_SLOT = "{name}";
export const PET_THING_SLOT = "{thing}";
const MAX_NAME_LENGTH = 20;
// A chat of a pet not at ease is told to the room as this times its emotion, plus its place among that emotion's.
export const PET_EMOTION_TOPIC_RADIX = 1000;

// How often a chat, a word to someone or a word on a thing is one about a writing (see PetLineData); and how often a
// word to someone building is a cheer on whatever they do, rather than on what they just did.
export const READING_TALK_CHANCE = 0.15;
export const READING_REMARK_CHANCE = 0.12;
const CHEER_CHANCE = 0.4;
// How many times likelier a word on a thing is one on what it shows, and one on a thing of its type, than one that
// would do for any thing.
export const THEME_LINE_WEIGHT = 3;
export const TYPE_LINE_WEIGHT = 2;
// How often an interjection comes before a line, and one after it (see vary), each by the emotion it is said in. None
// comes before a line that already begins with one, nor after one that ends with one or asks something, and never the
// one the line begins with after it too. Never a robot's sound: its voice makes those as it speaks (see PetVoiceUtil).
export const OPENER_CHANCE = 0.3;
export const CLOSER_CHANCE = 0.2;
export const OPENERS: {[emotion: number]: string[]} = {
    [E.Glad]: ["Ooh! ", "Yay! ", "Whee! ", "Oh! ", "Wow! "],
    [E.Plain]: ["Hmm. ", "Oh. ", "Mm. ", "Huh. "],
    [E.Sad]: ["Oh no. ", "Sigh. ", "Sniff. ", "Aw. ", "Hmm... "],
    [E.Angry]: ["Grr. ", "Hmph. ", "Ugh. ", "Bah. "],
    [E.Scared]: ["Eep! ", "Uh-oh. ", "Yikes! ", "Oh no! "],
    [E.Sleepy]: ["Yawn. ", "Mmm... ", "Ho-hum. "],
};
export const CLOSERS: {[emotion: number]: string[]} = {
    [E.Glad]: [" Whee!", " Yay!", " Hee hee!"],
    [E.Sad]: [" Sniff."],
    [E.Angry]: [" Hmph!"],
    [E.Scared]: [" Eep!"],
    [E.Sleepy]: [" Yawn."],
};
const STARTS_WITH_INTERJECTION = new RegExp("^(ooh|oh|eep|eek|grr|aaah|huh|hmm|mm|ugh|yay|whee|wow|whoa|uh-oh|abort|bonk"
    + "|sigh|sniff|aw|hmph|bah|yikes|yawn|mmm|ho-hum|waaah|boo-hoo)\\b", "i");
const ENDS_WITH_INTERJECTION = /\b(whee|yay|hee hee|sniff|hmph|eep|yawn)[.!?]*$/i;
// The emotions a glad line is never colored by (see vary).
const SORRY_EMOTIONS = [E.Sad, E.Angry, E.Scared];
// A line said lately is said again only once this many others from its pool have been (fewer, of a short pool).
export const LINES_BETWEEN_REPEATS = 3;

// What a pet says as something happens to it, or to show it heard: few, and part of every build, so a pet reacts in
// words from the first. What pets chat in may bring more for a moment (see PetLineData.cues).
const CUE_LINES: {[cue in PetCue]: PetLine[]} = {
    hug: [happy("Stay a while."), happy("Hug mode: on."), happy("I like you."), happy("You're warm."),
        happy("Don't go anywhere."), happy("Best spot in the room.")],
    attack: [angry("Grr!"), angry("You again!"), angry("Take this!"), angry("Back off!"), angry("My turf!"),
        angry("Go away!")],
    attacked: [scared("Help!"), scared("Ouch! Stop it!"), scared("Hey! Rude!"), scared("Leave me alone!"),
        scared("Ow! Ow!")],
    panic: [scared("Aaah!"), scared("Danger! Danger!"), scared("Too loud!"), scared("Eek! Run!"), scared("Abort! Abort!"),
        scared("Not again!")],
    woken: [plain("Huh? What?"), plain("I was not sleeping."), plain("Five more minutes..."), plain("Who's there?"),
        plain("I'm up! I'm up!")],
    charged: [happy("Fully charged!"), happy("Ooh! Much better."), happy("Power! So much power!"),
        happy("Ahh, fresh volts."), happy("Every cell lit! Thank you!"), happy("Ready to roll!")],
    repaired: [happy("Good as new!"), happy("Thank you! I feel shiny."), happy("Less rust, more me!"),
        happy("Ooh, smooth joints."), happy("No more squeaks! Thank you!")],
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
    cryCling: [sorry(`${PET_NAME_SLOT}, hold me. I'm so sad.`),
        sorry(`Don't go, ${PET_NAME_SLOT}. I can't stop crying.`)],
    cryConfide: [sorry(`${PET_NAME_SLOT}, can I tell you something? I feel awful.`),
        sorry(`I'm so sad, ${PET_NAME_SLOT}. I had to tell someone.`)],
    cryCorner: [sorry("Sniff... I just want to be alone."), sorry("Nobody look at me. I'm crying.")],
    cryAloud: [sorry("Waaah! I'm so sad! Everyone, I'm SO sad!"), sorry("Boo-hoo-hoo! Can anybody hear me crying?")],
    comfort: [plain(`There, there, ${PET_NAME_SLOT}. I'm listening.`),
        plain(`It's okay, ${PET_NAME_SLOT}. I'm right here.`)],
    strike: [angry("Take that!"), angry("I can't stand you!")],
    cuddle: [happy("Mine. All mine."), happy("I love this so much.")],
    shun: [scared("Keep away from me!"), scared("I'm not staying here!")],
    cross: [angry(`Hmph. Not talking to you, ${PET_NAME_SLOT}.`), angry(`I'm still cross with you, ${PET_NAME_SLOT}.`)],
};
// Said as they are, with no interjection added (see vary): the first are no more than one, and none fits tears.
const UNVARIED_CUES: PetCue[] = ["wordless", "cryCling", "cryConfide", "cryCorner", "cryAloud", "comfort"];

// What a pet says to be looked after: each shows the button that does it (see ScreenControlMap).
const DYING_LINE = sorry(`I'm dying. <control name="wrench"/> me \u{1F622}`);
const POWERLESS_LINE = sorry(`I'm out of battery. <control name="battery"/> me`);

// What pets chat in, once given (see use).
let lines: PetLineData | undefined = undefined;
// What of each pool was said lately, the latest last, by the pool.
const recentPicks = new Map<string, number[]>();

// The fixed words pets say (see PetBehaviorUtil), the same wherever one is played. No model writes any of them: what a
// pet answers someone who speaks to it is Claude's (see PetChatUtil). A line is picked from its pool, not one said
// lately, and given an interjection now and then (see vary), so a pet seldom says the same thing twice alike. A chat,
// a word to someone and a word on a thing are those of an emotion (see PetEmotion): the one the pet is in, or the one
// the thing stirs in it; where there is none of that emotion, a plain pet's. Until it is given what pets chat in, a pet
// only reacts: it has no chat, no remark and no word on an edit to say. Each pick is for a pet with a human of its own
// (owned), or for one the room keeps, which never says a line presuming one.
const PetLineMap =
{
    // Takes what pets chat in, and with it what the things about them show (see PetThemeMap).
    use: (data: PetLineData): void =>
    {
        lines = data;
        recentPicks.clear();
        PetThemeMap.use(data.themes);
    },
    // How many chats a pet at ease has, those about a writing among them.
    getNumSmallTalks: (): number =>
    {
        return (lines == undefined) ? 0 : lines.talks.length + lines.readingTalks.length;
    },
    // Every chat there is, as it is told to the room (for what checks them all).
    getSmallTalkTopics: (): number[] =>
    {
        const atEase = Array.from({length: PetLineMap.getNumSmallTalks()}, (_, topic) => topic);
        return [...atEase, ...Object.keys(lines?.emotions ?? {}).map(Number).flatMap(emotion =>
            (lines?.emotions?.[emotion].talks ?? []).map((_, place) => PET_EMOTION_TOPIC_RADIX * emotion + place))];
    },
    // A chat to begin, as it is told to the room (see getSmallTalk): one a pet in that emotion begins; at ease, now and
    // then one about a writing. One holding a line that presumes a human only between two pets that each have one
    // (owned). Undefined with none to begin.
    pickSmallTalk: (owned: boolean, emotion: PetEmotion): number | undefined =>
    {
        if (lines == undefined || lines.talks.length == 0)
            return undefined;
        const data = lines;
        const fits = (talk: PetLine[]) => owned || !talk.some(line => line.owned);
        const reading = (isAtEase(emotion) && data.readingTalks.length > 0 && Math.random() < READING_TALK_CHANCE)
            ? pickFresh("readingTalks", data.readingTalks.map(fits)) : undefined;
        if (reading != undefined)
            return data.talks.length + reading;
        const pickAs = (as: PetEmotion): number | undefined => {
            const others = isAtEase(as) ? [] : data.emotions?.[as]?.talks ?? [];
            const picked = pickFresh(`talks:${as}`,
                [...data.talks.map(talk => fits(talk) && isOf(talk[0], as)), ...others.map(fits)]);
            return (picked == undefined || picked < data.talks.length) ? picked
                : PET_EMOTION_TOPIC_RADIX * as + (picked - data.talks.length);
        };
        return pickAs(emotion) ?? pickAs(E.Plain);
    },
    // A chat's lines, by what it is told to the room as: its place among the chats of a pet at ease, those about a
    // writing after the rest, or else its emotion and its place among that emotion's (see PET_EMOTION_TOPIC_RADIX), where
    // whoever began it says its own lines in that emotion, but for a glad one. None for a chat there is none of here.
    getSmallTalk: (topic: number): PetLine[] =>
    {
        if (lines == undefined)
            return [];
        if (topic < PET_EMOTION_TOPIC_RADIX)
            return lines.talks[topic] ?? lines.readingTalks[topic - lines.talks.length] ?? [];
        const emotion = Math.floor(topic / PET_EMOTION_TOPIC_RADIX);
        const talk = lines.emotions?.[emotion]?.talks?.[topic % PET_EMOTION_TOPIC_RADIX] ?? [];
        return talk.map((line, turn) => (turn % 2 == 0 && line.mood <= 0) ? {emotion, ...line} : line);
    },
    // A word on a thing of a type: one of the emotion the thing stirs in the pet (see PetTasteUtil), or, where it stirs
    // none, of the emotion the pet is in, which else only colors it (see vary); on what the thing shows, on a thing of
    // its type, or one that does for any thing, the likelier the nearer to the thing itself. At ease, now and then one
    // about a writing. Undefined for a thing pets have nothing to say of.
    pickObjectRemark: (objectType: string, owned: boolean, emotion: PetEmotion, stirred?: PetThingFeeling):
        PetLine | undefined =>
    {
        if (lines == undefined)
            return undefined;
        const data = lines;
        const felt = stirred?.emotion ?? emotion;
        const readings = data.readingObjectRemarks[objectType] ?? [];
        const reading = (isAtEase(felt) && readings.length > 0 && (data.objectRemarks[objectType]?.length ?? 0) > 0
            && Math.random() < READING_REMARK_CHANCE) ? pickFrom(`reading:${objectType}`, readings, owned) : undefined;
        if (reading != undefined)
            return reading;
        const pickAs = (as: PetEmotion, stirring?: PetThingFeeling): PetLine | undefined => {
            const pools = getThingPools(data, objectType, as, stirring)
                .filter(({candidates}) => candidates.some(line => owned || !line.owned));
            let draw = Math.random() * pools.reduce((total, pool) => total + pool.weight, 0);
            const pool = pools.find(each => (draw -= each.weight) < 0) ?? pools[pools.length - 1];
            const line = (pool == undefined) ? undefined : pickFrom(pool.name, pool.candidates, owned);
            return (line == undefined) ? undefined : inEmotion(line, as);
        };
        const line = pickAs(felt, stirred) ?? ((felt == E.Plain) ? undefined : pickAs(E.Plain));
        if (line == undefined)
            return undefined;
        return PetLineMap.vary({...line, text: fillThing(line.text, data.thingNames?.[objectType] ?? "")}, emotion);
    },
    // Whether pets have a word for a thing of a type that stirs that in the pet, or nothing: of that emotion, or a plain
    // pet's.
    hasObjectRemark: (objectType: string, emotion: PetEmotion, stirred?: PetThingFeeling): boolean =>
    {
        return PetLineMap.getObjectRemarks(objectType, emotion, stirred).length > 0
            || PetLineMap.getObjectRemarks(objectType, E.Plain).length > 0;
    },
    // Every word of that emotion on such a thing, as written (for what checks them).
    getObjectRemarks: (objectType: string, emotion: PetEmotion, stirred?: PetThingFeeling): PetLine[] =>
    {
        return (lines == undefined) ? []
            : getThingPools(lines, objectType, stirred?.emotion ?? emotion, stirred).flatMap(({candidates}) => candidates);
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
    // A word to someone by name, in the emotion the pet is in: its owner, or anyone else, among them, from a pet the room
    // keeps, some of its being the room's; at ease, now and then one, nameless, about a writing.
    pickPersonRemark: (toOwner: boolean, name: string, owned: boolean, emotion: PetEmotion): PetLine | undefined =>
    {
        if (lines == undefined)
            return undefined;
        const data = lines;
        const readings = data.readingPersonRemarks;
        const reading = (isAtEase(emotion) && readings.length > 0 && Math.random() < READING_REMARK_CHANCE)
            ? pickFrom("readingRemarks", readings, owned) : undefined;
        if (reading != undefined)
            return reading;
        const pickAs = (as: PetEmotion): PetLine | undefined => {
            const of = data.emotions?.[as];
            const eased = (pool: PetLine[] | undefined) => (pool ?? []).filter(line => isOf(line, as));
            const line = toOwner ? pickFrom(`owner:${as}`, [...eased(data.ownerRemarks), ...(of?.ownerRemarks ?? [])], owned)
                : owned ? pickFrom(`stranger:${as}`, [...eased(data.strangerRemarks), ...(of?.strangerRemarks ?? [])], owned)
                : pickFrom(`resident:${as}`, [...eased(data.strangerRemarks), ...eased(data.residentRemarks),
                    ...(of?.strangerRemarks ?? []), ...(of?.residentRemarks ?? [])], owned);
            return (line == undefined) ? undefined : inEmotion(line, as);
        };
        const line = pickAs(emotion) ?? ((emotion == E.Plain) ? undefined : pickAs(E.Plain));
        return (line == undefined) ? undefined : PetLineMap.vary({...line, text: fillName(line.text, name)}, emotion);
    },
    // A word for a moment: said to someone, by their name where it has a place for one.
    pickCueLine: (cue: PetCue, name: string = ""): PetLine =>
    {
        const picked = pickFrom(`cue:${cue}`, getCuePool(cue), true)!;
        const line = {...picked, text: fillName(picked.text, name)};
        return UNVARIED_CUES.includes(cue) ? line : PetLineMap.vary(line);
    },
    // Every line of a moment as written, said to someone by that name (for what checks them).
    getCueLines: (cue: PetCue, name: string = ""): PetLine[] =>
    {
        return getCuePool(cue).map(line => ({...line, text: fillName(line.text, name)}));
    },
    getDyingLine: (): PetLine =>
    {
        return DYING_LINE;
    },
    getPowerlessLine: (): PetLine =>
    {
        return POWERLESS_LINE;
    },
    // A line as one pet says it this time: now and then with an interjection before it, and one after it, where the line
    // has none there already and still fits a bubble with it: of the emotion the line is of, or of the one the pet is in
    // (own), if that is none a glad line goes against. A line with a link is said as it is.
    vary: (line: PetLine, own?: PetEmotion): PetLine =>
    {
        const {openers, closers} = getInterjections(line, own);
        let text = line.text;
        if (Math.random() < OPENER_CHANCE && openers.length > 0)
            text = fitOrKeep(text, pickOne(openers) + text);
        const after = closers.filter(closer => !beginsWith(text, closer));
        if (Math.random() < CLOSER_CHANCE && after.length > 0)
            text = fitOrKeep(text, text + pickOne(after));
        return {...line, text};
    },
    // Every way a line may come to be said (see vary), for what checks them all.
    getVariations: (line: PetLine, own?: PetEmotion): string[] =>
    {
        const {openers, closers} = getInterjections(line, own);
        const begun = [line.text, ...openers.map(opener => fitOrKeep(line.text, opener + line.text))];
        return begun.flatMap(text => [text, ...closers.filter(closer => !beginsWith(text, closer))
            .map(closer => fitOrKeep(text, text + closer))]);
    },
    // Every line there is, as written, for what checks them all: those said to someone with the longest name they
    // take, and those on any thing with the longest name a thing has.
    getAllLines: (): PetLine[] =>
    {
        const data = lines;
        const emotional = Object.values(data?.emotions ?? {});
        const thingName = Object.values(data?.thingNames ?? {}).reduce((longest, name) =>
            (name.length > longest.length) ? name : longest, "");
        const chat = (data == undefined) ? [] : [...data.talks.flat(), ...data.readingTalks.flat(),
            ...Object.values(data.objectRemarks).flat(), ...Object.values(data.readingObjectRemarks).flat(),
            ...Object.values(data.editRemarks).flat(), ...(data.cheers ?? []), ...data.readingPersonRemarks,
            ...emotional.flatMap(of => [...(of.talks ?? []).flat(), ...Object.values(of.objectRemarks ?? {}).flat(),
                ...Object.values(of.themeRemarks ?? {}).flat()])];
        const onThings = emotional.flatMap(of => of.thingRemarks ?? []);
        const named = [...(data?.ownerRemarks ?? []), ...(data?.strangerRemarks ?? []), ...(data?.residentRemarks ?? []),
            ...emotional.flatMap(of => [...(of.ownerRemarks ?? []), ...(of.strangerRemarks ?? []),
                ...(of.residentRemarks ?? [])]),
            ...(Object.keys(CUE_LINES) as PetCue[]).flatMap(getCuePool)];
        const longestName = "W".repeat(MAX_NAME_LENGTH);
        return [...chat, ...onThings.map(line => ({...line, text: fillThing(line.text, thingName)})),
            ...named.map(line => ({...line, text: fillName(line.text, longestName)})), DYING_LINE, POWERLESS_LINE];
    },
}

// A line with someone's name where it has a place for one, the name kept to what a line takes.
function fillName(text: string, name: string): string
{
    return text.replace(PET_NAME_SLOT, Array.from(name).slice(0, MAX_NAME_LENGTH).join(""));
}

// The interjections that may come before a line and after it, as one pet says it (see vary).
function getInterjections(line: PetLine, own?: PetEmotion): {openers: string[], closers: string[]}
{
    if (line.text.includes("<link"))
        return {openers: [], closers: []};
    const mood = Math.sign(line.mood);
    const coloring = (own == E.Sleepy || (own != undefined && SORRY_EMOTIONS.includes(own) && mood <= 0)) ? own : undefined;
    const emotion = coloring ?? line.emotion ?? ((mood > 0) ? E.Glad : (mood < 0) ? E.Sad : E.Plain);
    return {
        openers: STARTS_WITH_INTERJECTION.test(line.text) ? [] : OPENERS[emotion] ?? OPENERS[E.Plain],
        closers: (ENDS_WITH_INTERJECTION.test(line.text) || line.text.endsWith("?")) ? [] : CLOSERS[emotion] ?? [],
    };
}

// Whether a line begins with the interjection that would come after it.
function beginsWith(text: string, closer: string): boolean
{
    const word = closer.trim().replace(/[.!?]+$/, "").toLowerCase();
    const begun = text.toLowerCase();
    return begun.startsWith(word) && !/[a-z]/.test(begun.charAt(word.length));
}

// A line on any thing with what a thing is called wherever it has a place for that.
function fillThing(text: string, name: string): string
{
    return text.split(PET_THING_SLOT).join(name);
}

function isAtEase(emotion: PetEmotion): boolean
{
    return emotion == E.Glad || emotion == E.Plain;
}

// Whether a line written for a pet at ease is one of an emotion: by its mark, and else by its mood, a glad line being a
// glad pet's, a sorry one a sad pet's, and one of no mood a glad or a plain pet's, though never what a thing stirs.
function isOf(line: PetLine | undefined, emotion: PetEmotion, stirred: boolean = false): boolean
{
    if (line == undefined)
        return false;
    if (line.emotion != undefined)
        return line.emotion == emotion;
    return (line.mood > 0) ? emotion == E.Glad : (line.mood < 0) ? emotion == E.Sad : !stirred && isAtEase(emotion);
}

// A line picked as one of an emotion: marked with it, unless it is a pet's at ease, whose mood tells its face.
function inEmotion(line: PetLine, emotion: PetEmotion): PetLine
{
    return isAtEase(emotion) ? line : {...line, emotion};
}

// The pools a word on a thing of a type is picked from, in an emotion (the pet's own, or what the thing stirs in it): on
// the theme by which the thing stirs it; on a thing of its type, those of a pet at ease that are of that emotion among
// them; and on any thing, where a thing of its type has a name. Each by what it is remembered under, and how much it
// weighs.
function getThingPools(data: PetLineData, objectType: string, emotion: PetEmotion, stirred?: PetThingFeeling):
    {name: string, candidates: PetLine[], weight: number}[]
{
    const of = data.emotions?.[emotion];
    const typed = [...(data.objectRemarks[objectType] ?? []).filter(line => isOf(line, emotion, stirred != undefined)),
        ...(of?.objectRemarks?.[objectType] ?? [])];
    return [
        {name: `theme:${emotion}:${stirred?.theme}`,
            candidates: (stirred == undefined) ? [] : of?.themeRemarks?.[stirred.theme] ?? [], weight: THEME_LINE_WEIGHT},
        {name: `object:${emotion}:${objectType}:${stirred != undefined}`, candidates: typed, weight: TYPE_LINE_WEIGHT},
        {name: `thing:${emotion}`, candidates: (data.thingNames?.[objectType] == undefined) ? [] : of?.thingRemarks ?? [],
            weight: 1},
    ];
}

// The words for a moment: those every build holds, then those what pets chat in brought.
function getCuePool(cue: PetCue): PetLine[]
{
    return [...CUE_LINES[cue], ...(lines?.cues?.[cue] ?? [])];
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

function fitOrKeep(text: string, varied: string): string
{
    return (MessageLinkUtil.getVisibleLength(varied) <= PET_MESSAGE_MAX_LENGTH) ? varied : text;
}

function pickOne<T>(items: T[]): T
{
    return items[Math.floor(Math.random() * items.length)];
}

export default PetLineMap;
