import SaidLine from "./saidLine";

// Something a pet may bring up unasked (see PetGossipUtil): what a player said to it, and that player's name.
type PetGossip = {line: SaidLine, by: string};

export default PetGossip;
