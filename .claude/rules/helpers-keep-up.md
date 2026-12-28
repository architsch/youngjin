# Helpers Keep Up With Every Feature

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **when a feature is added or
changed, what the helpers are told and the fixed words they say stay true to it, in the same change,
unasked: in outline only, never how it works.** Its twin for what AI agents can do and read over MCP is
[`agents-keep-up.md`](agents-keep-up.md); most features change that one far more than this one.

## Why

The helpers are the NPCs played as AI guides (see
[`../../robot-rooms/docs/networking/agents.md`](../../robot-rooms/docs/networking/agents.md)). Claude writes their replies
from instructions sent with every reply, and everything else they say is fixed words no model writes. They
know the game only from that text and repeat it to every visitor, and nothing fails when it drifts.

But they are not the game's manual. At the maker's wish (2026-11-12), what they are told is **mostly the
game's maker, his writings and the subjects those join**. Of the game they are told only **an outline**: what
people can do in general (explore, chat, build, change how they look), the kinds of thing they can add to a
room, and the kinds of thing they can unlock or buy. How a feature works is never part of it: people find
that out by playing, and a helper asked about it says so.

## What never goes in

- **Mechanics**: how fast, how far, how hard or how long; what bounces off, breaks, pushes or throws
  what; how a thing aims, chooses or counts; forces, physics and timing of any kind.
- **Settings and states**: every option a thing has, every state a counter or a light shows, what a
  refusal says, what the screen marks with a lock or an outline.
- **Anything a player sees for themselves** within a moment of trying the thing.
- **A number a constant holds** (a price, a reward, a distance, a time, a limit). Said, if at all, the way a
  player meets it ("an item you can unlock shows its price"); a test checks. The one exception, at the
  maker's wish (2026-12-12), is what coming back each day earns: the guide builds it in from
  `LOGIN_REWARD_DOLLARS`, never typed by hand, so it changes with the constant.

The test for a line: would someone who has never played need it to start doing the thing? If not, it
stays out, however new or clever the feature. This holds for the fixed words too, the pets' as well: a
line may mention a feature, never explain how it works.

## What a change touches

Paths here are from `robot-rooms/`, where the game's commands run too.

The instructions Claude replies from, put together in `HelperChatUtil`:

1. **The guide** (`src/server/agent/data/helperGuide.ts`), the outline. It changes only when a change adds,
   removes or renames something on the outline's own level: a thing people can do, a kind of thing to add to
   a room or to unlock or buy, a control something is done with. Then it gets a few words: what the thing
   is, in a clause, and the control it is done with, as its picture. A feature that arrives comes off its
   "Not in the game". A test holds its length (`HELPER_GUIDE_MAX_LENGTH`): a guide that outgrows it has
   taken on details, which are cut, not the cap raised.
2. **The rules** (`RULES` in `helperChatUtil.ts`), how every helper talks. They change only for what every
   reply must handle differently (a new kind of markup or of speaker), never to carry a feature's facts.
3. **The knowledge, the characters and the topics** (`helperKnowledge.ts`, `helperPersonalities.ts`,
   `helperTopics.ts`): every line of the game's story, idea to try, favorite or mood that names the
   feature. A feature worth trying may become one idea there, in the guide's words.

The fixed words:

4. **Greetings and basics** (`HelperBehaviorUtil.getGreeting`, `NpcPersonalityMap`) and the **stand-in
   replies** for when no reply can be had (`REFUSAL_LINES` in `HelperAgentUtil`): every line on how to
   walk, chat or build, or that names the feature, where the change made it untrue. Helpers say nothing
   else unasked: only pets chat among themselves and have a word on the things about them.
5. **A scripted NPC's words** in a single-player mode (its `SinglePlayerModeClientConfig`), where they
   teach the feature.

What they show, and what pets say of things:

6. **Pictures of controls** (`ScreenControlMap`; see `docs/gameplay/chat.md`): helpers write a control
   as its picture, never as a key or a place on the screen. A control they newly name gets a picture
   first (the `gameplay-ai` skill says how); a renamed or removed one leaves no line naming it.
7. **What pets say of a thing** (`petLines.ts`, by the thing's type): a new kind of thing in a room may be one
   they have a word of its own kind on. Of the picture a canvas or a prop shows they have words besides
   (`petPictureLines.ts`), which follow the pictures (see [`new-images.md`](new-images.md)).

What an answer can have them do, pets too (see `docs/gameplay/ai_chat.md`):

8. **What is around them** (`ChatSceneUtil`, with its words in `ChatSceneWordsUtil` and each thing's name
   in `ChatThingUtil`): a new kind of thing in a room that someone could ask a helper or a pet to go to,
   or to show them, is listed there, in words a model can tell it by.
9. **What they can be asked to do** (`ChatTaskKind`, played by `HelperBehaviorUtil` and `PetBehaviorUtil`;
   the form in `CHAT_PROTOCOL`, `chatReplyUtil.ts`): a feature that gives people a new thing to do together
   with a helper or a pet becomes a kind of task for both, with its line in the form and its words for
   agents (`TASK_WORDS`, and `AgentPetUtil`'s for a pet's action). The form says what a reply may do, never
   how the game works.

What they are told someone did, pets too:

10. **What whoever they answer did in the game of late** (`ActivityLog`, noted by `ActivityLogUtil`): a feature
    that gives people a new kind of thing to do is put to the maker as a kind of activity log, and logged only
    at his word (see [`activity-logs.md`](activity-logs.md)). A new type of placeable object gets its words in
    `ACTIVITY_THING_WORDS`, unasked.

## Two more changes that reach them

- **A pictured control's look.** A control a message pictures (`<control name="..."/>`) is drawn by
  `ScreenControlPicture`, a hand-made copy that shares only the control's icon. **Whenever a pictured
  control's look changes** (its frame, face, color, icon or text), **its picture changes to match in the
  same change**.
- **A picture of what is never spoken of.** No helper or pet is told by name of a picture with one of
  `UNSPOKEN_KEYWORDS` (`src/server/agent/util/chatThingUtil.ts`: Korea and its food, at the maker's wish).
  **Whenever a picture of such a thing is added, or its keywords change**, it keeps one of those words, or its
  own is added there in the same change.

## How

1. **Find every line that names the feature**, by its new words, its old ones and its controls' names, not
   only in the guide: the sweep in [`work-fits-the-change.md`](work-fits-the-change.md) is one command for
   this and the agents' side. A line made untrue is rewritten or removed, never left beside a new one; where
   putting it right would take a detail of how the thing works, it is cut, not corrected. A small addition
   to a feature earns no line of its own, only a feature on the scale of cannons or dollars does. Most
   changes to how something behaves find nothing to change, and that is the right outcome.
2. **Write it**, if anything, as the [`gameplay-ai`](../skills/gameplay-ai/SKILL.md) skill says: true, a
   clause or a line, in plain words, minding the size of the part every reply sends.
3. **Check it**: `npx vitest run tests/integration/scenarios/helper.test.ts`, then that skill's samplers.
   When what Claude is told changed, hear it answer questions about the feature, from each character it
   concerns (and `--untold`, when the basics changed); when fixed words changed, read them as they are
   said (the pets' in `petLines.ts` and `petLineMap.ts`; those on pictures with
   `node dev/scripts/helper/listPictureRemarks.js`).
4. **Say so** in the hand-over: what changed in what the helpers are told and say, with a few replies
   heard, or that the change needed nothing there, and why.

## Where the line falls

- A change with no effect a player could notice (a refactor, a speed-up) touches none of this, and a
  purely visual one (a shader, a particle) at most a word, unless it is a pictured control's look.
- A change to how something behaves (a ball that now bounces, a fan that pushes harder, a new limit)
  touches none of it either, unless it leaves a line untrue. It is the agents' instructions that carry
  such things, since agents act on them and have no screen to learn from.
- Helpers describe the game as a person in a browser meets it. What agents can do and read is the other
  rule's.
- The `gameplay-ai` skill says how these texts are written (and the pets', which it keeps too); this page
  says when they change.
