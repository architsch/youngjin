import { PetCryStyle } from "../types/petCryStyle";
import { PetEmotion, PetEmotionEnumMap } from "../types/petEmotion";
import { PetEmotionShift, PetEmotionShiftEnumMap } from "../types/petEmotionShift";
import PetNeeds from "../types/petNeeds";
import PetTraits from "../types/petTraits";
import { PET_TRAIT_LEVELS } from "./petIdentityUtil";

// The marks from which a need shows as an emotion (see getEmotion): horror, from which a fright also sets a pet running,
// and under which it only shies away from one (see PetBehaviorUtil); anger, from which it scowls; sadness; and fatigue,
// from which its eyes droop. With none past its mark, it is glad while its sadness is under the last of these.
export const FLEE_HORROR = 0.4;
export const ANGRY_AT = 0.5;
export const SAD_AT = 0.5;
export const SLEEPY_AT = 0.7;
export const GLAD_BELOW = 0.2;
// What rouses it, by what it is like: anger by how aggressive it is, horror by how brave; and sadness the more, the
// gentler it is and the more timid.
export const ANGER_GAIN_BY_AGGRESSIVENESS = [0.6, 1, 1.5];
export const HORROR_GAIN_BY_BRAVERY = [2.25, 1.5, 0.75];
export const SADNESS_GAIN_BY_AGGRESSIVENESS = [1.4, 1, 0.7];
export const SADNESS_GAIN_BY_BRAVERY = [1.3, 1, 0.8];
// How much each way of crying weighs for a pet (see getCryStyleWeights): this much whatever it is like, and up to this
// much more for the way its nature leans to.
export const CRY_STYLE_BASE = 1;
export const CRY_STYLE_PEAK = 4;
// How far an answer of its own moves each need of a pet of middling nature, by one word of how the talk changed what it
// feels (see getShift); and how readily a pet is bored, by how curious it is.
export const REPLY_SHIFT = {anger: 0.35, horror: 0.3, fatigue: 0.25, sadness: 0.35};
export const BOREDOM_BY_CURIOSITY = [1.3, 1, 0.7];

const S = PetEmotionShiftEnumMap;
export const MIDDLE_LEVEL = Math.floor((PET_TRAIT_LEVELS - 1) / 2);
// The need each change in what it feels is of, and whether that rouses it.
const SHIFTS: {[shift: number]: {need: keyof typeof REPLY_SHIFT, rouses: boolean}} = {
    [S.Annoyed]: {need: "anger", rouses: true}, [S.Soothed]: {need: "anger", rouses: false},
    [S.Spooked]: {need: "horror", rouses: true}, [S.Reassured]: {need: "horror", rouses: false},
    [S.Bored]: {need: "fatigue", rouses: true}, [S.Thrilled]: {need: "fatigue", rouses: false},
    [S.Saddened]: {need: "sadness", rouses: true}, [S.Cheered]: {need: "sadness", rouses: false},
};

// What a pet's needs amount to, and what its nature makes of what happens to it: rules that need nothing of where it is,
// the same wherever it is played (see PetBehaviorUtil).
const PetEmotionUtil =
{
    // The emotion it is in: that of the need furthest past its own mark, by how many times over, a fright before anger,
    // anger before sadness and sadness before tiredness where two are as far; with none past its mark, glad while it is
    // all but unsad, and else nothing in particular.
    getEmotion: (needs: PetNeeds): PetEmotion =>
    {
        const E = PetEmotionEnumMap;
        const felt: [PetEmotion, number, number][] = [[E.Scared, needs.horror, FLEE_HORROR],
            [E.Angry, needs.anger, ANGRY_AT], [E.Sad, needs.sadness, SAD_AT], [E.Sleepy, needs.fatigue, SLEEPY_AT]];
        let emotion: PetEmotion | undefined = undefined;
        let most = 0;
        for (const [candidate, need, mark] of felt)
        {
            const timesOver = (mark > 0) ? need / mark : Infinity;
            if (timesOver >= 1 && timesOver > most)
            {
                emotion = candidate;
                most = timesOver;
            }
        }
        return emotion ?? ((needs.sadness < GLAD_BELOW) ? E.Glad : E.Plain);
    },
    // An emotion by name in lower case ("glad"), as agents are told it.
    getName: (emotion: PetEmotion): string =>
    {
        const name = Object.keys(PetEmotionEnumMap).find(key => PetEmotionEnumMap[key] == emotion);
        return (name ?? "Plain").toLowerCase();
    },
    // How many times as fast as a pet of middling nature it saddens.
    getSadnessGain: (traits: PetTraits): number =>
    {
        return SADNESS_GAIN_BY_AGGRESSIVENESS[traits.aggressiveness] * SADNESS_GAIN_BY_BRAVERY[traits.bravery];
    },
    // What a change in what it feels does to a pet of such a nature (see PetEmotionShift): the need it moves, and by how
    // much, up or down. Whoever is easily roused is hard to settle: a need goes up by so many times what moves a pet of
    // middling nature as its nature rouses it, and down by one part in so many. Undefined for no change it knows.
    getShift: (shift: PetEmotionShift, traits: PetTraits): {need: keyof typeof REPLY_SHIFT, by: number} | undefined =>
    {
        const found = SHIFTS[shift];
        if (found == undefined)
            return undefined;
        // (Horror's gains are not 1 for a pet of middling bravery, as the others' are: told against that pet's here.)
        const gain = (found.need == "anger") ? ANGER_GAIN_BY_AGGRESSIVENESS[traits.aggressiveness]
            : (found.need == "horror") ? HORROR_GAIN_BY_BRAVERY[traits.bravery] / (HORROR_GAIN_BY_BRAVERY[MIDDLE_LEVEL] || 1)
            : (found.need == "fatigue") ? BOREDOM_BY_CURIOSITY[traits.curiosity]
            : PetEmotionUtil.getSadnessGain(traits);
        const amount = REPLY_SHIFT[found.need];
        return {need: found.need, by: found.rouses ? amount * gain : -amount / Math.max(gain, 1e-6)};
    },
    // How much each way of crying weighs for a pet of such a nature, as it picks one: clinging for one that depends on
    // people and keeps from other pets, confiding for one that depends on people and seeks pets out, a corner for one
    // that does neither, out loud for one that seeks company and depends on nobody; and in between for one in between.
    // No way weighs nothing, and none weighs everything.
    getCryStyleWeights: (traits: PetTraits): {[style in PetCryStyle]: number} =>
    {
        const topLevel = Math.max(1, PET_TRAIT_LEVELS - 1);
        const dependent = traits.dependence / topLevel;
        const sociable = traits.sociability / topLevel;
        const weigh = (share: number) => CRY_STYLE_BASE + CRY_STYLE_PEAK * share;
        return {
            cling: weigh(dependent * (1 - sociable)),
            confide: weigh(dependent * sociable),
            corner: weigh((1 - dependent) * (1 - sociable)),
            aloud: weigh((1 - dependent) * sociable),
        };
    },
}

export default PetEmotionUtil;
