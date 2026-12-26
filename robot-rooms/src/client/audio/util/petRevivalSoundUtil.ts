import Vec3 from "../../../shared/math/types/vec3";
import { PET_REVIVAL_MS, PET_REVIVAL_RISE } from "../../../shared/object/util/petScrapUtil";
import AudioClipName from "../types/audioClipName";
import AudioPhrasePart from "../types/audioPhrasePart";

// How loud a pet's coming back to life is, and how far it carries, in world units: farther than all else about a pet.
export const PET_REVIVAL_VOLUME = 1;
export const PET_REVIVAL_SOUND_RANGE = 22;
// How long the choir takes to die away once the pet stands there, in seconds.
export const PET_REVIVAL_FADE_SECONDS = 0.4;

// Notes, in semitones over the D that either clip sounds as it is (the bell's an octave over the choir's). Three chords,
// each higher than the last (B flat, C, and a D that waits for its third), lead to the D major the pet stands there on.
const CHORDS = [[-9, -4, 0], [-7, -2, 2], [-5, 0, 5]];
const LAST_CHORD = [-12, -5, 0, 4, 7];
const LAST_BELLS = [...LAST_CHORD, 12, 16];
// How many times each of the three is sung, the next breath drawn before the last has died away; and how many bells are
// struck in the first, and more in each after it.
const BREATHS = 2;
const FIRST_BELLS = 3;
const MORE_BELLS = 2;
const STRUM_SECONDS = 0.03;

// What is heard as a pet comes back to life from its scrap (see PetScrapGameObject): a phrase of a choir's voice and a
// bell, each a clip played at other pitches.
const PetRevivalSoundUtil =
{
    // While it lasts (see PET_REVIVAL_MS): the choir, louder and louder, and bells climbing through each of its chords. The
    // last breath outlasts it, since the scrap may go a little late.
    composeCeremony: (): AudioPhrasePart[] =>
    {
        const chordSeconds = PET_REVIVAL_MS / 1000 / CHORDS.length;
        const parts = [play("pet/revival/bell", -12, 0, 0.5), play("pet/revival/choir", -12, 0, 0.3)];
        CHORDS.forEach((chord, i) => {
            for (let k = 0; k < BREATHS; ++k)
            {
                const at = i + k / BREATHS;
                for (const note of chord)
                    parts.push(play("pet/revival/choir", note, at * chordSeconds, 0.2 + 0.28 * at / CHORDS.length));
            }
            const bells = FIRST_BELLS + MORE_BELLS * i;
            for (let k = 0; k < bells; ++k)
            {
                const at = i + (k + 0.5) / bells;
                const note = chord[k % chord.length] + 12 * Math.floor(k / chord.length);
                parts.push(play("pet/revival/bell", note, at * chordSeconds, 0.15 + 0.16 * at / CHORDS.length));
            }
        });
        return parts;
    },
    // As the pet stands there: the chord it was all leading to, its bells strummed upward.
    composeReturn: (): AudioPhrasePart[] =>
    {
        return [...LAST_CHORD.map(note => play("pet/revival/choir", note, 0, 0.26)),
            ...LAST_BELLS.map((note, k) => play("pet/revival/bell", note, STRUM_SECONDS * k, 0.4))];
    },
    // Where both are heard from: where the scrap hangs, clear of the floor it lay on, whose block might else muffle them.
    getSource: (scrapPosition: Vec3): Vec3 =>
    {
        return {x: scrapPosition.x, y: scrapPosition.y + PET_REVIVAL_RISE, z: scrapPosition.z};
    },
}

function play(clip: AudioClipName, semitones: number, at: number, volume: number): AudioPhrasePart
{
    return {clip, at, rate: 2 ** (semitones / 12), volume};
}

export default PetRevivalSoundUtil;
