import NumUtil from "../../math/util/numUtil";
import StringUtil from "../../math/util/stringUtil";
import AddObjectSignal from "../types/addObjectSignal";
import { ChatTaskKindEnumMap } from "../types/chatTaskKind";
import { ObjectMetadataKeyEnumMap } from "../types/objectMetadataKey";
import { PetActionEnumMap } from "../types/petAction";
import { FaceExpressionEnumMap } from "../types/faceExpression";
import { PetFrightCauseEnumMap } from "../types/petFrightCause";
import PetShownState from "../types/petShownState";
import { PetSpeechToneEnumMap } from "../types/petSpeechTone";
import { PetUpsetEnumMap } from "../types/petUpset";

// The cells of a pet's battery indicator, each a third of a charge.
export const PET_BATTERY_LEVELS = 3;
// The steps of rust a pet shows, from none: one for each equal share of its health it has lost in full.
export const PET_RUST_LEVELS = 10;

// Character positions in the stored string, one base-94 character each (see StringUtil), ahead of the target's id, which
// is the rest. Never reorder: none of the head's characters is spare.
const ACTION_CHAR_INDEX = 0;
const EXPRESSION_CHAR_INDEX = 1;
const FLAGS_CHAR_INDEX = 2;
const BATTERY_CHAR_INDEX = 3;
const RUST_CHAR_INDEX = 4;
const HITS_CHAR_INDEX = 5;
const TOPIC_CHAR_INDEX = 6;
const TURN_CHAR_INDEX = 7;
const FACING_CHAR_INDEX = 8;
// A chat's place past what one character holds, its place being told in two (see PetShownState.topic).
const TOPIC_HIGH_CHAR_INDEX = 9;
const UPSET_CHAR_INDEX = 10;
const TASK_CHAR_INDEX = 11;
const HEAD_LENGTH = 12;
const MAX_RAW = 93;
const SLEEPY_FLAG = 1;
const POWERLESS_FLAG = 2;
const EXCITED_FLAG = 4;
const TONE_SHIFT = 3;
// Above how upset it is, in the same character, what put it in a fright.
const FRIGHT_CAUSE_SHIFT = 3;
// A facing is kept to this many degrees, in one character, which holds 0 for none.
export const FACING_STEP = 4;
const MAX_TARGET_ID_LENGTH = 32;

const actions = Object.values(PetActionEnumMap);
const expressions = Object.values(FaceExpressionEnumMap);
const tones = Object.values(PetSpeechToneEnumMap);
const upsets = Object.values(PetUpsetEnumMap);
const frightCauses = Object.values(PetFrightCauseEnumMap);
const tasks = Object.values(ChatTaskKindEnumMap);

// Encodes and decodes what a pet shows of itself (see PetShownState). Decoding is total, so any string is a value: by
// default a pet standing idle, its face level, charged and without rust. Only whoever plays the pet writes it.
const PetShownStateUtil =
{
    decode: (str: string): PetShownState =>
    {
        const read = (charIndex: number, fallback: number = 0) =>
            StringUtil.convertVisibleASCIIToRawNumber(str, charIndex, fallback);
        const action = read(ACTION_CHAR_INDEX);
        const expression = read(EXPRESSION_CHAR_INDEX);
        const flags = read(FLAGS_CHAR_INDEX);
        const tone = flags >> TONE_SHIFT;
        const facing = read(FACING_CHAR_INDEX);
        const upset = read(UPSET_CHAR_INDEX) & ((1 << FRIGHT_CAUSE_SHIFT) - 1);
        const frightCause = read(UPSET_CHAR_INDEX) >> FRIGHT_CAUSE_SHIFT;
        const task = read(TASK_CHAR_INDEX);
        return {
            action: actions.includes(action) ? action : PetActionEnumMap.Idle,
            expression: expressions.includes(expression) ? expression : FaceExpressionEnumMap.Neutral,
            sleepy: (flags & SLEEPY_FLAG) != 0,
            powerless: (flags & POWERLESS_FLAG) != 0,
            excited: (flags & EXCITED_FLAG) != 0,
            tone: tones.includes(tone) ? tone : PetSpeechToneEnumMap.Normal,
            batteryLevel: Math.min(PET_BATTERY_LEVELS, read(BATTERY_CHAR_INDEX, PET_BATTERY_LEVELS)),
            rust: Math.min(PET_RUST_LEVELS - 1, read(RUST_CHAR_INDEX)),
            hits: read(HITS_CHAR_INDEX),
            topic: read(TOPIC_CHAR_INDEX) + (MAX_RAW + 1) * read(TOPIC_HIGH_CHAR_INDEX),
            turn: read(TURN_CHAR_INDEX),
            facing: (facing == 0) ? undefined : (facing - 1) * FACING_STEP,
            targetId: str.slice(HEAD_LENGTH, HEAD_LENGTH + MAX_TARGET_ID_LENGTH),
            upset: upsets.includes(upset) ? upset : PetUpsetEnumMap.None,
            frightCause: frightCauses.includes(frightCause) ? frightCause : PetFrightCauseEnumMap.None,
            task: tasks.includes(task) ? task : 0,
        };
    },
    encode: (state: PetShownState): string =>
    {
        const write = (value: number, most: number = MAX_RAW) => StringUtil.convertRawNumberToVisibleASCII(
            Number.isFinite(value) ? Math.round(NumUtil.clampInRange(value, 0, most)) : 0);
        const chars: string[] = [];
        chars[ACTION_CHAR_INDEX] = write(actions.includes(state.action) ? state.action : PetActionEnumMap.Idle);
        chars[EXPRESSION_CHAR_INDEX] = write(expressions.includes(state.expression) ? state.expression
            : FaceExpressionEnumMap.Neutral);
        chars[FLAGS_CHAR_INDEX] = write((state.sleepy ? SLEEPY_FLAG : 0) | (state.powerless ? POWERLESS_FLAG : 0)
            | (state.excited ? EXCITED_FLAG : 0)
            | ((tones.includes(state.tone) ? state.tone : PetSpeechToneEnumMap.Normal) << TONE_SHIFT));
        chars[BATTERY_CHAR_INDEX] = write(state.batteryLevel, PET_BATTERY_LEVELS);
        chars[RUST_CHAR_INDEX] = write(state.rust, PET_RUST_LEVELS - 1);
        chars[HITS_CHAR_INDEX] = write(state.hits % (MAX_RAW + 1));
        const topic = Number.isFinite(state.topic) ? Math.max(0, Math.round(state.topic)) : 0;
        chars[TOPIC_CHAR_INDEX] = write(topic % (MAX_RAW + 1));
        chars[TOPIC_HIGH_CHAR_INDEX] = write(Math.floor(topic / (MAX_RAW + 1)));
        chars[TURN_CHAR_INDEX] = write(state.turn);
        chars[FACING_CHAR_INDEX] = write((state.facing == undefined || !Number.isFinite(state.facing)) ? 0
            : 1 + Math.round((((state.facing % 360) + 360) % 360) / FACING_STEP) % (360 / FACING_STEP));
        chars[UPSET_CHAR_INDEX] = write((upsets.includes(state.upset) ? state.upset : PetUpsetEnumMap.None)
            | ((frightCauses.includes(state.frightCause) ? state.frightCause : PetFrightCauseEnumMap.None)
                << FRIGHT_CAUSE_SHIFT));
        chars[TASK_CHAR_INDEX] = write(tasks.includes(state.task) ? state.task : 0);
        return chars.join("") + state.targetId.slice(0, MAX_TARGET_ID_LENGTH);
    },
    canonicalize: (str: string): string =>
    {
        return PetShownStateUtil.encode(PetShownStateUtil.decode(str));
    },
    getObjectState: (obj: AddObjectSignal): PetShownState =>
    {
        return PetShownStateUtil.decode(obj.metadata[ObjectMetadataKeyEnumMap.PetState]?.str ?? "");
    },
    // The next count of strikes, as it shows.
    countHit: (hits: number): number =>
    {
        return (hits + 1) % (MAX_RAW + 1);
    },
    // The cells a charge lights: none once it is spent, else one for each third it reaches into.
    getBatteryLevel: (energy: number): number =>
    {
        return (energy <= 0) ? 0 : Math.min(PET_BATTERY_LEVELS, Math.floor(energy * PET_BATTERY_LEVELS) + 1);
    },
    // How rusty a pet in such health looks: none while it is in its first share, and the most a living pet shows in its
    // last.
    getRust: (health: number): number =>
    {
        const sharesLeft = Math.ceil(NumUtil.clampInRange(health, 0, 1) * PET_RUST_LEVELS);
        return PET_RUST_LEVELS - Math.max(1, sharesLeft);
    },
}

export default PetShownStateUtil;
