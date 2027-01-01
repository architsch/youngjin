/** What helpers and pets remember of each user from one talk to the next (see ChatMemoryUtil). */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import ChatMemoryUtil, { CHAT_MEMORY_GENERAL_KEY, CHAT_MEMORY_MAX_GENERAL_LINES, CHAT_MEMORY_MAX_TARGET_LINES,
    CHAT_MEMORY_MAX_TARGETS } from "../../../src/server/agent/util/chatMemoryUtil";
import ChatVisitorUtil from "../../../src/server/agent/util/chatVisitorUtil";
import PlayerLookUtil from "../../../src/server/agent/util/playerLookUtil";
import ChatMemoryEdit from "../../../src/server/agent/types/chatMemoryEdit";
import ChatMemoryView from "../../../src/server/agent/types/chatMemoryView";
import DBChatMemoryUtil from "../../../src/server/db/util/dbChatMemoryUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import { HELPER_TOLD_EMAIL } from "../../../src/server/system/serverConstants";
import { DAY_IN_MS } from "../../../src/shared/system/sharedConstants";
import { UserTypeEnumMap } from "../../../src/shared/user/types/userType";

const HUB_ID = "hubAAAAAAAAAAAAAAAAA";
// Two helpers of the hub, by the keys their lines are kept under (see HelperAgentUtil).
const MIRA = `${HUB_ID}/npcMira`;
const BO = `${HUB_ID}/npcBo`;
// Noon (UTC) of some day, so that an hour more is the same day.
const NOON = Date.UTC(2026, 5, 15, 12);
const TODAY = Math.floor(NOON / DAY_IN_MS);

const add = (scope: ChatMemoryEdit["scope"], text: string): ChatMemoryEdit => ({scope, line: undefined, text});
const put = (scope: ChatMemoryEdit["scope"], line: number, text: string): ChatMemoryEdit => ({scope, line, text});

// The lines a reply is told under a mark, in the order of their numbers, which run from 1.
function linesOf(view: ChatMemoryView, mark: "G" | "Y"): string[]
{
    const lines = view.text.split("\n").map(line => new RegExp(`^${mark}(\\d+) (.*)$`).exec(line))
        .filter((match): match is RegExpExecArray => match != undefined);
    expect(lines.map(match => Number(match[1]))).toEqual(lines.map((_, index) => index + 1));
    return lines.map(match => match[2]);
}

function told(userID: string, targetKey: string, now: number): Promise<ChatMemoryView>
{
    return ChatMemoryUtil.open(userID, targetKey, now, true);
}

// One reply to a user by the helper or pet of a key: what it is told, and then the changes it asks for, saved.
async function reply(userID: string, targetKey: string, now: number, ...edits: ChatMemoryEdit[]): Promise<ChatMemoryView>
{
    const view = await told(userID, targetKey, now);
    ChatMemoryUtil.apply(view, edits, now);
    await DBUserWriteQueueUtil.settle(userID);
    return view;
}

function stored(userID: string): {[key: string]: string}
{
    return harness.getStoredChatMemory(userID) ?? {};
}

async function connect(userName: string, userType: number = UserTypeEnumMap.Member,
    playerMetadata: {[key: string]: string} = {}): Promise<ConnectedUser>
{
    const person = harness.connectUser({id: `id-${userName}`, userName, userType, playerMetadata,
        email: (userType == UserTypeEnumMap.Guest) ? "" : `${userName.toLowerCase()}@example.com`});
    await harness.joinRoom(person, HUB_ID);
    return person;
}

describe("chat memory", () => {
    let alice: ConnectedUser;

    beforeEach(async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "log").mockImplementation(() => {});
        harness.reset();
        harness.seedHub(HUB_ID, 1);
        alice = await connect("Alice");
        vi.mocked(DBChatMemoryUtil.load).mockClear();
        vi.mocked(DBChatMemoryUtil.save).mockClear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("of what a user said", () => {
        it("tells a reply what earlier ones asked to have remembered, each line by its mark and number: what every "
            + "helper and pet shares, and what the one that answers keeps of its own", async () => {
            const first = await reply(alice.user.id, MIRA, NOON, add("general", "Loves jazz"), add("target", "Drives a bus"));
            expect(first.loaded).toBe(true);
            expect(linesOf(first, "G")).toEqual([]);
            expect(linesOf(first, "Y")).toEqual([]);

            const second = await reply(alice.user.id, MIRA, NOON + 1000, add("general", "Dislikes crowds"),
                add("target", "Has a cat named Miso"));
            expect(linesOf(second, "G")).toEqual(["Loves jazz"]);
            expect(linesOf(second, "Y")).toEqual(["Drives a bus"]);

            const third = await told(alice.user.id, MIRA, NOON + 2000);
            expect(linesOf(third, "G")).toEqual(["Loves jazz", "Dislikes crowds"]);
            expect(linesOf(third, "Y")).toEqual(["Drives a bus", "Has a cat named Miso"]);

            // Another helper is told what all share and nothing of what Mira keeps; and of another user, nothing.
            const byBo = await told(alice.user.id, BO, NOON + 3000);
            expect(linesOf(byBo, "G")).toEqual(["Loves jazz", "Dislikes crowds"]);
            expect(linesOf(byBo, "Y")).toEqual([]);
            const bob = await connect("Bob");
            const ofBob = await told(bob.user.id, MIRA, NOON + 3000);
            expect(linesOf(ofBob, "G")).toEqual([]);
            expect(linesOf(ofBob, "Y")).toEqual([]);
        });

        it("keeps them in the user's row, one text for what all share and one for each helper or pet, which opens "
            + "with the days they have talked; a server that holds nothing reads them back as they were", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "Loves jazz"), add("general", "Dislikes crowds"),
                add("target", "Drives a bus"));
            // A talk with nothing to remember is still a day they talked.
            await reply(alice.user.id, BO, NOON);
            expect(stored(alice.user.id)).toEqual({
                [CHAT_MEMORY_GENERAL_KEY]: "Loves jazz\nDislikes crowds",
                [MIRA]: `#1 ${TODAY} ${TODAY}\nDrives a bus`,
                [BO]: `#1 ${TODAY} ${TODAY}`,
            });

            ChatMemoryUtil.reset();
            const again = await told(alice.user.id, MIRA, NOON + 1000);
            expect(linesOf(again, "G")).toEqual(["Loves jazz", "Dislikes crowds"]);
            expect(linesOf(again, "Y")).toEqual(["Drives a bus"]);
        });

        // A scene of three shared lines and two of a helper's own.
        it.skipIf(CHAT_MEMORY_MAX_GENERAL_LINES < 3 || CHAT_MEMORY_MAX_TARGET_LINES < 2)(
            "puts a line anew or forgets it by the number the reply was shown it under, and adds one written under a "
            + "number past the last", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "Loves jazz"), add("general", "Dislikes crowds"),
                add("target", "Drives a bus"), add("target", "Has a cat"));
            await reply(alice.user.id, MIRA, NOON + 1000, put("general", 1, "Used to love jazz, now into funk"),
                put("target", 2, ""), put("general", 3, "Likes old maps"));
            const view = await told(alice.user.id, MIRA, NOON + 2000);
            expect(linesOf(view, "G")).toEqual(["Used to love jazz, now into funk", "Dislikes crowds", "Likes old maps"]);
            expect(linesOf(view, "Y")).toEqual(["Drives a bus"]);
            expect(stored(alice.user.id)).toEqual({
                [CHAT_MEMORY_GENERAL_KEY]: "Used to love jazz, now into funk\nDislikes crowds\nLikes old maps",
                [MIRA]: `#1 ${TODAY} ${TODAY}\nDrives a bus`,
            });
            // Forgetting a line there never was changes nothing.
            await reply(alice.user.id, MIRA, NOON + 3000, put("target", 5, ""));
            expect(linesOf(await told(alice.user.id, MIRA, NOON + 4000), "Y")).toEqual(["Drives a bus"]);
        });

        it("keeps no more lines of either kind than it may, the newest taking the place of the oldest", async () => {
            const shared = Array.from({length: CHAT_MEMORY_MAX_GENERAL_LINES + 2}, (_, index) => `Likes thing ${index}`);
            const own = Array.from({length: CHAT_MEMORY_MAX_TARGET_LINES + 2}, (_, index) => `Told me of trip ${index}`);
            await reply(alice.user.id, MIRA, NOON, ...shared.map(text => add("general", text)),
                ...own.map(text => add("target", text)));
            const full = await told(alice.user.id, MIRA, NOON + 1000);
            expect(linesOf(full, "G")).toEqual(shared.slice(-CHAT_MEMORY_MAX_GENERAL_LINES));
            expect(linesOf(full, "Y")).toEqual(own.slice(-CHAT_MEMORY_MAX_TARGET_LINES));

            await reply(alice.user.id, MIRA, NOON + 2000, add("general", "Loves jazz"), add("target", "Drives a bus"));
            const after = await told(alice.user.id, MIRA, NOON + 3000);
            expect(linesOf(after, "G")).toEqual([...shared, "Loves jazz"].slice(-CHAT_MEMORY_MAX_GENERAL_LINES));
            expect(linesOf(after, "Y")).toEqual([...own, "Drives a bus"].slice(-CHAT_MEMORY_MAX_TARGET_LINES));
            // As the row keeps them, and a server that holds nothing reads them.
            ChatMemoryUtil.reset();
            const read = await told(alice.user.id, MIRA, NOON + 4000);
            expect(linesOf(read, "G")).toEqual(linesOf(after, "G"));
            expect(linesOf(read, "Y")).toEqual(linesOf(after, "Y"));
        });

        // A scene of a pet, two helpers and at least one more.
        it.skipIf(CHAT_MEMORY_MAX_TARGETS < 4)("once full, forgets first a helper that noted nothing, then the one of longest "
            + "ago, and the user's own pet last", async () => {
            const noted = add("target", "Drives a bus");
            const pet = ChatMemoryUtil.getPetKey(alice.user.id, "petRex");
            const others = Array.from({length: CHAT_MEMORY_MAX_TARGETS - 3}, (_, index) => `${HUB_ID}/npcOther${index}`);
            await reply(alice.user.id, pet, NOON);
            await reply(alice.user.id, MIRA, NOON + DAY_IN_MS, noted);
            await reply(alice.user.id, BO, NOON + 2 * DAY_IN_MS);
            for (const other of others)
                await reply(alice.user.id, other, NOON + 3 * DAY_IN_MS, noted);
            const kept = () => Object.keys(stored(alice.user.id)).sort();
            expect(kept()).toEqual([pet, MIRA, BO, ...others].sort());

            const [next, afterNext] = [`${HUB_ID}/npcNext`, `${HUB_ID}/npcAfterNext`];
            await reply(alice.user.id, next, NOON + 4 * DAY_IN_MS, noted);
            expect(kept()).toEqual([pet, MIRA, ...others, next].sort());
            await reply(alice.user.id, afterNext, NOON + 4 * DAY_IN_MS, noted);
            expect(kept()).toEqual([pet, ...others, next, afterNext].sort());
        });

        // A scene of two lines kept.
        it.skipIf(CHAT_MEMORY_MAX_TARGET_LINES < 2)("keeps no line that holds an email address, a web address or a "
            + "long number, such as a phone's", async () => {
            const refused = ["Mail is sam@example.com", "Has a site at https://example.com/me",
                "Find them at www.example.com", "Phone is 010-1234-5678", "Card 1234 5678 9012 3456", "Was born 19900101"];
            const kept = ["Has 3 cats and 2 dogs", "Was born in 1990"];
            await reply(alice.user.id, MIRA, NOON, ...[...refused, ...kept].map(text => add("target", text)),
                add("general", "Writes to bo@example.com"));
            const view = await told(alice.user.id, MIRA, NOON + 1000);
            expect(linesOf(view, "Y")).toEqual(kept);
            expect(linesOf(view, "G")).toEqual([]);
            expect(JSON.stringify(stored(alice.user.id))).not.toContain("example");
        });

        it("keeps no line for all to share that names the user, whose name a pet is never told, though the one that "
            + "answers may keep one of its own", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "Signed in as Alice"),
                add("general", "alice loves jazz"), add("general", "Loves chalices"),
                add("target", "Wants to be called Alice"));
            const read = await told(alice.user.id, MIRA, NOON + 1000);
            expect(linesOf(read, "G")).toEqual(["Loves chalices"]);
            expect(linesOf(read, "Y")).toEqual(["Wants to be called Alice"]);
        });

        it("tells nothing remembered, and writes nothing, of a user whose row couldn't be read, and reads it again "
            + "for the next reply", async () => {
            harness.setStoredChatMemory(alice.user.id, {[CHAT_MEMORY_GENERAL_KEY]: "Loves jazz"});
            vi.mocked(DBChatMemoryUtil.load).mockResolvedValueOnce(undefined);
            const unread = await told(alice.user.id, MIRA, NOON);
            expect(unread.loaded).toBe(false);
            expect(unread.text).toBe(ChatVisitorUtil.describe(alice.user.id, true));
            ChatMemoryUtil.apply(unread, [add("general", "Dislikes crowds"), add("target", "Drives a bus")], NOON);
            await DBUserWriteQueueUtil.settle(alice.user.id);
            expect(vi.mocked(DBChatMemoryUtil.save)).not.toHaveBeenCalled();

            vi.mocked(DBChatMemoryUtil.load).mockRejectedValueOnce(new Error("unavailable"));
            expect((await told(alice.user.id, MIRA, NOON + 1000)).loaded).toBe(false);

            const read = await told(alice.user.id, MIRA, NOON + 2000);
            expect(read.loaded).toBe(true);
            expect(linesOf(read, "G")).toEqual(["Loves jazz"]);
            expect(stored(alice.user.id)).toEqual({[CHAT_MEMORY_GENERAL_KEY]: "Loves jazz"});
        });
    });

    describe("of who a user is, as the game knows them", () => {
        const lineOf = (text: string, heading: string): string | undefined =>
            text.split("\n").find(line => line.startsWith(`- ${heading}:`));

        it("tells a helper their name, account, email address, visits and robot, and a pet nothing of the first three",
            async () => {
            const sam = harness.connectUser({id: "id-Sam", userName: "Sam", userType: UserTypeEnumMap.Member,
                email: "sam@example.com"});
            sam.socketUserContext.loginCount = 7;
            await harness.joinRoom(sam, HUB_ID);

            const named = ChatVisitorUtil.describe(sam.user.id, true);
            expect(lineOf(named, "Name")).toMatch(/^- Name: Sam\b/);
            expect(lineOf(named, "Account")).toMatch(/^- Account: a member, signed in\b/);
            expect(lineOf(named, "Email")).toBe(HELPER_TOLD_EMAIL ? "- Email: sam@example.com" : undefined);
            expect(lineOf(named, "Visits to the game so far")).toBe("- Visits to the game so far: 7");
            expect(lineOf(named, "Their robot")).toBe("- Their robot: "
                + PlayerLookUtil.describeInWords(harness.getPlayerObject(sam.user.id)!));
            expect(lineOf(named, "Their pets")).toBe("- Their pets: none yet");

            const unnamed = ChatVisitorUtil.describe(sam.user.id, false);
            expect(unnamed).not.toMatch(/Sam|sam@example\.com|signed in/);
            expect(unnamed.split("\n").slice(1)).toEqual(["Visits to the game so far", "Their robot"]
                .map(heading => lineOf(named, heading)));
            // Told with what is remembered of them, first.
            expect((await told(sam.user.id, MIRA, NOON)).text.startsWith(`${named}\n\n`)).toBe(true);
            expect((await ChatMemoryUtil.open(sam.user.id, MIRA, NOON, false)).text.startsWith(`${unnamed}\n\n`)).toBe(true);
        });
    });
});
