/**
 * Integration tests: what helpers and pets remember of each user from one talk to the next (see ChatMemoryUtil): the
 * lines every one of them shares and the lines of the one that answers, as a reply is told them and as it changes
 * them, how they are kept in the user's row, what is never kept, and who the user is as the game knows them, which is
 * read anew for each reply (see ChatVisitorUtil).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { harness, ConnectedUser } from "../helpers/serverHarness";
import { encodePlayerComposition } from "../helpers/composition";
import ChatMemoryUtil, { CHAT_MEMORY_GENERAL_KEY, CHAT_MEMORY_MAX_GENERAL_LINES, CHAT_MEMORY_MAX_LINE_LENGTH,
    CHAT_MEMORY_MAX_TARGETS, CHAT_MEMORY_MAX_TARGET_LINES } from "../../../src/server/agent/util/chatMemoryUtil";
import ChatVisitorUtil from "../../../src/server/agent/util/chatVisitorUtil";
import PlayerLookUtil from "../../../src/server/agent/util/playerLookUtil";
import ChatMemoryEdit from "../../../src/server/agent/types/chatMemoryEdit";
import ChatMemoryView from "../../../src/server/agent/types/chatMemoryView";
import DBChatMemoryUtil from "../../../src/server/db/util/dbChatMemoryUtil";
import DBUserUtil from "../../../src/server/db/util/dbUserUtil";
import DBUserWriteQueueUtil from "../../../src/server/db/util/dbUserWriteQueueUtil";
import { HELPER_TOLD_EMAIL } from "../../../src/server/system/serverConstants";
import ServerRoomManager from "../../../src/server/room/serverRoomManager";
import UserSignalDispatchUtil from "../../../src/server/user/util/userSignalDispatchUtil";
import EncodingUtil from "../../../src/shared/networking/util/encodingUtil";
import SetObjectMetadataSignal from "../../../src/shared/object/types/setObjectMetadataSignal";
import { ObjectMetadataKeyEnumMap } from "../../../src/shared/object/types/objectMetadataKey";
import PetNeedsUtil from "../../../src/shared/object/util/petNeedsUtil";
import PetRecordUtil from "../../../src/shared/object/util/petRecordUtil";
import { DAY_IN_MS, HOUR_IN_MS } from "../../../src/shared/system/sharedConstants";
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

// What a reply is told of the days the two have talked.
function meetingsOf(view: ChatMemoryView): string | undefined
{
    return /^You (?:have|first) [^.]*\./m.exec(view.text)?.[0];
}

// What it is told after that to say to someone who asks whether they are known; "" where that is left to it.
function ifAskedOf(view: ChatMemoryView): string | undefined
{
    return /^You (?:have|first) [^.]*\.(.*)$/m.exec(view.text)?.[1].trim();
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

        it("is told what an earlier visit left in the row, a text with no days in it read as lines alone", async () => {
            harness.setStoredChatMemory(alice.user.id, {
                [CHAT_MEMORY_GENERAL_KEY]: "Loves jazz\n\n  Dislikes crowds  ",
                [MIRA]: `#3 ${TODAY - 30} ${TODAY - 2}\nDrives a bus`,
                [BO]: "Was kind to me",
            });
            const byMira = await told(alice.user.id, MIRA, NOON);
            expect(linesOf(byMira, "G")).toEqual(["Loves jazz", "Dislikes crowds"]);
            expect(linesOf(byMira, "Y")).toEqual(["Drives a bus"]);
            expect(meetingsOf(byMira)).toBe("You have talked with them on 3 days before today, last 2 days ago.");
            expect(linesOf(await told(alice.user.id, BO, NOON), "Y")).toEqual(["Was kind to me"]);
            // Read once, though two asked together.
            ChatMemoryUtil.reset();
            vi.mocked(DBChatMemoryUtil.load).mockClear();
            await Promise.all([told(alice.user.id, MIRA, NOON), told(alice.user.id, BO, NOON)]);
            expect(vi.mocked(DBChatMemoryUtil.load)).toHaveBeenCalledTimes(1);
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

        it.skipIf(CHAT_MEMORY_MAX_GENERAL_LINES < 2 || CHAT_MEMORY_MAX_TARGET_LINES < 2)(
            "changes a numbered line only where the lines are still those the reply was shown, though it always adds "
            + "a new one", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "Loves jazz"), add("target", "Drives a bus"));
            // Two replies asked for together, each shown the same lines; the first to come back changes them.
            const byMira = await told(alice.user.id, MIRA, NOON + 1000);
            const byBo = await told(alice.user.id, BO, NOON + 1000);
            ChatMemoryUtil.apply(byMira, [put("general", 1, "Loves funk")], NOON + 2000);
            ChatMemoryUtil.apply(byBo, [put("general", 1, ""), add("general", "Likes old maps")], NOON + 2000);
            await DBUserWriteQueueUtil.settle(alice.user.id);
            expect(linesOf(await told(alice.user.id, MIRA, NOON + 3000), "G")).toEqual(["Loves funk", "Likes old maps"]);

            // Likewise the lines of one helper, asked twice together.
            const one = await told(alice.user.id, MIRA, NOON + 4000);
            const other = await told(alice.user.id, MIRA, NOON + 4000);
            ChatMemoryUtil.apply(one, [put("target", 1, "Drives a tram")], NOON + 5000);
            ChatMemoryUtil.apply(other, [put("target", 1, ""), add("target", "Has a cat")], NOON + 5000);
            await DBUserWriteQueueUtil.settle(alice.user.id);
            expect(linesOf(await told(alice.user.id, MIRA, NOON + 6000), "Y")).toEqual(["Drives a tram", "Has a cat"]);
            expect(stored(alice.user.id)[MIRA]).toBe(`#1 ${TODAY} ${TODAY}\nDrives a tram\nHas a cat`);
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

        it("keeps each line as plain words on one line, no longer than a line may be", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "  \"Likes   <b>old</b>\n maps\" "),
                add("target", "x".repeat(CHAT_MEMORY_MAX_LINE_LENGTH + 20)));
            const view = await told(alice.user.id, MIRA, NOON + 1000);
            expect(linesOf(view, "G")).toEqual(["Likes old maps"]);
            expect(linesOf(view, "Y")).toEqual(["x".repeat(CHAT_MEMORY_MAX_LINE_LENGTH)]);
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

        it("adds nothing that is remembered already, and writes nothing where nothing changed", async () => {
            await reply(alice.user.id, MIRA, NOON, add("general", "Loves jazz"), add("target", "Drives a bus"));
            const writes = vi.mocked(DBChatMemoryUtil.save).mock.calls.length;
            expect(writes).toBeGreaterThan(0);
            await reply(alice.user.id, MIRA, NOON + 1000, add("general", "loves JAZZ"), add("target", "Drives a bus"),
                put("general", 1, "Loves jazz"), add("target", "   "));
            expect(vi.mocked(DBChatMemoryUtil.save).mock.calls.length).toBe(writes);
            const view = await told(alice.user.id, MIRA, NOON + 2000);
            expect(linesOf(view, "G")).toEqual(["Loves jazz"]);
            expect(linesOf(view, "Y")).toEqual(["Drives a bus"]);
        });

        it("counts the days the two have talked, and tells each reply how long they have known each other", async () => {
            expect(meetingsOf(await reply(alice.user.id, MIRA, NOON)))
                .toBe("You have never talked with them before today.");
            // An hour on, what the server held of them is long let go, and read from their row again.
            expect(meetingsOf(await reply(alice.user.id, MIRA, NOON + HOUR_IN_MS)))
                .toBe("You first talked with them earlier today.");
            expect(stored(alice.user.id)[MIRA]).toBe(`#1 ${TODAY} ${TODAY}`);

            expect(meetingsOf(await reply(alice.user.id, MIRA, NOON + DAY_IN_MS)))
                .toBe("You have talked with them on 1 day before today, last yesterday.");
            expect(stored(alice.user.id)[MIRA]).toBe(`#2 ${TODAY} ${TODAY + 1}`);
            expect(meetingsOf(await told(alice.user.id, MIRA, NOON + DAY_IN_MS + HOUR_IN_MS)))
                .toBe("You have talked with them on 2 days, today among them.");
            expect(meetingsOf(await told(alice.user.id, MIRA, NOON + 4 * DAY_IN_MS)))
                .toBe("You have talked with them on 2 days before today, last 3 days ago.");
            // Each helper counts its own.
            expect(meetingsOf(await told(alice.user.id, BO, NOON + 4 * DAY_IN_MS)))
                .toBe("You have never talked with them before today.");
        });

        it("has whoever it has answered before told, if they ask, that it remembers them, were it only a moment ago, and "
            + "a guest nobody here knows that it can't tell who they are until they sign in", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            const unknown = ifAskedOf(await reply(guest.user.id, MIRA, NOON));
            expect(unknown).toMatch(/\bsign in\b/);
            const known = ifAskedOf(await told(guest.user.id, MIRA, NOON + 1000));
            expect(known).toMatch(/\bremember\b/);
            expect(known).not.toMatch(/\bsign in\b/);
            // One they have yet to talk with, who has nothing to know them by.
            expect(ifAskedOf(await told(guest.user.id, BO, NOON + 1000))).toBe(unknown);
            // A member, whose account they would be known by, is as new to it as they seem.
            expect(ifAskedOf(await reply(alice.user.id, MIRA, NOON))).toBe("");
            expect(ifAskedOf(await told(alice.user.id, MIRA, NOON + 1000))).toBe(known);

            // By what their rows keep, on that day and on any after.
            for (const later of [NOON + HOUR_IN_MS, NOON + DAY_IN_MS, NOON + 30 * DAY_IN_MS])
            {
                ChatMemoryUtil.reset();
                expect(ifAskedOf(await told(guest.user.id, MIRA, later))).toBe(known);
                expect(ifAskedOf(await told(alice.user.id, MIRA, later))).toBe(known);
            }
        });

        it("has someone it never talked with told, if they ask, that it has heard of them, guest or not, once another "
            + "has noted something of them for all to share, but for a pet's own human", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            for (const {user} of [guest, alice])
            {
                await reply(user.id, MIRA, NOON, add("general", "Loves jazz"));
                const byBo = await told(user.id, BO, NOON + 1000);
                expect(meetingsOf(byBo)).toBe("You have never talked with them before today.");
                expect(ifAskedOf(byBo)).toMatch(/\bheard of them\b/);
                expect(ifAskedOf(byBo)).not.toMatch(/\bsign in\b/);

                const askedOfPetOf = async (ownerUserID: string) =>
                    ifAskedOf(await told(user.id, ChatMemoryUtil.getPetKey(ownerUserID, "petAAAA1"), NOON + 1000));
                expect(await askedOfPetOf("id-Bob")).toBe(ifAskedOf(byBo));
                expect(await askedOfPetOf(user.id)).toBe("");
            }
        });

        it("forgets the helper or pet a user talked with longest ago once more of them keep lines of the user than "
            + "may, and never the one that now answers", async () => {
            const keys = Array.from({length: CHAT_MEMORY_MAX_TARGETS + 1}, (_, index) => `${HUB_ID}/npc${index}`);
            for (const [index, key] of keys.entries())
                await reply(alice.user.id, key, NOON + index * DAY_IN_MS, add("target", `Met on trip ${index}`));
            expect(Object.keys(stored(alice.user.id)).sort()).toEqual(keys.slice(1).sort());
            const later = NOON + keys.length * DAY_IN_MS;
            const forgotten = await told(alice.user.id, keys[0], later);
            expect(linesOf(forgotten, "Y")).toEqual([]);
            expect(meetingsOf(forgotten)).toBe("You have never talked with them before today.");
            expect(linesOf(await told(alice.user.id, keys[1], later), "Y")).toEqual(["Met on trip 1"]);

            // All in one day, none is older than another: one of the others still gives way.
            const bob = await connect("Bob");
            for (const key of keys)
                await reply(bob.user.id, key, NOON);
            expect(Object.keys(stored(bob.user.id))).toHaveLength(CHAT_MEMORY_MAX_TARGETS);
            expect(stored(bob.user.id)[keys.at(-1)!]).toBe(`#1 ${TODAY} ${TODAY}`);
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
        const REX = {petId: "petAAAA1", needs: PetNeedsUtil.getFresh(), identity: {name: "Rex", fixedHealthLevel: 0,
            fixedEnergyLevel: 0, colorIndex: 0, traits: {dependence: 1, sociability: 1, aggressiveness: 1, bravery: 1,
                curiosity: 1, zodiac: 0}}};
        // A record of pets is a stored format: at another length of an id or of the needs, none is read back.
        const REX_RECORD = PetRecordUtil.encode([REX]);
        const isRecordRead = PetRecordUtil.decode(REX_RECORD).some(record => record.identity.name == REX.identity.name);
        const lineOf = (text: string, heading: string): string | undefined =>
            text.split("\n").find(line => line.startsWith(`- ${heading}:`));
        // What to say to someone who misses a thing of theirs.
        const signInNoteOf = (text: string): string | undefined =>
            text.split("\n").find(line => /^- Asked .*\bsign in\b/.test(line));

        it("tells a helper their name, account, email address, visits and robot, and a pet all but what names them",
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
            expect(unnamed).not.toContain("Sam");
            expect(unnamed).not.toContain("sam@example.com");
            expect(unnamed.split("\n")).toEqual(named.split("\n").filter(line => !/^- (?:Name|Email|Their pets):/.test(line))
                .map(line => line.startsWith("- Account:") ? "- Account: a member, signed in" : line));
            // Told with what is remembered of them, first.
            expect((await told(sam.user.id, MIRA, NOON)).text.startsWith(`${named}\n\n`)).toBe(true);
            expect((await ChatMemoryUtil.open(sam.user.id, MIRA, NOON, false)).text.startsWith(`${unnamed}\n\n`)).toBe(true);
        });

        it.skipIf(!isRecordRead)("tells a helper and a pet alike the names of the pets they own", async () => {
            const sam = harness.connectUser({id: "id-Sam", userName: "Sam", userType: UserTypeEnumMap.Member,
                playerMetadata: {[ObjectMetadataKeyEnumMap.Pets]: REX_RECORD}});
            await harness.joinRoom(sam, HUB_ID);
            for (const named of [true, false])
            {
                expect(lineOf(ChatVisitorUtil.describe(sam.user.id, named), "Their pets"))
                    .toBe(`- Their pets: ${REX.identity.name}`);
            }
        });

        it("tells a guest's name as one the game gave them, with no email address, an admin as a member, and an agent as "
            + "what it is", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            const told = ChatVisitorUtil.describe(guest.user.id, true);
            expect(lineOf(told, "Account")).toMatch(/^- Account: a guest, who has not signed in\b/);
            expect(lineOf(told, "Email")).toBeUndefined();
            expect(lineOf(told, "Their pets")).toBeUndefined();
            expect(lineOf(told, "Visits to the game so far")).toBe("- Visits to the game so far: 1");
            // What is noted beside a name says whether it may be said: differently of a name the game made up.
            const noteBeside = (text: string, name: string) => lineOf(text, "Name")!.slice(`- Name: ${name}`.length);
            const ofAlice = noteBeside(ChatVisitorUtil.describe(alice.user.id, true), "Alice");
            expect(ofAlice.length).toBeGreaterThan(0);
            expect(noteBeside(told, "Guest-1a2b").length).toBeGreaterThan(0);
            expect(noteBeside(told, "Guest-1a2b")).not.toBe(ofAlice);

            const admin = await connect("Boss", UserTypeEnumMap.Admin);
            for (const toHelper of [true, false])
            {
                expect(lineOf(ChatVisitorUtil.describe(admin.user.id, toHelper), "Account"))
                    .toBe(lineOf(ChatVisitorUtil.describe(alice.user.id, toHelper), "Account"));
            }
            const agent = await connect("Robo", UserTypeEnumMap.Agent);
            expect(lineOf(ChatVisitorUtil.describe(agent.user.id, true), "Account"))
                .toMatch(/^- Account: an AI agent, not a person\b/);
        });

        it("tells a helper what signing in is for of a guest alone, and of anyone else never to send them to do it, but to "
            + "ask what is missing, and tells a pet no more than the kind of account", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            const ofGuest = lineOf(ChatVisitorUtil.describe(guest.user.id, true), "Account");
            expect(ofGuest).toMatch(/\bpet\b.*\bmust sign in\b.*\blook\b.*\bdollars\b/);
            expect(ofGuest).not.toMatch(/\bnever\b/i);
            expect(lineOf(ChatVisitorUtil.describe(guest.user.id, false), "Account"))
                .toBe("- Account: a guest, who has not signed in");

            const boss = await connect("Boss", UserTypeEnumMap.Admin);
            const robo = await connect("Robo", UserTypeEnumMap.Agent);
            for (const [{user}, kind] of [[alice, "a member, signed in"], [boss, "a member, signed in"],
                [robo, "an AI agent, not a person"]] as const)
            {
                const toHelper = ChatVisitorUtil.describe(user.id, true);
                expect(lineOf(toHelper, "Account")).toMatch(/\bnever tell them to sign in\b.*\bask what is missing\b/);
                expect(toHelper).not.toMatch(/\bmust sign in\b/);
                expect(lineOf(ChatVisitorUtil.describe(user.id, false), "Account")).toBe(`- Account: ${kind}`);
            }
        });

        it("tells a helper of a member, an admin and an agent with no pet that they have none yet, but nothing of a guest's, "
            + "nor where what their row keeps of them isn't known, and a pet of nobody's", async () => {
            const petsOf = (userID: string) => lineOf(ChatVisitorUtil.describe(userID, true), "Their pets");
            const robo = await connect("Robo", UserTypeEnumMap.Agent);
            const boss = await connect("Boss", UserTypeEnumMap.Admin);
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            expect(petsOf(alice.user.id)).toBe("- Their pets: none yet");
            expect(petsOf(robo.user.id)).toBe("- Their pets: none yet");
            expect(petsOf(boss.user.id)).toBe("- Their pets: none yet");
            expect(petsOf(guest.user.id)).toBeUndefined();
            for (const {user} of [alice, robo, boss, guest])
                expect(lineOf(ChatVisitorUtil.describe(user.id, false), "Their pets")).toBeUndefined();

            // In no room, as in a single-player one: the server holds no player of theirs.
            const alone = harness.connectUser({id: "id-Nora", userName: "Nora", userType: UserTypeEnumMap.Member,
                playerMetadata: {[ObjectMetadataKeyEnumMap.Pets]: REX_RECORD}});
            expect(petsOf(alone.user.id)).toBeUndefined();
            // In one, though their row couldn't be read.
            vi.mocked(DBUserUtil.lookUpUserById).mockResolvedValue({success: false, data: []} as any);
            await harness.joinRoom(alone, HUB_ID);
            vi.mocked(DBUserUtil.lookUpUserById).mockRestore();
            expect(harness.getPlayerObject(alone.user.id)).toBeDefined();
            expect(petsOf(alone.user.id)).toBeUndefined();
        });

        it("has a guest who asks where their pet or their money is told to sign in to see it, by a helper and a pet "
            + "alike, and nobody else", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            const others = [alice, await connect("Boss", UserTypeEnumMap.Admin),
                await connect("Robo", UserTypeEnumMap.Agent)];
            for (const named of [true, false])
            {
                expect(signInNoteOf(ChatVisitorUtil.describe(guest.user.id, named))).toMatch(/\bpet\b.*\bmoney\b/);
                for (const {user} of others)
                    expect(signInNoteOf(ChatVisitorUtil.describe(user.id, named))).toBeUndefined();
            }
        });

        it.skipIf(!isRecordRead)("tells of the pet a guest has here, with nothing about signing in to see it or to be "
            + "known", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest,
                {[ObjectMetadataKeyEnumMap.Pets]: REX_RECORD});
            for (const named of [true, false])
            {
                const who = ChatVisitorUtil.describe(guest.user.id, named);
                expect(lineOf(who, "Their pets")).toBe(`- Their pets: ${REX.identity.name}`);
                expect(signInNoteOf(who)).toBeUndefined();
            }
            for (const key of [MIRA, ChatMemoryUtil.getPetKey(guest.user.id, REX.petId)])
                expect(ifAskedOf(await told(guest.user.id, key, NOON))).toBe("");
        });

        it("tells a helper and a pet of someone who rents a home that they have one already, never how to rent one, "
            + "for as long as the rent lasts; and gives what the way to a home goes by: a guest, and the room of the home "
            + "they rent", async () => {
            const homeNoteOf = (named: boolean) => lineOf(ChatVisitorUtil.describe(alice.user.id, named), "Their home");
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            expect(ChatVisitorUtil.getAsker(guest.user.id)).toEqual({isGuest: true, homeRoomID: ""});
            expect(ChatVisitorUtil.getAsker("nobody")).toEqual({isGuest: false, homeRoomID: ""});
            vi.useFakeTimers({toFake: ["Date"]});
            try
            {
                vi.setSystemTime(NOON);
                expect(ChatVisitorUtil.getAsker(alice.user.id)).toEqual({isGuest: false, homeRoomID: ""});
                for (const named of [true, false])
                    expect(homeNoteOf(named)).toBeUndefined();

                alice.socketUserContext.homeRent = {roomID: HUB_ID, zoneName: "Home 1", rentEndTime: NOON + HOUR_IN_MS};
                expect(ChatVisitorUtil.getAsker(alice.user.id)).toEqual({isGuest: false, homeRoomID: HUB_ID});
                for (const named of [true, false])
                {
                    expect(homeNoteOf(named)).toMatch(/\balready\b.*\bnever how to rent one\b/);
                    // After what they have, and before what a guest alone is told last.
                    const lines = ChatVisitorUtil.describe(alice.user.id, named).split("\n");
                    expect(lines.at(-1)).toBe(homeNoteOf(named));
                }

                // The rent over, they rent none.
                vi.setSystemTime(NOON + HOUR_IN_MS);
                expect(ChatVisitorUtil.getAsker(alice.user.id)).toEqual({isGuest: false, homeRoomID: ""});
                for (const named of [true, false])
                    expect(homeNoteOf(named)).toBeUndefined();
            }
            finally
            {
                vi.useRealTimers();
            }
        });

        it("is read anew for each reply, so a guest who has just signed in and a look just changed are told as they "
            + "now are, with what was remembered of them before", async () => {
            const guest = await connect("Guest-1a2b", UserTypeEnumMap.Guest);
            await reply(guest.user.id, MIRA, NOON, add("target", "Drives a bus"));
            const before = await told(guest.user.id, MIRA, NOON + 1000);
            expect(lineOf(before.text, "Account")).toMatch(/^- Account: a guest, who has not signed in\b/);
            expect(lineOf(before.text, "Their pets")).toBeUndefined();
            expect(signInNoteOf(before.text)).toBeDefined();
            expect(ifAskedOf(await told(guest.user.id, BO, NOON + 1000))).toMatch(/\bsign in\b/);

            // Signed in: the same user, by the same id, now a member with a name and an address (see UserSignInUtil).
            Object.assign(guest.user, {userType: UserTypeEnumMap.Member, userName: "Sam", email: "sam@example.com"});
            const signedIn = await told(guest.user.id, MIRA, NOON + 2000);
            expect(lineOf(signedIn.text, "Name")).toMatch(/^- Name: Sam\b/);
            expect(lineOf(signedIn.text, "Account")).toMatch(/^- Account: a member, signed in\b/);
            expect(lineOf(signedIn.text, "Their pets")).toBe("- Their pets: none yet");
            expect(lineOf(signedIn.text, "Email")).toBe(HELPER_TOLD_EMAIL ? "- Email: sam@example.com" : undefined);
            expect(linesOf(signedIn, "Y")).toEqual(["Drives a bus"]);
            expect(signInNoteOf(signedIn.text)).toBeUndefined();
            expect(ifAskedOf(await told(guest.user.id, BO, NOON + 2000))).toBe("");

            // A new look, as their browser sets it.
            const player = harness.getPlayerObject(guest.user.id)!;
            const bufferState = EncodingUtil.startEncoding();
            new SetObjectMetadataSignal(ServerRoomManager.currentRoomIDByUserID[guest.user.id], player.objectId,
                ObjectMetadataKeyEnumMap.InstancedMeshComposition, encodePlayerComposition(5)).encode(bufferState);
            await UserSignalDispatchUtil.dispatch(guest.socketUserContext, "setObjectMetadataSignal",
                EncodingUtil.endEncoding(bufferState));
            const changed = await told(guest.user.id, MIRA, NOON + 3000);
            expect(lineOf(changed.text, "Their robot")).not.toBe(lineOf(signedIn.text, "Their robot"));
            expect(lineOf(changed.text, "Their robot")).toBe("- Their robot: "
                + PlayerLookUtil.describeInWords(harness.getPlayerObject(guest.user.id)!));

            // Gone from the game, nothing is told of who they are.
            await harness.disconnectUser(guest);
            expect(ChatVisitorUtil.describe(guest.user.id, true)).toBe("");
        });
    });
});
