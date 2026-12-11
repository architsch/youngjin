// How someone around a helper or a pet stands to it, or to whoever it answers (see ChatSceneUtil): a pet the room keeps,
// one of whoever it answers, one of the answering pet's own human, or one of someone else; or that pet's human.
export const CHAT_SCENE_TIES = ["roomsPet", "theirPet", "yourHumansPet", "othersPet", "yourHuman"] as const;

export type ChatSceneTie = typeof CHAT_SCENE_TIES[number];
