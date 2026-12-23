import { PetCue } from "./petCue";
import { PetEditKind } from "./petEditKind";
import PetEmotionLines from "./petEmotionLines";
import PetLine from "./petLine";
import PetThemeData from "./petThemeData";

// What pets chat in, beyond their reactions (see PetLineMap): the server's own (see PET_LINES), and a browser's once it
// has fetched them (see PetLineLoadUtil), so that the client's bundle carries none of it. A word to someone takes
// their name where it says PET_NAME_SLOT.
type PetLineData = {
    // What two pets say to each other, a chat each, its lines said in turn, the one who began it first. A chat is told
    // to the room by its place, among these and then the readingTalks, so a chat is only ever added at the end of its
    // list.
    talks: PetLine[][],
    // A chat about one of the maker's writings, ending with a link to it.
    readingTalks: PetLine[][],
    // What a pet says of a thing placed near it, by the thing's type; and, of some, now and then a word about a writing.
    objectRemarks: {[objectType: string]: PetLine[]},
    readingObjectRemarks: {[objectType: string]: PetLine[]},
    // What it says of what someone has just built or changed near it; and, watching someone build, now and then whatever
    // they do (a copy of these written before there were any has none).
    editRemarks: {[kind in PetEditKind]: PetLine[]},
    cheers?: PetLine[],
    // What it says to someone near it doing nothing in particular: its owner, anyone else, and now and then, nameless,
    // a word about a writing; and, of a pet the room keeps, of its being the room's (a copy written before there were
    // any has none).
    ownerRemarks: PetLine[],
    strangerRemarks: PetLine[],
    readingPersonRemarks: PetLine[],
    residentRemarks?: PetLine[],
    // What the things in a room show, by which a pet feels about them (see PetThemeMap); a copy written before there
    // were any has none.
    themes?: PetThemeData,
    // All the above are the lines of a pet at ease. What pets say in the other emotions, by the emotion, a chat among
    // them told as PET_EMOTION_TOPIC_RADIX times its emotion plus its place; more words for moments than every build
    // holds; and what a thing of a type is called in a line on any thing. A copy written before there were any has none.
    emotions?: {[emotion: number]: PetEmotionLines},
    cues?: {[cue in PetCue]?: PetLine[]},
    thingNames?: {[objectType: string]: string},
};

export default PetLineData;
