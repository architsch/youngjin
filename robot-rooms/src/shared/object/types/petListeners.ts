import PetListener from "./petListener";

// The pets of a room that a line someone says may be for (see PetListenerUtil), of those in their view: the one it names,
// if it names one, those near enough to them to hear it, and of these the one that stood waiting on them as they typed
// it, if one did, which may be a little past the edge of their view.
type PetListeners = {
    named: PetListener | undefined,
    hearing: PetListener[],
    waiting: PetListener | undefined,
};

export default PetListeners;
