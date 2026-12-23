export type PetAction = number;

// What a pet is doing (see PetBehaviorUtil), as whoever plays it shows the room. Told to browsers that may hold an older
// table, so never renumbered.
export const PetActionEnumMap: Record<string, PetAction> =
{
    // Nothing in particular: it stands where it is.
    Idle: 0,
    Wander: 1,
    // A chat with another pet, by the object id it shows.
    SmallTalk: 2,
    // A word on something placed near it; and one on what someone has just built, which no pet is at any longer (it
    // watches them, see Watch).
    ObjectRemark: 3,
    EditRemark: 4,
    // Charging at another pet, by the object id it shows, again and again.
    Attack: 5,
    // Running about in a fright.
    Panic: 6,
    Sleep: 7,
    // Going up to someone who said its name, by their player's object id.
    Come: 8,
    // Pressing up against someone.
    Hug: 9,
    // Running from what attacked it, or frightened it.
    Flee: 10,
    // Out of health: about to be taken away, and left as scrap.
    Dead: 11,
    // A word to someone near it, by their player's object id.
    PersonRemark: 12,
    // Turned to someone who spoke to it, by their player's object id, to answer them.
    Chat: 13,
    // Watching someone build and cheering them on, by their player's object id where it knows whose doing it is.
    Watch: 14,
    // Running about for joy.
    Romp: 15,
    // A game with another pet, by the object id it shows: chasing it, running from it as it gives chase, or dancing with it.
    Chase: 16,
    Evade: 17,
    Dance: 18,
    // What an answer of its own set it about (see ChatTask): keeping to whoever asked, or away from them, by their
    // player's object id; going somewhere, by the object id of the thing there, if any; leading whoever asked somewhere,
    // by their player's object id; and going up to someone else to have a word, by their object's id. Following
    // someone about, it may also be at of its own accord.
    Follow: 19,
    Avoid: 20,
    Visit: 21,
    Lead: 22,
    Seek: 23,
    // Shying away from a fright too slight to run from: turned to where it came from, backing off a little.
    Shy: 24,
    // In tears: by itself, or to someone or another pet, by the object id it shows.
    Cry: 25,
    // What its word on a thing may lead to, by the thing's object id: setting on one it can't stand, again and again,
    // and pressing up to one it loves.
    Strike: 26,
    Cuddle: 27,
}
