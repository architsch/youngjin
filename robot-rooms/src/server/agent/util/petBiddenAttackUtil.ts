import PetTraits from "../../../shared/object/types/petTraits";
import { PET_TRAIT_LEVELS } from "../../../shared/object/util/petIdentityUtil";
import PetZodiacUtil from "../../../shared/object/util/petZodiacUtil";

// How likely a pet asked to attack one it is hostile to is to do so, by what it is like: at the least of both its
// aggressiveness and its bravery, and at the most of both. In between, by how much it has of the two together.
export const PET_BIDDEN_ATTACK_CHANCES = {least: 0, most: 1};
// What is added to that chance at the most anger a pet can have, and at the most dislike of the other one (see
// PetAffinityUtil.getDislike). Under either, its share of it.
export const PET_BIDDEN_ATTACK_ADDED = {anger: 0.5, dislike: 0.25};

// Whether a pet that someone asks in chat to attack another pet does (see ChatTaskKind): only one that its own sign is
// put off by, and then by chance. Found before its answer is written, which is told it (see PetChatUtil), so that its
// words say yes or no as it then does.
const PetBiddenAttackUtil =
{
    isHostile: (traits: PetTraits, toward: PetTraits): boolean =>
    {
        return PetZodiacUtil.getPull(traits.zodiac, toward.zodiac) < 0;
    },
    // anger: the pet's own, as it is now (see PetNeeds). dislike: its, of the pet it is asked to attack.
    getChance: (traits: PetTraits, anger: number, dislike: number): number =>
    {
        const {least, most} = PET_BIDDEN_ATTACK_CHANCES;
        const byNature = least + (most - least) * (traits.aggressiveness + traits.bravery) / (2 * (PET_TRAIT_LEVELS - 1));
        return Math.min(1, byNature + PET_BIDDEN_ATTACK_ADDED.anger * anger + PET_BIDDEN_ATTACK_ADDED.dislike * dislike);
    },
    // By a draw of its own each time.
    isWilling: (traits: PetTraits, anger: number, dislike: number): boolean =>
    {
        return Math.random() < PetBiddenAttackUtil.getChance(traits, anger, dislike);
    },
}

export default PetBiddenAttackUtil;
