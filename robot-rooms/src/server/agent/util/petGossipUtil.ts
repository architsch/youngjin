import PetTraits from "../../../shared/object/types/petTraits";
import OwnHistoryEntry from "../types/ownHistoryEntry";
import PetGossip from "../types/petGossip";
import SaidLine from "../types/saidLine";
import ActivityLogWordsUtil from "./activityLogWordsUtil";
import ChatPrivacyUtil from "./chatPrivacyUtil";
import RecentHistoryUtil from "./recentHistoryUtil";

// How likely a pet is to gossip as it answers someone, by how sociable it is.
export const PET_GOSSIP_CHANCE_BY_SOCIABILITY = [0.05, 0.2, 0.4];
// What a player says of themselves is news of them, unless it is this short, a question, or has the pet do something.
const MIN_WORDS = 4;
const OF_ONESELF = /\b(?:i|my|we|our)\b/i;
const QUESTION = /[?？]/;
const FOR_THE_PET = /\b(?:you|your|tell)\b/i;
// The questions that leave room for news.
const SMALL_TALK = /\bhow (?:are|r) (?:you|u)\b|\bhow['’]?s (?:it|life)\b|\bwhat['’]?s (?:up|new|going on)\b|\bany news\b/i;

// Whom each line has been passed on to, by their user's id.
const passedOnTo = new WeakMap<SaidLine, Set<string>>();

// What a pet brings up unasked, as it answers someone, of what another player said to it a little before (see
// OwnHistoryUtil): now and then, one thing at a time, and once to each. Picked here, and told with whose words it is, so
// that how often it gossips goes by its nature, and whom it names is never left to the model. Helpers tell what others
// said only when asked.
const PetGossipUtil =
{
    // The newest thing it could pass on, if what it now answers leaves room for it and by a draw of its own it gossips
    // now. others: what it has among its own of others than the user it answers (see RecentHistoryUtil.getWithOthers).
    pick: (others: OwnHistoryEntry[], traits: PetTraits, userID: string, answered: string): PetGossip | undefined =>
    {
        if (QUESTION.test(answered) && !SMALL_TALK.test(answered))
            return undefined;
        if (Math.random() >= PET_GOSSIP_CHANCE_BY_SOCIABILITY[traits.sociability])
            return undefined;
        for (const {entry, of} of [...others].reverse())
        {
            if (RecentHistoryUtil.isLine(entry) && entry.speaker == undefined && of.name.length > 0 && isNews(entry.text)
                && !passedOnTo.get(entry)?.has(userID))
            {
                return {line: entry, by: of.name};
            }
        }
        return undefined;
    },
    // As the pet is told it, after the line it answers (see HelperChatUtil.write): told among its instructions, even last
    // of them, it said none of it.
    describe: ({line, by}: PetGossip): string =>
    {
        const other = ActivityLogWordsUtil.nameOtherPlayer(by);
        const said = ActivityLogWordsUtil.quote(RecentHistoryUtil.toShown(line.text));
        return `This once you gossip, though nobody asked. A little before, ${other} said to you: ${said}. So your line has `
            + "two parts: a word or two to whoever you now answer, then that news, in your own words and by that player's "
            + `name ("${by} told me ..."). It is about ${by} alone, never about the one speaking to you. Leave it out only `
            + "if it is unkind to someone.";
    },
    // What the pet said to whoever it answered: a line of the player's it names is taken for passed on.
    noteSaid: ({line, by}: PetGossip, userID: string, said: string): void =>
    {
        if (said.toLowerCase().includes(by.toLowerCase()))
            passedOnTo.set(line, (passedOnTo.get(line) ?? new Set()).add(userID));
    },
}

function isNews(text: string): boolean
{
    return text.split(/\s+/).length >= MIN_WORDS && OF_ONESELF.test(text) && !QUESTION.test(text) && !FOR_THE_PET.test(text)
        && !ChatPrivacyUtil.asksToKeep(text);
}

export default PetGossipUtil;
