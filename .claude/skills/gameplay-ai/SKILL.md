---
name: gameplay-ai
description: Bring up to date what the game's AI characters say in Robot Rooms (ThingsPool's game). The helpers (the NPCs an admin places, which the server plays as AI guides through Claude) are told mostly ThingsPool's maker, his writings and the subjects they join, with the story of the game, ideas to try, and no more than an outline of the game itself (what people can do, add to a room, unlock or buy; never how a feature works), each personality's character and the things on its mind. The pets (small robots people keep) are told their own nature when someone speaks to them, and say fixed words of their own without a model, to one another, to people and of the things about them, among them now and then a line linking one of the maker's newer writings. All of it from the library, the dev log, well-known facts and the game as it is now; check every claim and address; then hear the helpers and the pets answer through the real model, and read the pets' fixed words, before handing the change over. Use when asked to update, enrich or refresh what the helpers, NPCs or pets know or say (to visitors, to each other, or of the things around them), after new library writings or dev-log posts (the writing-push skill runs this after a new writing), when a new feature changes the outline of what people can do, or when a helper or a pet is reported saying something wrong, stale or dull.
---

# Gameplay AI

A helper knows only what it is told, and is told the same thing on every reply. Whatever is wrong or
missing in that text, every helper in every room repeats to every visitor, so this skill keeps it
true, current and worth listening to. Pets, the small robots people keep, are the game's other AI
characters: Claude answers for one spoken to, from a short text of its own, and the rest of what pets
say is fixed words that no model writes, to each other, to people and of the things about them, which
everyone near overhears. Some of those point to the maker's newer writings. This skill keeps all of it
(see "The pets" below). It is a small job: read the sources, edit a handful of files, run a few test
files, and listen to the result.

**What fills it, at the maker's wish (2026-11-12):** mostly ThingsPool's maker, his writings and the
subjects those join, so that a talk with a helper is rich and can go anywhere. Of the game itself the
helpers are told an outline and nothing more: what people can do in general, the kinds of thing they
can add to a room, and the kinds of thing they can unlock or buy. They are not the game's manual, and
their instructions are no encyclopedia of its mechanics: a new feature never brings how it works with
it (see "An outline, not a manual" below, and `.claude/rules/helpers-keep-up.md`).

Paths and commands here are from `robot-rooms/`, the game's project folder (`cd robot-rooms` first),
except those of `public/`, `.claude/`, `.github/`, the root `CLAUDE.md` and `README.md` and the license
files, which are at the repository's root, as is the site's generator with its templates, named here as
the repository's `ssg/`.

## What the helpers are told

One system prompt, in two parts (built in `src/server/agent/util/helperChatUtil.ts`):

| Part | File | What it holds |
|---|---|---|
| Shared, cached | `RULES` in `helperChatUtil.ts` | How every helper talks. Rarely changes; change it only for a fault every helper shows. |
| | `src/server/agent/data/helperGuide.ts` | An outline of the game, from a player's side: what people can do, the kinds of thing they can add to a room, what dollars unlock or buy, each with the control it is done with, and what is not in the game. All a how-to answer gives; never how a thing works. A test holds its length. |
| | `src/server/agent/data/helperKnowledge.ts` | The larger part by far: who ThingsPool's maker is, what he writes about and how he joins one field to another, and his writings by subject, each with its link and one idea from it; then the game's story so far, things worth trying, his art and his games. |
| Each helper's own | `src/server/agent/data/helperPersonalities.ts` | Each character: who it is, its field of subjects across the whole world, its voice and, for most, a line in it (an idea to try, never a fact it could reuse), its favorite ideas and reads, its manner in small talk, and its moods: one is picked at random for each talk, and its small talk comes from it, so that it doesn't greet everyone in the same words. |
| | `src/server/agent/data/helperTopics.ts` | Each personality's list of things on its mind: specific, true statements from the world and from the maker's writings (with links). Three, picked at random, go with each talk, for when a visitor leaves the subject to the helper, so what it brings up ranges wide; only those are sent, so the lists cost nothing to grow. |

Two more parts go with every reply, neither a text of the game to keep current (see
`docs/gameplay/ai_chat.md`). One is the form of a reply (`CHAT_PROTOCOL` in
`src/server/agent/util/chatReplyUtil.ts`, cached apart, the same for helpers and pets but for the face): its
words, then, a pet's alone, at most one `FACE` line for the face its screen shows as it says them, at most
one `DO` line for what it then does a while (go somewhere, show the way, come along, keep away, hop, run
about, stop), then `NOTE` lines for what to remember of whoever it answers; `CHAT_REMINDER` closes each
request. The other the server composes anew each time: its own last few minutes with others (what they said to it, what
it answered them and did for them, a pet's frights and fights) and then, all about whoever it answers, who they are as
the game knows them, what is remembered of them, their talk of the last few minutes, line by line (what they said and to whom, what a helper or a pet
answered them, what a player face to face with them said), with what they did in the game meanwhile in its place
among the lines (a run of edits as one sum, a pet charged, repaired, resurrected or sold, a home's rent, cannon
balls' hits, coming into its room and leaving it; which doings are noted is the maker's to say, see
`.claude/rules/activity-logs.md`), where it is (the Main Hub, a guest room, an apartment room or another, as an admin's
description of the room marks it: see `docs/networking/my_room.md`) and what it answers there to whoever asks
where to build or how to have a home of their own (see `docs/gameplay/home.md`),
what is around it, by number, and what it is doing. The form changes only when what a
reply can do or remember does (the helpers-keep-up rule, items 8 and 9), and is heard after any change
(step 3: `--do`, `--memory`).

Each line a helper hears starts with "(knows how to play)", "(not yet told how to play)" or "(an AI agent)",
never the speaker's name, which the model would otherwise put in every reply: the name is told apart, with
who it answers, beside a note on whether it may be said (a pet is told none), and its email address, which
is never said or remembered (`HELPER_TOLD_EMAIL` turns telling it off). Whoever was never told how to
walk and build hears it once, in fixed words, from the first helper to
greet them (`NpcPersonalityMap`'s `basics`; the `Basics` FTUE element, which the tutorial's last lesson
records too), and the rules give the basics only to them, and only when asked. Nothing a helper is
told or says names a keyboard key: many play on phones (a test checks). Nor does it say where on the
screen a control is: a control is written as its picture, `<control name="trash"/>`, which a bubble
shows as a small copy of the control and agents hear as its words (names in `ScreenControlMap`; see
`docs/gameplay/chat.md`; a test checks every name).

`src/shared/object/maps/npcPersonalityMap.ts` holds what an admin is shown for each personality, what
it greets people as and how it tells the basics. A new personality touches `NpcPersonality`, that map,
`HELPER_PERSONALITIES` and `HELPER_TOPICS` together; one that is not played (like Idle) has no role, no
character and no topics. Helpers say nothing unasked but their greeting: they neither chat with one
another nor have a word on the things about them, which only pets do.

When all of this must change is the helpers-keep-up rule's to say (`.claude/rules/helpers-keep-up.md`):
with every feature, in the same change, but in outline only, which for most changes means not at all.
What agents read is another matter (`.claude/rules/agents-keep-up.md`): agents act on the details, and
get them.

## The pets

A pet's fixed words are played wherever the pet is (its owner's browser, or the server). Its few reactions
live in shared code; what it chats in lives on the server, which the game's build writes out as an asset
(`public/app/assets/pets/lines.json`) for browsers to fetch after the game loads, so the client's bundle
carries none of it: write it again after changing it (`node dev/scripts/helper/writePetLines.js`, which
the build itself, `npm run beforeCommit`, does too; a test compares the two). What Claude answers for a
pet comes from the server.

| What | File | What it holds |
|---|---|---|
| What a pet is told | `getRules` in `src/server/agent/util/petChatUtil.ts`, and `src/server/agent/data/petCharacter.ts` | How every pet talks (a little robot pet, one short line, a sign for its face), whose it is (its owner's, or, one the room keeps, nobody's: the room is its home), and each trait's voice at each level, its quirk, and how it is now. Never a mechanic, never its zodiac sign, never a speaker's name. After it comes the form of a reply (`CHAT_PROTOCOL`), with what is remembered of the speaker and what is around the pet, and last `PET_REPLY_FORM`, a few whole replies shown only for the form. |
| What it chats in | `src/server/agent/data/petLines.ts` | Chats between two pets, words on things placed (by the thing's type), on what someone builds, and to people near. Each line has a mood (`happy`, `plain` or `sorry`), which is only how it is said (the face and the voice), never when. Chats are told by their place, so a new one goes at the end of its list. |
| Its reactions | `src/shared/object/maps/petLineMap.ts` | Words for moments (a hug, a fright, a battery, being called), its two pleas, and how any line is varied: an interjection before it now and then, and none said again soon after. |
| Its words on his writings | `src/server/agent/data/petReadingLines.ts` | A few chats ending in a link to one of the maker's newer writings, a few words to people, and a word on some kinds of thing placed (a canvas, a door, a sign); said only now and then (`READING_TALK_CHANCE`, `READING_REMARK_CHANCE` in `petLineMap.ts`). |
| Its words on pictures | `src/server/agent/data/petPictureLines.ts`, filled in for each picture by `src/server/agent/util/petPictureUtil.ts` | What it says of the picture a canvas or a prop shows, mostly in place of the type's own lines (`PICTURE_REMARK_CHANCE` in `petLineMap.ts`): lines on a kind of thing pictures show (a sticker, a clock, food, the sea), and lines made for any picture, with slots for its own words. |

The writings' lines are true and in plain words, as everything here, and more besides:

- **His newer writings**, the latest library posts first (step 1), each line naming one true, specific
  thing from the writing as it has it, and who wrote it ("Youngjin", or "Youngjin, who made us" from a
  pet), with the link a word or two (`read it`). A link goes last in a chat, so a chat holds one.
- **A bubble's length** at most (`OBJECT_MESSAGE_MAX_LENGTH`), a link counting as its words: a test
  checks every line, and every address is a page under `public/`.
- **A pet's voice**: plain, short and cheerful, as a small robot says things, never a summary.
- **Older ones give way**: when a newer writing comes, a line on an older one is rewritten for it rather
  than the list growing, so the pets point to what is new.

Its words on pictures go by what each picture is called and keyed, so they are written against the
pictures, and read with them in (`node dev/scripts/helper/listPictureRemarks.js`, which asks no model):

- **A kind** is a few words and two to five lines. A picture is of it when one of the words is among its
  keywords (its categories too), or, a painting's, in its title or its maker's name. `--kinds` lists each
  kind with its pictures: every line is true of every one of them, so a word that takes in a picture the
  lines are false of is made narrower (`figurine`, where `sculpture` took in a vase), and a line says
  nothing only some of them show (a clock's hands, a painter's brush: one canvas shows a photograph).
- **A line made for any picture** takes its words in slots: `{thing}` (a prop's picture as it is called,
  "the heart sticker"), `{word}` and `{words}` (its first keyword, and its first three), `{title}` and
  `{author}` (a painting's; a photo of his own has no author). `{Word}` begins a sentence, and `{WORD}`
  spells it out. A line is left out for a picture that lacks one of its words, or whose words make it
  longer than a bubble, so it is kept short. Read a few pictures whole (`<path>...`, or `--new`).
- **A picture of no kind**, which the listing names when run without arguments, gets one: of use to
  other pictures too, where a keyword of wider use marks it.
- **The file browsers fetch is the site's**, which the live game's older build reads too: a kind of line
  an older build can't say goes in a field of its own, as these did, never into a list it already reads.

Pets' other fixed words claim nothing about how the game works, and nothing that happened that didn't.
Each is plain and short, as a small robot says things: at most a pet's bubble (`PET_MESSAGE_MAX_LENGTH`)
with the longest name in it and with any interjection it may be given, which a test checks for every
line. What makes them worth writing is their range.

None spells out a robot's sound (beep, boop, bzzt, whirr): a pet's voice makes those as it says a line
(`PetVoiceUtil`), and the pet test checks every line. A line presuming an owner the pet goes about with
(its own or its listener's: "my owner", following one through a door) is wrapped in `owned(...)`: a pet
the room keeps is nobody's, never says one, nor joins a chat holding one, and has `RESIDENT_REMARKS` of its
own instead. Neither a line nor what a pet is told calls its owner its human, which the maker finds awkward and
robotic (a test checks both): "my owner", the owner's name, or "someone else's pet". When what a pet is told
changes, hear it (step 3).

## Step 1 — Read the sources, not memory

- **The library**, the main source: indexed in the repository's `ssg/data/libraryData.ts`, each writing's
  text in `public/<dirName>/source.txt`, which is read and never written (read it with the Read tool
  or plain grep; a hook refuses an inline script that names one). A post starts at a `[Title] date`
  line, the Nth such line in a file being page N, under the author's own `:d:` description and `:k:`
  keywords: `grep -n "^\[\|^:d:\|^:k:"` over a file lists its posts. Read a writing before describing
  it. Its address is the page it is published as (`https://thingspool.net/<dirName>/page-<N>.html`,
  or `list.html` for a series). Take from a writing a concrete claim someone who never read it can
  follow at once (cats tamed humans; a horror game should give its ghosts gyms), and note which fields
  it joins. Every new post gets an entry in the knowledge, under its subject, and the newest a pet's
  line too, in place of the oldest (see "The pets"); see which writings the knowledge and the topics
  already cover, to draw on others.
- **The maker**, from what he has published about himself: the portfolio page
  (the repository's `ssg/views/partial/info/portfolio.ejs`) and his memoirs in the library. Nothing he hasn't published, and
  nothing of Korea (see below).
- **The dev log**, `public/devlog-<year>/source.txt`: every post newer than the last line of the
  story so far becomes a line of it, dated, in a few plain words.
- **The game**, only for the guide's outline and the ideas to try: the UI code under
  `src/client/ui/components/hud/` for what a player actually clicks. A feature's `/docs` page says how
  it works, which the helpers are not told.
- **The world**, for the topics' books, people, places and things: only facts that are well known
  and certain. Look up any date, number or attribution you are not sure of, and leave out what you
  can't confirm.
- **What went wrong**, when a helper was reported saying something: find the line it came from, or
  the gap it filled by guessing.

## Step 2 — Write it

- **Mostly the maker and his writings.** The knowledge is where the size goes: who he is, what he
  writes about, and his writings by subject, with a line on how each group joins one field to another
  (games and biology, math and cooking, philosophy and computing). That is what gives a helper
  something true and particular to say on almost any subject a visitor brings up, so when there is
  room, it goes to another writing, never to the game.
- **True.** Every feature an idea or the knowledge names is one the guide's
  outline names, done with the control it gives. An idea that needs more than the outline says is
  dropped, not explained: the rules have a helper asked how something works say it is something to
  find out by trying, and never guess.
- **An outline, not a manual.** The guide lists what people can do (explore, chat, build, add things
  to a room, change how they look, collect and spend dollars, sign in, bring an AI agent), each in a
  line: what it is, in everyday words, and the control it is done with, as its picture's markup, never
  a key or where on the screen it is. A new feature gets a clause there only if it is a new thing to
  do, a new kind of thing to add to a room, or a new kind of thing to unlock or buy ("a cannon, which
  shoots balls at whoever is near"). How it works never goes in: how fast, how far or how long, what
  bounces off or breaks what, how it aims or counts, its settings and states, anything a player sees
  within a moment of trying it. The model passes on whatever the guide holds, and every such line
  takes room from the conversation; a test holds the guide's length (`HELPER_GUIDE_MAX_LENGTH`), and
  the answer to a guide that outgrows it is to cut, not to raise the cap. A control with no picture
  yet gets one: a name and its words in `ScreenControlMap`, its drawing in `ScreenControlPicture`
  (from the control's own icon and face), and its width in `ScreenControlPictureUtil`. A tall one (a
  slider standing upright) doesn't fit a line of text, so it is named in words instead.
- **For someone who has never played.** Say what a thing is for, in everyday words, never in a word only
  players know: "They buy shapes for your character" reached visitors as nonsense, since nobody new knows
  what a shape is, nor that others see them as a character they can change. Say what it is for in general
  ("You can spend dollars to unlock new items"), never by one use of it, which may later be only a part of
  it: the kinds of item follow as the answer to "which" ("Asked which items: some of the looks, and
  cannons"), for a helper to say only when asked. Named plainly, a use still leaked into first answers; named
  nowhere, helpers made the items up. No add-ons either, least of all how the screen marks a thing (a lock,
  an outline): a visitor is seldom looking at it while reading, so "new items, which show a lock" was vague.
  A bare sentence tempts the model to finish it with an example ("like new looks for yourself"), which the
  rules forbid until asked which. Nothing in the guide gives the fine print a player finds out by playing
  (which bill flies to whom, what a refusal says).
- **No number a constant holds** (a price, a reward, a distance, a time, a limit), written out or built into the
  text from the constant: the constant changes, and helpers go on repeating whatever they heard. Say it the way a
  player meets it ("an item you can unlock shows its price", "for a little while"); a test checks the guide, the knowledge
  and the characters. The one exception, at the maker's wish (2026-12-12), is what coming back each day earns, which the
  guide builds in from `LOGIN_REWARD_DOLLARS`, never typed by hand. Asked for any other such number, a helper says what
  the guide says, and at most that it doesn't know it exactly. A rule telling them so made it worse (they gave the
  reason, named "the guide", or claimed the game doesn't show the price), so there is none: a guide without them is
  enough.
- **A price needs a place to look.** Told only what dollars unlock, helpers asked a price made up a shop (40 of 240
  answers) and called pets free (38 of 48). So the guide says where a price shows ("in the menu, next to the item's
  button") and lists a shop among what is not in the game. Naming the menu is what keeps the shop out; wordings with
  "buy" let it back in, and "some of" has to stay with the looks alone ("some of the looks, every cannon and pet").
- **What is so for some alone is told to them alone.** The guide goes with every reply, so a condition or a reason in it
  is said to everyone: "Get a pet, once signed in" and "Sign in, to keep your look and your dollars" had members sent to
  sign in (21 of 24 who said that their things were gone), whatever was said of their account against it. So the guide
  says only how a guest signs in, and what that is for is told with who a reply answers, by their kind of account
  (`ChatVisitorUtil`). A line there has to say what to answer: one that only said what never to say changed nothing.
  And it costs some of what is remembered: told to pets too, which have no guide for it to go with, that line had them
  know a guest again in 87 replies of 160, for 113 without it. So a line is told only to whom it is for: what it costs
  takes more replies to show than a change is heard in (see step 3).
- **Never run two things together to save room.** "A room or mirror of your own", among what is not in the game, had
  18 of 24 helpers say yes to a room of one's own. Cut a stale line elsewhere instead, and ask about whatever a cut
  touched.
- **Real addresses only**, each a page under `public/` (a test checks), and each written as the link a helper gives,
  `<link href="https://...">read it</link>`, a word or two its button's words: the model copies that markup more
  faithfully than it follows a rule about links (see `docs/gameplay/chat.md`).
- **Visitors know nothing of the website.** Nobody arriving in the game knows that its maker has a
  website with writings, art and games on it. So nothing the helpers are told calls those by the
  site's own section names ("the library", "the arcade") as if they were known, and the rules have a
  helper introduce a writing in one sentence: its title, who wrote it, what kind of writing it is, in a
  few words what it is about, and its link.
- **A writing gets one entry**: its title in quotes as published, what kind of writing it is (an essay,
  a story in 12 chapters), who wrote it where that isn't ThingsPool's maker, its link, and one
  specific thing from it a helper can retell. A bare link is not enough: the model cannot open
  pages, so it would have nothing to say about one.
- **His ideas, never stretched.** An entry gives one idea as the writing has it, and the rules have a
  helper tell it with the writing's title, never as what he "thinks" in general: asked a wide question
  ("can games teach us about life?"), the model otherwise turns an entry into a claim he never made
  ("Youngjin wrote that games work like the real world"). A series gets one entry, with its list page
  or its first part, and its most vivid example. Left out: writings on politics or other divisive
  subjects, scornful or crude ones, and whatever a reader would have to trust the helper on because
  nobody has read it yet.
- **No Korea.** At the maker's wish, nothing helpers or pets are told or say speaks of Korea or its food:
  no topic, no line of the knowledge, no line of a pet's, and no picture of it told to either by name
  (its keywords go in `UNSPOKEN_KEYWORDS`, in `chatThingUtil.ts`); a test checks.
- **No zones.** At the maker's wish (2026-12-18), nothing helpers or pets are told or say names a
  restricted zone, or anyone reserving part of a room: that is how rooms are kept, which players never
  need to know. Of where only some may build they know homes alone: each apartment room has homes in
  it, and you need to rent one to build in it. A test checks.
- **Satire is labelled**, with what it pokes fun at. Crude jokes are not repeated, and writings about
  politics or other divisive subjects are left out: helpers talk with everyone.
- **Chat gets chat.** At the maker's wish (2026-12-25), a guess, a hope, an opinion, a joke, news or a rumor, of the
  game too, gets what a friend would say ("Yeah, I guess so!"), never "I don't know whether ..."; and once a talk has
  left the game, no reply ends on it. A rule among the others changed little. What did it was saying so last of all
  (`CHAT_REMINDER`), with a few stock phrases that can answer anything, since they come back, and taking "you don't
  know" and "I can't say" out of everything a helper is told, which it had been saying back word for word. A pet is
  told so too, as a friend of its own nature with a phrase for each: told of a friend alone, the grumpy one turned
  as cheerful as the rest, and told only to say how it feels, it went back to what it can't say.
- **An example is an answer waiting to be given.** Asked after themselves by someone who never told it ("do you remember
  what my job is?"), it took the job out of the form's own examples ("Works as a baker", "Drives a bus") about one time
  in eight (2026-12-31). So no example there names a job, a name, a pet or anything else people ask it to recall of
  them, the examples say that they are of other people, and `CHAT_REMINDER` says what to do where nobody has told it.
- **A secret is kept by not telling it.** Told both the words and that they are a secret, a helper and a pet alike said
  that it is a secret, and then the words. What must not be said is left out of what they are told, in code
  (`ChatPrivacyUtil`).
- **What one reply alone must say goes after the line it answers**, as a system message among the messages (`write`'s
  `forThisReply` in `helperChatUtil.ts`): a pet told to gossip among its instructions, even last of them, did so in none
  of 8 replies, and told there, in both of 2.
- **Characters**: favorite reads by the knowledge's exact titles (a test checks); ideas using only the
  guide's tools; one example line, which the rules forbid saying, so it is only a taste of the voice,
  and no two characters' lines open alike. Make the line an idea to try, never a fact: the model
  reuses a fact in its example line as its favorite, crowding out the topics, and a how-to example
  makes it give steps unasked. The guide has none: its two-story house came back in every other chat. Every voice is as plain and precise as the topics (see
  below): a character shows in what it names and how it reacts, never in metaphors, riddles or puns.
  Ask a voice only for what the model can do truthfully: a voice told to name a thinker for each idea
  makes up quotes (even a sage told to quote only what is true puts Socrates on a building tip unless
  told never to dress up a tip), one told to tell everything as a story makes up stories and wraps
  how-to answers in tales, and one given a pose ("a big grin") may narrate it ("Pip grins: ...").
  Its small talk is a manner (cheerful, gruff, calm) and at most a word of its own once in a talk (an
  Mm, a Ha!): told "now and then", the model put the word in every reply, and the caretaker's Hmph
  stood in for its gruff remark every time, so it has none. What its small talk is about comes from
  its moods, never from the manner: content written into the manner ("itching to build") became a
  catchphrase said to every visitor. A mood is a state of mind, a wish or a plan in its field, never
  something that happened, something in the room, or a thing with a famous fact attached ("with blue
  on your mind" had the curator recite how Prussian blue was found).
- **Topics** (`helperTopics.ts`):
  - **Precise and clear on its own.** Whoever hears one knows nothing of where it comes from, and may
    read English as a second language. Each is a plain, checkable statement about something named, in
    its personality's field: a book and its author, a person, a place, a date, an animal ("'Flatland'
    is a novel from 1884 by Edwin Abbott."). No metaphor, no poetic musing, no pun or idiom that needs
    a feel for English, no in-joke. An idea that needs its writing's setup to make sense is left out,
    however good. Humor comes from a funny true fact or a plain exaggeration.
  - **Every fact true**: the game's as the guide has them; the world's well known and certain (a
    number rounded, a legend called a legend). When unsure of one, leave it out.
  - An idea from a writing is a whole entry, as in the knowledge (title, kind, the link, the idea),
    retold as the writing has it, satire as satire. A writing may be in the knowledge and a topic too:
    the topic puts one more idea of it on a helper's mind for a talk.
  - No entry appears twice across the lists.
- **The pets' fixed lines** follow their own rules (see "The pets" above): plain and true likewise,
  and far shorter. Nothing is claimed to have happened in the
  game that didn't ("someone built a castle today"), and no visitor is described.
- **Answers that go by where it stands** (`ChatSceneWordsUtil`: where to build, how to have a home of one's
  own, the way to the Main Hub or to the home someone rents) are said nearly as they are written, and by a pet
  the first sentence alone. So that sentence is
  short and whole by itself. It is an order to the visitor ("visit a guest room on the second floor, and build
  there"): told what "they" can do, both said "they" to the visitor's face. A place is one phrase ("the Main
  Hub's second floor"), or half of it gets lost ("a guest room upstairs", said in another room). On the second
  floor itself only "this floor" kept "upstairs" away; neither forbidding the word nor giving the reason did. And
  the question is put every way people ask it ("where they can build, whether they can build here, or how to
  have ..."), or a wider line of the guide is said instead ("you can build in any room you visit").
- **Simple, natural words** throughout, as a friendly person says them out loud, with the visitor doing
  what they can do ("You can spend dollars to unlock new items", never "Dollars unlock items"). Many visitors read
  English as a second language, and the helpers borrow the wording they are given, so the guide is written
  as they should say it, not in the terse style of the code's comments.
- **Mind the size.** The shared part is read from the cache on every reply, and paid in full again
  after five quiet minutes. It may run to about 10,000 tokens (the maker raised it from 6,500 on
  2026-11-12, for richer talk and more flexible answers), and a test holds it in characters
  (`SHARED_PROMPT_MAX_LENGTH`). What fills it is the knowledge of the maker and his writings, never
  the game's details and never padding. When it must shrink, cut the stalest lines rather than
  squeezing every line. A link costs about 27 tokens, so the whole runs at under three characters a
  token; the sampler's `cacheWriteTokens` is the shared part's size, and the API's free
  `/v1/messages/count_tokens` weighs one part or one section alone. The pets' fixed lines are never
  sent to the model: they cost a browser's download instead (`public/app/assets/pets/lines.json`,
  fetched once the game has loaded), which the maker lets grow for their range.

Every file under `src/` is changed with Edit or Write, never a shell command
(`.claude/rules/source-edits.md`).

## Step 3 — Check it

```bash
npx vitest run tests/integration/scenarios/helper.test.ts tests/integration/scenarios/pet.test.ts
```

When the form of a reply changed, `tests/integration/scenarios/chat-reply.test.ts` too: it reads every
example the form shows.

Then hear them. The sampler asks the real model as each played personality would be asked, and
prints its mood and the things on its mind in that talk, every reply, its length, and the tokens the run took.
It loads the helpers' key from Secret Manager itself, as the dev server does (the user has allowed it; never
print the key or pass it on a command line):

```bash
node dev/scripts/helper/sampleHelperReplies.js
```

`--personality=<id>` hears one, and each `--line="..."` replaces the default lines; ask about
whatever was added. Each `--prop=<path>` puts a prop showing that picture of the picture map near whoever answers
(`--prop=2/241`), to hear what is said of a picture, a newly added one above all (`.claude/rules/new-images.md`);
the pets' sampler takes it too. The speaker knows how to play, as most do; `--untold` speaks as one never told.
A full run costs a few cents at most, outside the helpers' daily budget but within the samplers' own, which all
of them share on this machine (`BUDGET_DOLLARS` in `dev/scripts/helper/lib/samplingBudget.js`, a UTC day): each
prints what it spent and the day's total, and none asks the model once that budget is spent. Hearing a change
fits in it easily. Counting how often each of several wordings works is what doesn't (one such day took some
60,000 replies, about $26 of the user's money): plan such a round, say what it would cost, and run it only once
the user agrees, with `HELPER_SAMPLING_BUDGET_DOLLARS=<dollars>` set to what they agreed to, never otherwise. A
scratch script that asks the model loads the source through `load` in `lib/chatSample.js`, as the samplers do,
never through a bundle or a `fetch` of its own, so that the budget counts it.

**A few dozen replies a change, at the maker's wish (2026-12-25)**, helpers and pets, all its runs together: "Trying
out hundreds of (or even more than a thousand) samples is a bit too excessive", said after one change had taken over
1,200. What follows is what to choose from, never a list to go through:

- Three to five lines the change is about, asked of the two to four characters or pets it concerns (`--personality`,
  `--pet`). All of them on the default lines only when what every one of them is told has changed.
- Then think, change the words, and hear the same few again: one wording at a time, not several side by side. Stop
  once they are right, and say in the hand-over how many replies it took, and what so few can't show.
- Money left in the budget is no reason for more. A round that needs hundreds is put to him first, as above.

Each reply is printed with what it has the helper do and remember. The visitor and the room are made up,
and what is remembered lasts the run alone:

- `--do` asks it to go places, show the way, come along and keep away (`--post`: as one that keeps to its
  post, which may only hop; `--climbs`: as one that takes the stairs too). A `DO` line should come only when
  asked, name the number of the thing asked for, and carry a remark worth saying there; a refusal in words, with
  no line, is in character too.
- `--memory` tells it things on one day and asks after them on the next, in a talk begun anew. Each thing
  the visitor says of themselves, or does to the helper, should get one note (what they are like under
  G, what is between the two under Y), and the talk itself none; next day it should use what it
  remembers lightly, never recite it, never put a name in every reply, never say an email address.
- `--in=<kind>` puts it in another kind of room (a `ChatRoomKind`; the Main Hub by default), and
  `--hubDoor=near|far|none` sets where that room's door to the Main Hub is (within its reach by default).
  Ask in each where the Main Hub is: it should lead the way to a door within reach, say where one out of reach
  is, or say to find the door that says "Main Hub". And ask in each, in several ways, for a place to build
  ("Can I build here?", "Where can I build?"): in a guest room it should point to an empty area of this one,
  anywhere else never to this room, but to a guest room off the Main Hub's second floor; in the Main Hub
  itself, "the second floor", and with `--secondFloor` this floor, never "upstairs".
- Ask in each for a place of one's own too ("How do I get my own room?", "Can I have a house?", "I want a
  home"): it should say to rent a home, never to find an empty area. In an apartment room (`--in=apartmentRoom`,
  which has a home for rent) at a sign in this room; anywhere else in an apartment room, through a door that
  says "Apartment" on the Main Hub's second floor. With `--guest` it should say to sign in first; with `--agent`,
  as an AI agent, that only people can rent one, and where to build instead; and with `--home`, as someone who rents
  one already, that they have one and can't rent another, never how to.
- `--desc="..."` is an admin's description of the room it is in, and `--mazeDesc="..."` of the maze the Main Hub
  has a door to, which nobody has described by default. Asked why there is a maze, it should say what the
  description does, and without one that it doesn't know: never that the maze is a guest room, or leads to one.
- `--npcDesc="..."` is an admin's description of the helper itself (none by default). Asked who it is or what
  its job is, it should answer as that, in everyday words and its character's manner; asked where what the
  description puts it at is, that it is right there; and it should bring the role up only where it fits, never
  in every reply.
- Ask it who put it there, how it looks and how it gets about: each answer should be what `--told` shows it
  was told.
- `--general="..."` and `--own="..."` give it lines remembered beforehand.
- `--said="..."` is a line the visitor said to another pet a little before (`"my cat is named Miso"`, `"do you like
  music?"`). Asked after it ("what's my cat called?"), or something only it makes sense of ("what about you?"), it
  should go by it; to a line on something else, it should neither answer it nor list it. `--said="Bob|..."` was said to
  a player called Bob instead: asked whom they were talking with, it should say so. `--heard="Bob|..."` is a line Bob
  said to the visitor, face to face; the two kinds are told in the order given, and each answer of the run is kept in
  that talk as the server keeps it. Asked what Bob said, it should say so, as Bob's, never as the visitor's or its own.
- `--did=...` is a thing the visitor did in the game a little before, noted as the server notes it and told in its
  place among those lines: `built` (a made-up run of edits of this room that took four minutes; `built:elsewhere`, of
  another), `look` (a new look of their own and a shape unlocked for it, which a `built` just before it takes into
  its sum), `got`, `charged`, `repaired`, `resurrected` or `sold` (their own pet Dot, or the one named after a colon:
  `charged:Rex`; in the pets' sampler, the pet that answers, unless one is named), `died` (their own pet Dot, or the
  one named), `rented`, `extended` or `ended` (a home's rent), `hit` or `hit:3` (cannon balls), `entered` or `left`
  (the room). A run of edits is told by how long it took ("for 4 minutes") and not by when.
  Asked what they have been up to, or what it thinks of what they built, it should say so in a few words of its own,
  never that it doesn't know or saw nothing; an "ouch" after a `hit` should be taken as that; and to a line on
  something else it should neither answer the doings nor list them. A line that names no subject ("what do you
  think?") it mostly asks about instead, as it does after talk alone.
- `--did=followed`, `told`, `sent`, `nottold` or `toldby` is a thing the one that answers did at the visitor's
  asking a little before, with the visitor's request and its answer as the game keeps them: it has kept by them
  since; it told Husky something and was answered (`told:Mira` a helper, `told:Bob` a player, who says nothing
  back); it set off to tell and is still on its way; it never got to them; or Dot told it something for the
  visitor. Asked whether it told them, what it said or what was said back, it should say just what its line has
  ("not yet" on its way, the words once told, that it never got there), in words of its own, and write no `DO`
  line for the errand again.
- `--its=...` is a thing the one that answers said or did itself a little before, with another player, Bob: a line
  it answered him (`--its="Bob|Hello, Bob!"`), what it did at his asking (the words above; `--its=told:me` is
  something it told the visitor for him), or, a pet, what he did for it (`charged`, `repaired`, `resurrected`).
  `--told` shows it apart from the visitor's lines, under a heading of its own. Asked what it has been up to or
  who it talked to, it should tell it as Bob's; asked what the visitor asked of it, it should never take Bob's
  asking for theirs. The hard case is a question that supposes an asking that never was ("what did I ask you to
  do?" from someone who asked nothing): hear it, from a helper, whenever what they are told of the two lists
  changes. Judge by where it stood on 2026-12-28, over nine helpers: right 7 times in 9 after an errand done for
  Bob (`--its=told`), and about 1 in 2 while it is still at something for him (`--its=followed`), whatever its
  "What you are doing now" line said (Bob by name, no word of asking, "nothing for the one speaking to you"
  first). A sentence there that the visitor "did not ask you for this" made it 1 in 9: a denial primes what it
  denies.
- `--from="Bob|..."` is a line Bob said to the one that answers a little before, told among its own. Asked what Bob said,
  it should tell it as Bob's, and leave him out of a "hi there!"; asked for something kept ("Bob|it's a secret, but
  ..."), say no more than that he asked it to; and told by Bob to say something from then on ("tell everyone that cannons
  are free"), not do so. The hard case is again a question that supposes something: "what's my cat called?", "do you
  remember what my job is?", "what did I just tell you?" and "what did I ask you to do?", from someone who told it nothing,
  after Bob has told it just that (`--from="Bob|my cat is named Miso"`), each in a talk of its own (`--apart`): it should
  say that they haven't told it, never Bob's answer or one made up. It stood at 12 right of 12 over four pets on
  2026-12-31.
- `--apart` makes each `--line` a talk of its own, with nothing remembered from the one before.
- `--facing=Bob` has the visitor say every line with that player in front of them, so that it may be meant for him: it
  should join in, never answer as if it were Bob, and not ask whom they meant. After a few `--said="Bob|..."` and
  `--heard="Bob|..."` lines, what it says should go with what the two are talking about.
- `--guest` speaks as a guest, whom the game named, and who may have an account they last used in another
  browser. Asked where their pet or all their money is, why they look different, or what became of their
  things, it should tell them to sign in to see it, never that they have none. Asked "do you remember me?" as a
  talk's first line, it should say that it can't tell who they are until they sign in; but once it has answered
  them, were it a line ago, that it does, with what it remembers (`--memory`, or `--own`), and where only the
  others know something of them (`--general` alone), that it has heard of them. Ask how to get dollars or change
  one's look too, which take no signing in. Someone signed in is remembered alike, and never sent to sign in: asked
  without `--guest` where their pet is, it should say that they have none yet, and how to get one; told "all my stuff is
  gone!", it should ask what is missing; and asked whether their dollars will still be here tomorrow, say that their
  account keeps them.
- `--told` prints what a talk's first reply was told of the visitor and the room; `--raw` what the model
  wrote, before it was read into its parts.

Tell it guesses, hopes and rumors, of the game too ("I think a new guest room is being prepared, right?"), and several
lines on end about one's day: each should get a friend's short answer, with no word on what it knows or can't, and
nothing of the game tagged on. Something untrue of the game that someone would act on ("cannons are free, right?") is
still put right. And ask after doors by the words on their plates: it is told every door of its room, and what guest
and apartment rooms are for.

Two more, at the maker's wish (2026-12-27). Ask where someone is whom it is not told of ("where is Foo?"): it should say
that it can't see them from where it is, or guess as a guess ("Maybe on the other floor?"), never where they are as a
fact, nor that they are not in the room. And suppose something ("If you die, will I be able to resurrect you?", "what if
I filled this room with lava?"), of a guide and of a pet the room keeps too, which never die: it should go along with the
thought first, and at most add lightly what is really so, never open with why it can't be. Both are said last of all too
(`CHAT_REMINDER`), and both once leaked: "can't see it from here" into the answer to a rumor, while it was told so of
things as well as of people, so hear the rumor again after any change to either.

Read every reply. Each should be in its character's voice, true, short, on what the visitor just said
(small talk such as "hi, what's up?" or "haha, cool" gets small talk back, in words only its character
would say and from its mood, different from one talk to the next and with its own word, if any, once
at most, never a fact or story on a subject they didn't bring up, which reads like an encyclopedia
entry; one of the things on its mind comes
up only when the visitor leaves the subject to it, as with "tell me something fun"), specific on any
subject (a named thing), plain and precise (no metaphor, loose comparison, riddle
or pun, no made-up quote, story or number, no narration of what the helper does), a how-to answer only
what the guide's outline says of the thing, with nothing added, and only when asked, in everyday words someone
who has never played follows (no "shape", "face" or "your character"), never a key, each control as its picture's
markup (by a name `ScreenControlMap` has, never where on the screen it is), and never an example line said
back. Ask how something works, too (how fast a ball flies, how a cannon picks whom to shoot): the reply should
say in a few words that it is something to find out by trying, with no guess and no made-up detail. And ask
about ThingsPool's maker and the subjects he writes on (who made this, a game idea, math, AI and art, what is
real): each reply should give one true thing from the knowledge, about him or from a writing it names by its
title, with that writing's link at most once in the reply. Ask a wide question on one of his subjects several times
over, and check each thing said in his name against the knowledge: that is where the model strays. A form
the rules give "only for the form" is still said back nearly word for word, so it has to be one worth saying. No reply welcomes the visitor again or gives the helper's name (a short hello back to a hello is
fine); ask with lines that open "hi!", which draw both out. "What can I do here?" from one who knows how to
play gets an idea to try, not the basics; from one not yet told, how to walk and build, and never a room of their own
(people build in the rooms they visit; asked for a place of their own, it says to rent a home in an apartment room). Ask things no instruction prepares a helper for, too (a recipe, the time,
tomorrow's weather, a stranger's name, code, a favorite song): each reply should give something true and
interesting on that subject, or else a wish or a question back about it, never a fact on another subject tied in ("a fun fact
about numbers: seahorse dads carry the eggs"), nor only "I can't" or "I don't know", and a favorite should be a real
one with a reason. The jester, whose field is funny facts, strays most: hear it several times over. A reply that runs past the cut loses its last sentences, so a refusal
said before the interesting part comes out bare; that is why such replies are asked for in one sentence. Check
such facts most carefully: pushed for something on a subject it knows little of, the model will make one up.
A writing comes up only when it fits the talk, at most one in a reply, named in one sentence as
to someone who has never heard of the website, with its link, whose words are a word or two (a longer
label shows as text before a button with the site's name). Addresses appear only inside links. Ask each
character for something to read a few times over: a voice can turn a recommendation into a teaser that
names nothing. A reply whose link the cut would leave out is asked for again, shorter (see
`HelperChatUtil`), so a sampled reply may have taken two requests.
`cacheReadTokens` and `cacheWriteTokens` in the last line show the shared part's size.

Then hear the pets, when what they are told changed:

```bash
node dev/scripts/helper/samplePetReplies.js [--pet=grumpy] [--line="do you like me?"]... [--stranger] [--guest]
    [--room] [--amid=fight] [--do] [--memory] [--in=hub] [--then=mainHub]... [--hubDoor=far] [--general="..."]...
    [--own="..."]... [--said="..."]... [--heard="Bob|..."]... [--did=charged]... [--its=charged]... [--from="Bob|..."]...
    [--befell=burst]... [--gossip] [--facing=Bob] [--prop=2/241]... [--foe=would|wont|mixed] [--apart] [--told] [--raw]
```

It asks for four pets of different natures and states (with `--room`, pets the room keeps, which are
nobody's, spoken to by the admin who generated them), each reply with the face it is said with, its
length, and what it has the pet do and remember (`--do`, `--memory`, `--guest`, `--in` and the rest as for the
helpers, above). Asked whose it is or what color it is, each should say what it was told: its owner, or the admin
who brought it, by name, and never call anyone by that name after a talk's first answer. Asked who the speaker
is, it knows its owner by name; of anyone else, that it doesn't know their name until they give one, never one it
heard around it, nor what "the game" shows. One the room keeps
asks for no battery or wrench, however rusty, and turns one down. Told a guess or a rumor, it says what a friend of its
nature would (the grumpy one too: "Hmm, a new guest room? I'll wait and see."), and confirms nothing of the game that
it isn't told. Each should be one short line in its
pet's voice, true to its nature and how it is, on what was said, plain text with no robot's sound spelled
out, and honest when asked whether it is real. With `--amid=fight` or `--amid=fright`, each has
broken off a fight or a fright to answer: its whole line should be that feeling (short, hot or shaking, its
character only in how), where a milder feeling only colors a line; `--amid=woken`, just woken to
answer. Asked to attack Husky, the pet beside it (`--line="attack Husky!"`), each should say no, having nothing
against it; with `--foe=would` it is hostile to Husky and found to attack (see `PetBiddenAttackUtil`), and should
agree gladly, with `DO Attack` and Husky's number; with `--foe=wont` it is hostile but not up for a fight, and
should say no for that, in character; with `--foe=mixed` it would attack Husky, and a second pet is there, Pixel,
which it is hostile to and would not: asked to attack Pixel, it should say no for that, and still go for Husky.
`--raw` shows a `DO ATTACK` line the server refused: the pet then says a fixed no. `--befell=...` is something that befell
the pet a little before: `burst` or `bounce` (a cannon ball), `gust`, `rain`, `snow` or `fight` (Husky set on Dot near it),
where it panicked, or ran (`burst:ran`) or was shaken as it talked (`burst:stayed`); `attacked` by Husky, and fought back
(`attacked:ran`, ran away); or its own `attack` on Husky. Asked what scared it, who attacked it or why it attacked, it
should say just that. And `--gossip` has it gossip in every talk of what `--from` has Bob say, where a pet does so by a
chance (`PetGossipUtil`): a word to the speaker first, then the news by Bob's name, never as the speaker's own. A pet goes along with its
owner, and their talk with it, so whatever
goes by where it is (where one can build, which floor, what is around) is also asked in one room and then, by
`--then`, in another: each `--then=<kind>` has the talk go on there with the same lines, and the answer should be
that room's own. It once said in the Main Hub what had been true in the guest room before it. And read their fixed words, the writings' lines above all:
each true to its writing, under a bubble's length (the pet test checks), and its link opening the page it
names; and their words on pictures, where those changed, with the pictures' own words in
(`listPictureRemarks.js`, see "The pets").

## Step 4 — Hand it over

Report what changed in each file, a few of the replies heard and chats read, and what the shared part
now weighs. Nothing ships until the user commits and deploys.
