// How someone around a helper or a pet stands to it, or to whoever it answers (see ChatSceneUtil): whoever it answers
// themselves; a pet the room keeps, one of whoever it answers, one of the answering pet's own human, or one of someone
// else; or that pet's human. Likewise whose a home is.
export const CHAT_SCENE_TIES = ["speaker", "roomsPet", "theirPet", "yourHumansPet", "othersPet", "yourHuman", "theirHome",
    "yourHumansHome", "othersHome"] as const;

export type ChatSceneTie = typeof CHAT_SCENE_TIES[number];
