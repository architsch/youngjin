/**
 * Integration tests: what a helper or a pet writes besides its words (see ChatReplyUtil): the line for the face a pet
 * says them with, the line for how the talk changed what a pet feels, the line for what it then does and the lines for
 * what is to be remembered, as the server reads them however a model writes them, never said aloud; the same lines as a
 * talk keeps them; and what is taken out of the words themselves (an email address, the name of whoever is spoken to, a
 * tool's call a model writes by mistake, its notes on its words and its thinking aloud).
 */
import { describe, it, expect } from "vitest";
import ChatReplyUtil, { CHAT_FACE_WORDS, CHAT_FEEL_WORDS, CHAT_PET_TASKS, CHAT_PROTOCOL, CHAT_REMINDER,
    CHAT_REPLY_MAX_FEELS, CHAT_REPLY_MAX_NOTES } from "../../../src/server/agent/util/chatReplyUtil";
import ChatMemoryEdit from "../../../src/server/agent/types/chatMemoryEdit";
import ChatReplyAction from "../../../src/shared/object/types/chatReplyAction";
import { ChatTaskKindEnumMap } from "../../../src/shared/object/types/chatTaskKind";
import { FaceExpression } from "../../../src/shared/object/types/faceExpression";
import { PetEmotionShift, PetEmotionShiftEnumMap } from "../../../src/shared/object/types/petEmotionShift";

const K = ChatTaskKindEnumMap;
const WORDS_ALONE = {speech: "Okay!", feels: [], action: undefined, edits: []};
// What a reply with nothing to do and nothing to remember ends with.
const NO_MARKS = ChatReplyUtil.writeMarks({face: undefined, feels: [], action: undefined, edits: []});
const [HAPPY, SAD] = ["HAPPY", "SAD"].map(word => CHAT_FACE_WORDS[word]);
const FEEL_WORDS = Object.keys(CHAT_FEEL_WORDS);
const FEELS = Object.values(CHAT_FEEL_WORDS);

const actionOf = (line: string): ChatReplyAction | undefined => ChatReplyUtil.parse(`Okay!\n${line}`).action;
const editsOf = (...lines: string[]): ChatMemoryEdit[] => ChatReplyUtil.parse(["Okay!", ...lines].join("\n")).edits;
// A pet's: a helper has none.
const faceOf = (...lines: string[]): FaceExpression | undefined =>
    ChatReplyUtil.parse(["Okay!", ...lines].join("\n"), true).face;
const feelsOf = (...lines: string[]): PetEmotionShift[] => ChatReplyUtil.parse(["Okay!", ...lines].join("\n"), true).feels;
// As many of them as one reply is read for, the first written first.
const held = (feels: PetEmotionShift[]): PetEmotionShift[] => feels.slice(0, CHAT_REPLY_MAX_FEELS);

describe("what a helper or a pet writes besides its words", () => {
    it("is read in its parts: the words, the face a pet says them with, how the talk changed what it feels, what it then "
        + "does, and what is to be remembered", () => {
        expect(ChatReplyUtil.parse("Sure, come along!\nFACE HAPPY\nFEEL CHEERED\nDO LEAD 3 | Here we are.\n"
            + "NOTE G+ Likes old maps\nNOTE Y2 Drives a bus now", true)).toEqual({
            speech: "Sure, come along!",
            face: HAPPY,
            feels: held([CHAT_FEEL_WORDS.CHEERED]),
            action: {kind: K.Lead, index: 3, remark: "Here we are."},
            edits: [{scope: "general", line: undefined, text: "Likes old maps"},
                {scope: "target", line: 2, text: "Drives a bus now"}],
        });
        expect(ChatReplyUtil.parse("Hello there!")).toEqual({speech: "Hello there!", feels: [], action: undefined,
            edits: []});
        // Words on several lines are one bubble's.
        expect(ChatReplyUtil.parse(`Hello there!\n\n  How are you?\r\n${NO_MARKS}`)).toEqual({
            speech: "Hello there! How are you?", feels: [], action: undefined, edits: []});
        // The lines alone are no words at all.
        expect(ChatReplyUtil.parse("DO HOP\nNOTE G+ Likes frogs").speech).toBe("");
    });

    it("reads each thing to do by its word, with the number of what it is about and the words for it", () => {
        expect(actionOf("DO FOLLOW")).toEqual({kind: K.Follow, index: undefined, remark: ""});
        expect(actionOf("DO FOLLOW | I must go and charge now.")).toEqual({kind: K.Follow, index: undefined,
            remark: "I must go and charge now."});
        expect(actionOf("DO AWAY")).toEqual({kind: K.Avoid, index: undefined, remark: ""});
        expect(actionOf("DO HOP")).toEqual({kind: K.Hop, index: undefined, remark: ""});
        expect(actionOf("DO RUN")).toEqual({kind: K.RunAbout, index: undefined, remark: ""});
        expect(actionOf("DO STOP")).toEqual({kind: K.Stop, index: undefined, remark: ""});
        expect(actionOf("DO GO 3")).toEqual({kind: K.Go, index: 3, remark: ""});
        expect(actionOf("DO JOIN 12 | Hello, Husky!")).toEqual({kind: K.Join, index: 12, remark: "Hello, Husky!"});
        // As a model may write them.
        expect(actionOf("DO: GO #3")).toEqual({kind: K.Go, index: 3, remark: ""});
        expect(actionOf("DO GO: 3 (the purple lamp)")).toEqual({kind: K.Go, index: 3, remark: ""});
        expect(actionOf("DO LEAD 2 to the painting |Here it is!  ")).toEqual({kind: K.Lead, index: 2,
            remark: "Here it is!"});
        // One at most: the first.
        expect(actionOf("DO HOP\nDO RUN")).toEqual({kind: K.Hop, index: undefined, remark: ""});
        // A pet's alone: written by a helper, it is nothing to do, and no words.
        expect(ChatReplyUtil.parse("Okay!\nDO HUG | Squeeze!", true).action).toEqual({kind: K.Hug, index: undefined,
            remark: "Squeeze!"});
        expect(ChatReplyUtil.parse("Okay!\nDO HUG | Squeeze!")).toEqual(WORDS_ALONE);
    });

    it("reads each of a pet's faces by its word, in either case, the first it can of several, beside what it then does, "
        + "and leaves out a helper's", () => {
        for (const [word, face] of Object.entries(CHAT_FACE_WORDS))
        {
            expect(faceOf(`FACE ${word}`), word).toBe(face);
            expect(faceOf(`FACE: ${word.toLowerCase()}`), word).toBe(face);
            expect(ChatReplyUtil.parse(`Okay!\nFACE ${word}`), word).toEqual(WORDS_ALONE);
            expect(ChatReplyUtil.parse(`Okay! FACE: ${word}`), word).toEqual(WORDS_ALONE);
        }
        expect(faceOf("FACE HAPPY", "FACE SAD")).toBe(HAPPY);
        expect(faceOf("FACE GRUMPY", "FACE SAD")).toBe(SAD);
        expect(faceOf()).toBeUndefined();
        const both = ChatReplyUtil.parse("Yay, let's go!\nFACE HAPPY\nDO HOP", true);
        expect([both.face, both.action?.kind]).toEqual([HAPPY, K.Hop]);
    });

    it("reads how a talk changed what a pet feels by the word for each change, in either case, each once and in the "
        + "order written, no more of them than a reply is read for, beside its face and what it then does, and leaves "
        + "out a helper's", () => {
        // Each word is the name of the change it tells of, and every change has its word.
        expect(CHAT_FEEL_WORDS).toEqual(Object.fromEntries(Object.entries(PetEmotionShiftEnumMap)
            .map(([name, feel]) => [name.toUpperCase(), feel])));
        for (const [word, feel] of Object.entries(CHAT_FEEL_WORDS))
        {
            for (const line of [`FEEL ${word}`, `FEEL: ${word.toLowerCase()}`, `FEELS ${word}`, `**FEEL ${word}**`])
                expect(feelsOf(line), line).toEqual(held([feel]));
            // After the words, on their line.
            expect(ChatReplyUtil.parse(`+Okay! FEEL ${word}\nNOTE none`, true), word).toEqual({...WORDS_ALONE,
                speech: "+Okay!", feels: held([feel])});
            expect(ChatReplyUtil.parse(`Okay!\nFEEL ${word}`), word).toEqual(WORDS_ALONE);
            expect(ChatReplyUtil.parse(`Okay! FEEL: ${word}`), word).toEqual(WORDS_ALONE);
        }
        // Several, on one line or on lines of their own.
        const backwards = [...FEEL_WORDS].reverse();
        expect(feelsOf(`FEEL ${FEEL_WORDS.join(" ")}`)).toEqual(held(FEELS));
        expect(feelsOf(`FEEL ${backwards.join(", ")}`)).toEqual(held([...FEELS].reverse()));
        expect(feelsOf(...FEEL_WORDS.map(word => `FEEL ${word}`))).toEqual(held(FEELS));
        expect(feelsOf(`FEEL ${FEEL_WORDS[0]} ${FEEL_WORDS[0]} and ${FEEL_WORDS[1]}`)).toEqual(held(FEELS.slice(0, 2)));
        // A word that is none of them is left out, and takes the place of none.
        expect(feelsOf(`FEEL GRUMPY ${FEEL_WORDS[1]} PEEVED ${FEEL_WORDS[0]}`)).toEqual(held([FEELS[1], FEELS[0]]));
        expect(feelsOf()).toEqual([]);
        const all = ChatReplyUtil.parse(`Boo!\nFACE SAD\nFEEL ${FEEL_WORDS[0]}\nDO AWAY`, true);
        expect([all.face, all.feels, all.action?.kind]).toEqual([SAD, held([FEELS[0]]), K.Avoid]);
    });

    it("reads each thing to remember by its mark: a new line, a line put anew by its number, or one forgotten", () => {
        expect(editsOf("NOTE G+ Likes old maps")).toEqual([{scope: "general", line: undefined, text: "Likes old maps"}]);
        expect(editsOf("NOTE Y+ Promised to come back")).toEqual([{scope: "target", line: undefined,
            text: "Promised to come back"}]);
        expect(editsOf("NOTE G1 Likes maps of all kinds")).toEqual([{scope: "general", line: 1,
            text: "Likes maps of all kinds"}]);
        expect(editsOf("NOTE Y3 -")).toEqual([{scope: "target", line: 3, text: ""}]);
        for (const removal of ["NOTE Y3 —", "NOTE Y3 remove", "NOTE Y3 Deleted", "NOTE Y3 none", "NOTE Y3"])
            expect(editsOf(removal), removal).toEqual([{scope: "target", line: 3, text: ""}]);
        // As a model may write them: a colon, the plural, the plus sign left out, or a minus sign before what is unkind.
        const loose: [string, ChatMemoryEdit][] = [
            ["NOTE: G+ Likes frogs", {scope: "general", line: undefined, text: "Likes frogs"}],
            ["NOTES Y + Works as a baker", {scope: "target", line: undefined, text: "Works as a baker"}],
            ["NOTE G Likes rain", {scope: "general", line: undefined, text: "Likes rain"}],
            ["NOTE G: Dislikes noise", {scope: "general", line: undefined, text: "Dislikes noise"}],
            ["NOTE Y- Called me a tin can", {scope: "target", line: undefined, text: "Called me a tin can"}],
            ["NOTE Y − Was rude to me", {scope: "target", line: undefined, text: "Was rude to me"}],
        ];
        for (const [line, edit] of loose)
            expect(editsOf(line), line).toEqual([edit]);
        // A new line with no words is none, and so is line 0.
        for (const line of ["NOTE G+", "NOTE Y+ -", "NOTE Y -", "NOTE G0 Likes frogs"])
            expect(editsOf(line), line).toEqual([]);
    });

    it("never says a line begun as any kind, whether it can be read or not", () => {
        for (const line of ["DO none", "DO: nothing", "DO DANCE", "DO", "DO GO", NO_MARKS, "NOTE: nothing new", "NOTES",
            "NOTE Likes frogs", "NOTE X+ Likes frogs", "FACE none", "FACE: GRUMPY", "FACE", "FACE :)", "FEEL none",
            "FEEL: GRUMPY", "FEEL", "FEELS nothing much", "FEEL :("])
        {
            for (const isPet of [false, true])
            {
                const read = ChatReplyUtil.parse(`Okay!\n${line}`, isPet);
                expect(read.speech, line).toBe("Okay!");
                expect(read.edits, line).toEqual([]);
                expect(read.face, line).toBeUndefined();
                expect(read.feels, line).toEqual([]);
            }
        }
        // A thing to do that names nothing is still read: whether it needs a number is for what makes a task of it.
        expect(actionOf("DO GO")).toEqual({kind: K.Go, index: undefined, remark: ""});
        expect(actionOf("DO none")).toBeUndefined();
        // Words that only begin alike are words, and so is a FEEL amid them that none of its own words follows.
        for (const words of ["Do you like notes? NOTEBOOKS are my thing. DOnuts too. Faces? FACEBOOK?",
            "=I FEEL GREAT today. FEELINGS are odd! Do you FEEL IT TOO?"])
        {
            for (const isPet of [false, true])
                expect(ChatReplyUtil.parse(words, isPet), words).toEqual({...WORDS_ALONE, speech: words});
        }
    });

    it("never says a tool's call, as a model now and then writes one, nor any line inside it, and reads the rest", () => {
        expect(ChatReplyUtil.parse(`It opened on Aug 8. <invoke name="none"></invoke>\n${NO_MARKS}`)).toEqual({
            speech: "It opened on Aug 8.", feels: [], action: undefined, edits: []});
        expect(ChatReplyUtil.parse("Sure, come along!\n<function_calls>\n<invoke name=\"follow\">\n"
            + "<parameter name=\"who\">Sam</parameter>\n</invoke>\n</function_calls>\nFACE HAPPY\nNOTE G+ Likes walks", true))
            .toEqual({speech: "Sure, come along!", face: HAPPY, feels: [], action: undefined,
                edits: [{scope: "general", line: undefined, text: "Likes walks"}]});
        // A tag of one alone, or left open where the reply was cut short.
        expect(ChatReplyUtil.parse("Okay! <invoke name=\"none\"/>").speech).toBe("Okay!");
        expect(ChatReplyUtil.parse("Okay!\n</invoke>\n<invoke name=\"hop\">").speech).toBe("Okay!");
        // The words' own markup stays.
        const marked = `Try <control name="addPet"/>, or <link href="https://thingspool.net">read it</link>.`;
        expect(ChatReplyUtil.parse(marked).speech).toBe(marked);
    });

    it("never says a model's note on its words, a label before them or their length after them or on a line of its "
        + "own, but the words it meant, out of the quotes it then puts them in, with a pet's sign", () => {
        const meant = "-Fine, but I lead. Keep up, slowpoke!";
        // As one pet wrote it, and as a model writes such notes otherwise.
        for (const written of [`-Line: "${meant}" count: about 37 chars.`, `Line: "${meant}" count: about 37 chars.`,
            `${meant} (37 chars)`, `${meant} [37 characters]`, `${meant} — 37 chars`, `"${meant}" (~37 chars, under 60)`,
            `**Line:** "${meant}"`, `Line:\n${meant}\n(37 chars)`, `${meant}\nCharacter count: 37`])
        {
            expect(ChatReplyUtil.parse(`${written}\nFACE ANGRY\nDO LEAD 4`, true), written).toEqual({speech: meant,
                face: CHAT_FACE_WORDS.ANGRY, feels: [], action: {kind: K.Lead, index: 4, remark: ""}, edits: []});
        }
        // The sign before the label, where the words in quotes have none; a helper's words, which have none; and what it
        // says on getting where it goes.
        expect(ChatReplyUtil.parse(`+Line: "Hi there!" (9 chars)`, true).speech).toBe("+Hi there!");
        expect(ChatReplyUtil.parse("Reply: Hello there!\nLength: 12 characters").speech).toBe("Hello there!");
        expect(actionOf("DO LEAD 3 | Here we are! (12 chars)")?.remark).toBe("Here we are!");
        // A note alone is no words.
        expect(ChatReplyUtil.parse(`(37 chars)\n${NO_MARKS}`, true).speech).toBe("");
        // Words that only look alike are words.
        for (const kept of [`+My owner says "hi" to everyone!`, "=Line up behind me, everyone!",
            "A tweet once held 140 characters.", "My name has 3 letters (R, e, x).", `"Hello!" is my favorite word.`,
            "-I count: one, two, three!"])
        {
            expect(ChatReplyUtil.parse(kept, true).speech, kept).toBe(kept);
        }
    });

    it("never says a line in which a model thinks aloud about whoever it answers, in the talk's own terms, which no "
        + "character uses", () => {
        // As one pet wrote it, which left it no words.
        expect(ChatReplyUtil.parse(`=The user (Bob? no — the speaker is "someone else", i.e. not my owner)\n${NO_MARKS}`,
            true).speech).toBe("");
        expect(ChatReplyUtil.parse("The speaker is new here.\n+Hi! Nice to meet you.", true).speech)
            .toBe("+Hi! Nice to meet you.");
        expect(ChatReplyUtil.parse("Welcome to the hub!\nThe user seems lost, so I'll show the way.").speech)
            .toBe("Welcome to the hub!");
        expect(actionOf("DO LEAD 3 | The user should like this.")?.remark).toBe("");
        // People in general are words.
        expect(ChatReplyUtil.parse("The users of this room build a lot.").speech).toBe("The users of this room build a lot.");
    });

    it("reads a line written after the words on their own line, or dressed as a list or in emphasis", () => {
        expect(ChatReplyUtil.parse(`Sure thing! FACE HAPPY FEEL ${FEEL_WORDS[0]} DO FOLLOW NOTE Y+ Asked me along`, true))
            .toEqual({speech: "Sure thing!", face: HAPPY, feels: held([FEELS[0]]),
                action: {kind: K.Follow, index: undefined, remark: ""},
                edits: [{scope: "target", line: undefined, text: "Asked me along"}]});
        expect(faceOf("**FACE SAD**")).toBe(SAD);
        expect(ChatReplyUtil.parse(`I like it here! ${NO_MARKS}`)).toEqual({speech: "I like it here!", feels: [],
            action: undefined, edits: []});
        expect(ChatReplyUtil.parse("Okay!\n- NOTE G+ Likes frogs\n* **NOTE Y1 Works nights**\n`DO HOP`\n> NOTE G2 -"))
            .toEqual({speech: "Okay!", feels: [], action: {kind: K.Hop, index: undefined, remark: ""}, edits: [
                {scope: "general", line: undefined, text: "Likes frogs"},
                {scope: "target", line: 1, text: "Works nights"},
                {scope: "general", line: 2, text: ""}]});
    });

    it("reads no more things to remember from one reply than it may hold", () => {
        const lines = Array.from({length: CHAT_REPLY_MAX_NOTES + 2}, (_, index) => `NOTE G+ Likes thing ${index}`);
        expect(editsOf(...lines)).toEqual(lines.slice(0, CHAT_REPLY_MAX_NOTES).map((_, index) =>
            ({scope: "general", line: undefined, text: `Likes thing ${index}`})));
    });

    it("takes the first line that opens with a sign for a pet's words, which open with one, and all its lines otherwise",
        () => {
        const written = "Let me think about that.\n+Yes, I like frogs!\n-No, wait.\nNOTE G+ Likes frogs";
        expect(ChatReplyUtil.parse(written, true).speech).toBe("+Yes, I like frogs!");
        expect(ChatReplyUtil.parse(written).speech).toBe("Let me think about that. +Yes, I like frogs! -No, wait.");
        // With no signed line, what it wrote is its words all the same.
        expect(ChatReplyUtil.parse("Yes, I like frogs!\nSo much.", true).speech).toBe("Yes, I like frogs! So much.");
        expect(ChatReplyUtil.parse(written, true).edits).toEqual([{scope: "general", line: undefined, text: "Likes frogs"}]);
    });

    it("writes the lines of a reply as it reads them, for a talk to keep, with a line even for nothing to remember", () => {
        const faces: (FaceExpression | undefined)[] = [undefined, ...Object.values(CHAT_FACE_WORDS)];
        const actions: (ChatReplyAction | undefined)[] = [undefined,
            ...Object.values(K).map(kind => ({kind, index: undefined, remark: ""})),
            ...Object.values(K).map(kind => ({kind, index: 2, remark: "Here we are. Look!"}))];
        const edits: ChatMemoryEdit[][] = [[],
            [{scope: "general", line: undefined, text: "Likes old maps"}],
            [{scope: "target", line: 2, text: ""}, {scope: "general", line: 1, text: "Likes maps of all kinds"},
                {scope: "target", line: undefined, text: "Promised to come back"}]];
        // None, each alone, and as many as a reply is read for, from each on.
        const felt: PetEmotionShift[][] = [[], ...FEELS.map(feel => held([feel])),
            ...FEELS.map((_, first) => held([...FEELS.slice(first), ...FEELS.slice(0, first)]))];
        for (const face of faces)
        {
            for (const action of actions)
            {
                for (const noted of edits)
                {
                    // (Each of the changes with a face, a thing to do and things to remember in turn.)
                    const feels = felt[(faces.indexOf(face) + actions.indexOf(action) + edits.indexOf(noted)) % felt.length];
                    const marks = ChatReplyUtil.writeMarks({face, feels, action, edits: noted});
                    expect(ChatReplyUtil.parse(`Okay!\n${marks}`, true), marks).toEqual({speech: "Okay!", face, feels,
                        action, edits: noted});
                }
            }
        }
        for (const feels of felt)
        {
            const marks = ChatReplyUtil.writeMarks({face: undefined, feels, action: undefined, edits: []});
            expect(ChatReplyUtil.parse(`Okay!\n${marks}`, true), marks).toEqual({...WORDS_ALONE, feels});
        }
        expect(NO_MARKS.length).toBeGreaterThan(0);
        expect(ChatReplyUtil.parse(NO_MARKS)).toEqual({speech: "", face: undefined, feels: [], action: undefined,
            edits: []});
        // Kept without an email address that slipped into one.
        expect(ChatReplyUtil.writeMarks({face: undefined, feels: [], action: undefined,
            edits: [{scope: "target", line: undefined, text: "Writes from sam@example.com"}]})).not.toContain("example.com");
    });

    it.each(["helper", "pet"] as const)("is told to a %s with an example of every thing it can do and of every kind of "
        + "thing to remember, and to a pet of every change in what it feels, each of which reads as what it shows",
        speaker => {
        const isPet = speaker == "pet";
        // Each example on a line of its own, indented, with what it means after a gap.
        const examples = CHAT_PROTOCOL[speaker].split("\n").filter(line => /^ {2}(?:FACE|FEEL|DO|NOTE) /.test(line))
            .map(line => line.trim().split(/\s{2,}/)[0]);
        const read = examples.map(example => ChatReplyUtil.parse(example, isPet));
        expect(read.map(reply => reply.speech)).toEqual(examples.map(() => ""));
        expect(read.some(reply => reply.face != undefined)).toBe(isPet);
        // A pet's alone: each change by its own word, once.
        expect(examples.filter(example => example.startsWith("FEEL ")).sort())
            .toEqual(isPet ? FEEL_WORDS.map(word => `FEEL ${word}`).sort() : []);
        expect(read.flatMap(reply => reply.feels).sort()).toEqual(isPet ? FEELS.flatMap(feel => held([feel])).sort() : []);

        const shownKinds = read.map(reply => reply.action?.kind).filter(kind => kind != undefined);
        expect([...new Set(shownKinds)].sort())
            .toEqual(Object.values(K).filter(kind => isPet || !CHAT_PET_TASKS.includes(kind)).sort());
        // What it says on getting somewhere, too.
        expect(read.some(reply => (reply.action?.remark ?? "").length > 0)).toBe(true);

        const noted = read.flatMap(reply => reply.edits);
        expect(noted.some(edit => edit.scope == "general" && edit.line == undefined)).toBe(true);
        expect(noted.some(edit => edit.scope == "target" && edit.line == undefined)).toBe(true);
        expect(noted.some(edit => edit.line != undefined && edit.text.length > 0)).toBe(true);
        expect(noted.some(edit => edit.line != undefined && edit.text.length == 0)).toBe(true);
        // And the line for nothing to remember, as a talk keeps it, which it is reminded of last.
        expect(examples).toContain(NO_MARKS);
        expect(CHAT_REMINDER[speaker]).toContain(NO_MARKS);
    });

    it("tells a pet of the face it says its words with, by every face's word, and of how a talk changes what it feels, "
        + "and a helper, which has neither, nothing of either", () => {
        for (const word of Object.keys(CHAT_FACE_WORDS))
            expect(CHAT_PROTOCOL.pet, word).toMatch(new RegExp(`\\b${word}\\b`));
        expect(CHAT_REMINDER.pet).toContain("FACE");
        expect(CHAT_REMINDER.pet).toContain("FEEL");
        for (const told of [CHAT_PROTOCOL.helper, CHAT_REMINDER.helper])
        {
            expect(told).not.toMatch(/\bfaces?\b|\bscreen\b/i);
            expect(told).not.toMatch(/\bFEEL\b/);
        }
    });

    it.skipIf(CHAT_REPLY_MAX_FEELS < 1)("tells a pet how many changes in what it feels one reply is read for, with a line "
        + "of several that is read whole, and written for a talk to keep just as it is shown", () => {
        expect(CHAT_PROTOCOL.pet).toContain(`At most ${CHAT_REPLY_MAX_FEELS} of them`);
        const several = /: (FEEL(?: [A-Z]+)+)\./.exec(CHAT_PROTOCOL.pet)![1];
        const {feels} = ChatReplyUtil.parse(several, true);
        expect(feels).toHaveLength(several.split(" ").length - 1);
        expect(ChatReplyUtil.writeMarks({face: undefined, feels, action: undefined, edits: []}).split("\n"))
            .toContain(several);
    });

    it("takes the name of whoever is spoken to out of the words where they are called by it, and leaves it where it is "
        + "spoken of", () => {
        const without = ChatReplyUtil.withoutCalling;
        expect(without("Sure, Sam!", "Sam")).toBe("Sure!");
        expect(without("Hello, Sam. Nice day, Sam, isn't it?", "Sam")).toBe("Hello. Nice day, isn't it?");
        expect(without("Good to see you,  Sam", "Sam")).toBe("Good to see you");
        expect(without("Sam, come and see!", "Sam")).toBe("Come and see!");
        expect(without("Sam! Over here!", "Sam")).toBe("Over here!");
        // Called with no comma, right after a greeting.
        expect(without("Hi Sam! I can help.", "Sam")).toBe("Hi! I can help.");
        expect(without("Oh, hello again Sam.", "Sam")).toBe("Oh, hello again.");
        expect(without("Thank you Sam, that helps.", "Sam")).toBe("Thank you, that helps.");
        // Spoken of, not called.
        expect(without("Your name is Sam.", "Sam")).toBe("Your name is Sam.");
        expect(without("Sam is a fine name.", "Sam")).toBe("Sam is a fine name.");
        expect(without("I will call you Sam!", "Sam")).toBe("I will call you Sam!");
        // Part of another word.
        expect(without("Hello, Samuel!", "Sam")).toBe("Hello, Samuel!");
        expect(without("Samuel, hello!", "Sam")).toBe("Samuel, hello!");
        // A name with signs in it, and no name at all.
        expect(without("Hi, C++ (dev)!", "C++ (dev)")).toBe("Hi!");
        expect(without("Hello, Sam!", "")).toBe("Hello, Sam!");
        expect(without("Hello, Sam!", "  ")).toBe("Hello, Sam!");
    });

    it("says no email address aloud, and knows one when it sees it", () => {
        const said = ChatReplyUtil.withoutEmails("Write to sam.lee+robots@mail.example.org today, or to bo@example.com.");
        expect(said).toMatch(/^Write to .+ today, or to .+\.$/);
        expect(said).not.toContain("@");
        expect(said).not.toContain("example");
        expect(ChatReplyUtil.withoutEmails("No address here.")).toBe("No address here.");
        expect(ChatReplyUtil.hasEmail("It is sam@example.com, I think")).toBe(true);
        expect(ChatReplyUtil.hasEmail("Meet me @ noon. Or at 3.30pm")).toBe(false);
    });
});
