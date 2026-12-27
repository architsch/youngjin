// What the picture a thing shows gives a pet to say of it (see PetLineData): its sort (see ChatThingKind), which the
// lines made for any picture go by; its own words for their slots, by the slot's name; and the kinds of thing it shows
// that pets have lines on.
type PetPictureWords = {
    sort: string,
    slots: {[slot: string]: string},
    kinds: string[],
};

export default PetPictureWords;
