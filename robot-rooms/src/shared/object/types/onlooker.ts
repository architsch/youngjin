import AddObjectSignal from "./addObjectSignal";

// Someone who may have a helper or a pet in front of them (see NpcPaceUtil): their player, and how far to each side of the
// way they face they see (see VIEW_DEGREES).
type Onlooker = {
    player: AddObjectSignal,
    viewDegrees: number,
};

export default Onlooker;
