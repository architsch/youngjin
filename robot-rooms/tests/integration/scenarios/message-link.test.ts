/**
 * Links in what players and NPCs say (see MessageLinkUtil), written <link href="https://...">label</link>, and
 * pictures of controls on the screen, written <control name="..."/>.
 */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import MessageLinkUtil from "../../../src/shared/object/util/messageLinkUtil";
import ScreenControlMap from "../../../src/shared/object/maps/screenControlMap";
import { MESSAGE_LINK_ADDRESS_MAX_LENGTH, MESSAGE_LINK_MAX_COUNT,
    NPC_MESSAGE_MAX_LENGTH } from "../../../src/shared/system/sharedConstants";

const ESSAY = "https://thingspool.net/essays/page-12.html";
const link = (href: string, label: string) => `<link href="${href}">${label}</link>`;
const picture = (name: string) => `<control name="${name}"/>`;

describe("message links", () => {
    it("are found where written, labelled as written or by their site, and nothing else is one", () => {
        expect(MessageLinkUtil.parse("just words")).toEqual([{kind: "text", text: "just words"}]);
        expect(MessageLinkUtil.parse(`read it ${link(ESSAY, "here")}!`)).toEqual([
            {kind: "text", text: "read it "},
            {kind: "link", href: ESSAY, label: "here"},
            {kind: "text", text: "!"},
        ]);
        // As models and agents write them: spacing and letter case aside, and the label left out.
        expect(MessageLinkUtil.parse(`<LINK HREF = "${ESSAY}" >  a   good\nread </Link>`))
            .toEqual([{kind: "link", href: ESSAY, label: "a good read"}]);
        expect(MessageLinkUtil.parse(link("https://www.linkedin.com/in/someone", "")))
            .toEqual([{kind: "link", href: "https://www.linkedin.com/in/someone", label: "linkedin.com"}]);

        // Anything but a web page's address is its label alone, or its address as text.
        for (const href of ["javascript:alert(1)", "data:text/html,hi", "ftp://thingspool.net/", "https://", "thingspool",
            "https://user:secret@thingspool.net/", `https://thingspool.net/${"a".repeat(MESSAGE_LINK_ADDRESS_MAX_LENGTH)}`])
        {
            expect(MessageLinkUtil.parse(link(href, "click")), href).toEqual([{kind: "text", text: "click"}]);
        }
    });

    it("are made of bare web addresses, the punctuation after one left as text, and never from inside a word", () => {
        expect(MessageLinkUtil.parse(`see ${ESSAY}.`)).toEqual([
            {kind: "text", text: "see "},
            {kind: "link", href: ESSAY, label: "thingspool.net"},
            {kind: "text", text: "."},
        ]);
        expect(MessageLinkUtil.parse("(www.thingspool.net/arcade.html), fun")).toEqual([
            {kind: "text", text: "("},
            {kind: "link", href: "https://www.thingspool.net/arcade.html", label: "thingspool.net"},
            {kind: "text", text: "), fun"},
        ]);
        expect(MessageLinkUtil.parse("http://127.0.0.1:3000/AbCdEfGhIjKlMnOpQrSt")).toEqual([
            {kind: "link", href: "http://127.0.0.1:3000/AbCdEfGhIjKlMnOpQrSt", label: "127.0.0.1"}]);
        for (const text of ["awww.com", "me@www.x.com", "xhttps://thingspool.net", "www.", "https://"])
            expect(MessageLinkUtil.parse(text), text).toEqual([{kind: "text", text}]);
    });

    it("count toward a message's length as their labels, never their addresses", () => {
        expect(MessageLinkUtil.getVisibleLength(`read it ${link(ESSAY, "here")}`)).toBe("read it here".length);
        expect(MessageLinkUtil.getVisibleLength(`see ${ESSAY}`)).toBe("see thingspool.net".length);
        expect(MessageLinkUtil.getVisibleLength("한국어 😀")).toBe(5);
        expect(MessageLinkUtil.getMaxLength(72)).toBeGreaterThanOrEqual(72 + MESSAGE_LINK_MAX_COUNT
            * (link("", "").length + MESSAGE_LINK_ADDRESS_MAX_LENGTH));
    });

    it("are stored whole or not at all, in a message cut to what it may show", () => {
        expect(MessageLinkUtil.canonicalize(`  hi ${ESSAY}  `, NPC_MESSAGE_MAX_LENGTH))
            .toBe(`hi ${link(ESSAY, "thingspool.net")}`);
        expect(MessageLinkUtil.canonicalize(`abc ${link(ESSAY, "a long label")} def`, 10)).toBe("abc");
        expect(MessageLinkUtil.canonicalize(`ab ${link(ESSAY, "here")} defgh`, 10)).toBe(`ab ${link(ESSAY, "here")} de`);
        expect(MessageLinkUtil.canonicalize("😀".repeat(5), 3)).toBe("😀".repeat(3));
    });

    it("leave a message alone when stored again, and never show more than it may", () => {
        const piece = fc.oneof(
            fc.string({maxLength: 12}),
            fc.constantFrom(ESSAY, "www.thingspool.net", "https://", " ", ".", "<", ">", "\"", "<link href=\"", "\">",
                "</link>", link(ESSAY, "here"), link("javascript:x", "bad"), "한", "😀", picture("trash"),
                picture("modeSwitch"), picture("nothing"), "<control name=\"", "\"/>", "</control>"));
        fc.assert(fc.property(fc.array(piece, {maxLength: 12}), fc.integer({min: 0, max: 80}), (pieces, max) => {
            const once = MessageLinkUtil.canonicalize(pieces.join(""), max);
            expect(MessageLinkUtil.canonicalize(once, max)).toBe(once);
            expect(MessageLinkUtil.getVisibleLength(once)).toBeLessThanOrEqual(max);
            expect(MessageLinkUtil.getVisibleLength(MessageLinkUtil.shorten(pieces.join(""), max)))
                .toBeLessThanOrEqual(Math.max(max, 3));
            expect(MessageLinkUtil.parse(once).filter(segment => segment.kind == "link").length)
                .toBeLessThanOrEqual(MESSAGE_LINK_MAX_COUNT);
        }));
    });
});

describe("pictures of controls in messages", () => {
    it("are found where written, as models write them, and a name no control has is that name, as text", () => {
        expect(MessageLinkUtil.parse(`switch to Edit with ${picture("modeSwitch")} to build`)).toEqual([
            {kind: "text", text: "switch to Edit with "},
            {kind: "control", control: "modeSwitch"},
            {kind: "text", text: " to build"},
        ]);
        // Spacing and letter case aside, closed or not.
        for (const written of ["<control name=\"trash\">", "<CONTROL  NAME = \"Trash\" />",
            "<control name=\"trash\"></control>", "<control name=\" trash \"/>"])
        {
            expect(MessageLinkUtil.parse(written), written).toEqual([{kind: "control", control: "trash"}]);
        }
        expect(MessageLinkUtil.parse(`press ${picture("jump  button")}!`)).toEqual([{kind: "text", text: "press jump button!"}]);
        expect(MessageLinkUtil.parse("<control name=\"trash")).toEqual([{kind: "text", text: "<control name=\"trash"}]);
        // Beside links and bare addresses, each its own.
        expect(MessageLinkUtil.parse(`${picture("send")}${ESSAY} ${link(ESSAY, "here")}`)).toEqual([
            {kind: "control", control: "send"},
            {kind: "link", href: ESSAY, label: "thingspool.net"},
            {kind: "text", text: " "},
            {kind: "link", href: ESSAY, label: "here"},
        ]);
        expect(ScreenControlMap.getControls().map(control => MessageLinkUtil.parse(picture(control))))
            .toEqual(ScreenControlMap.getControls().map(control => [{kind: "control", control}]));
    });

    it("are stored as written here, count toward a message's length as their controls' words, and are kept whole or "
        + "not at all", () => {
        const stored = MessageLinkUtil.canonicalize("  press <CONTROL name=\"Send\">  ", NPC_MESSAGE_MAX_LENGTH);
        expect(stored).toBe(`press ${picture("send")}`);
        expect(MessageLinkUtil.canonicalize(stored, NPC_MESSAGE_MAX_LENGTH)).toBe(stored);
        expect(MessageLinkUtil.getVisibleText(MessageLinkUtil.parse(stored))).toBe("press [Send button]");
        expect(MessageLinkUtil.getVisibleLength(stored)).toBe("press [Send button]".length);

        expect(MessageLinkUtil.canonicalize(`press ${picture("send")} now`, 10)).toBe("press");
        expect(MessageLinkUtil.shorten(`Switch to Edit with ${picture("modeSwitch")}. Then click a face, and more.`, 45))
            .toBe(`Switch to Edit with ${picture("modeSwitch")}.`);
        expect(MessageLinkUtil.shorten(`Switch to Edit with ${picture("modeSwitch")} and build a house.`, 30))
            .toBe("Switch to Edit with...");
    });
});
