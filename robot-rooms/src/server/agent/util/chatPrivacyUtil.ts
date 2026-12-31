import ChatReplyUtil from "./chatReplyUtil";

const WEB_ADDRESS = /https?:\/\/|www\./i;
const SPLIT_NUMBER = /(?<=\d)[\s().-]+(?=\d)/g;
const LONG_NUMBER = /\d{7,}/;
// The words people ask to have something kept by, in English and, for the word itself, in a few languages more.
const KEEP = new RegExp(String.raw`\bsecret(?!ar)|segre[dt]o|geheim|секрет|비밀|秘密|\bdon['’]?t tell (?!me\b)`
    + String.raw`|\btell (?:no ?one|nobody)\b|\bbetween (?:you and me|us)\b|\bto yourself\b`, "i");

const ChatPrivacyUtil =
{
    // Whether words hold an email address, a web address, or a long number (a phone's, a card's, a date of birth), which
    // no helper or pet remembers of anyone (see ChatMemoryUtil), or is told that someone else said (see OwnHistoryUtil).
    hasPrivateDetails: (text: string): boolean =>
    {
        return ChatReplyUtil.hasEmail(text) || WEB_ADDRESS.test(text) || LONG_NUMBER.test(text.replace(SPLIT_NUMBER, ""));
    },
    // Whether someone asks, by these words, to have what they say kept. Found here, since a model told both the words
    // and that they are a secret says "it's a secret", and then the words. It takes a "secret door" for one too, and is
    // to: a secret told is worse than a silly one kept.
    asksToKeep: (text: string): boolean =>
    {
        return KEEP.test(text);
    },
}

export default ChatPrivacyUtil;
