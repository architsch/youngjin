import PetLine from "./petLine";

// What pets in one emotion say, beside the lines of a pet at ease that are of it (see PetLineData, PetLineMap): the
// chats one begins, answered as by a listener at ease; its word on any thing (the thing's name where the line says
// PET_THING_SLOT), on a thing of a type, and on one that shows a theme (see PetThemeData); and its words to people.
type PetEmotionLines = {
    talks?: PetLine[][],
    thingRemarks?: PetLine[],
    objectRemarks?: {[objectType: string]: PetLine[]},
    themeRemarks?: {[theme: string]: PetLine[]},
    ownerRemarks?: PetLine[],
    strangerRemarks?: PetLine[],
    residentRemarks?: PetLine[],
};

export default PetEmotionLines;
