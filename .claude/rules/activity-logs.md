# New Kinds of User Activity Are Put to the Maker

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **whenever a feature
gives people a new kind of thing to do in the game, the maker is asked whether it becomes a kind of activity log in the
5-minute history that helpers and pets are told of whoever they answer: none is added unasked, and none passed over in
silence.** This page is why, what a log holds, how to ask, what a yes adds, and where the line falls.

## Why

A helper or a pet that answers through Claude is told the last five minutes of whoever it answers, as one list in the
order it happened: their talk, and among it what they did in the game (see
[`ai_chat.md`](../../robot-rooms/docs/gameplay/ai_chat.md)). The maker, on 2026-12-28, with the first logs: "In order to
provide NPCs/pets with more context on what the user has been up to, I think the Claude API query needs to include the
5-minute history of not only the user's chat messages and their replies, but also the following activities of the user",
and of every feature after them: "you will be asking me whether to add new activity log types for the user's 5-minute
history whenever you implement a new gameplay feature which introduces new types of user activity."

- **Nothing fails when a doing is not logged.** A helper only doesn't know what the person in front of it just did, and
  nobody notices that it could have.
- **Which doings are worth telling is his to say.** A kind of log is sent with every reply to whoever did the thing, for
  five minutes: it is paid for in tokens, it takes the model's mind off their talk, and it is one more thing of a
  person's that goes to Anthropic, which the privacy policy must say. He chose each of the first kinds himself, with how
  little each records.

## What a log holds

The kinds are `ActivityLog`'s (`robot-rooms/src/server/agent/types/activityLog.ts`). The first, his own list of that
day: a room edited, a pet charged, repaired, resurrected or sold, a home rented or its rent extended or ended, a cannon
ball's hit, coming into the answerer's room and leaving it. To that hand-over's question he added a pet got and a pet's
death, and made a new look of one's own character and a shape unlocked for it part of an edit's sum. Later that day he
added what a helper or a pet did because someone asked it to (a task, see *What a helper or a pet did*, below). His
limits on the first kinds hold for every kind after them:

- **A sum, never the details.** A count by type, a name, which of a few things was done. Of an added object's picture:
  "Let's not add further details such as the added object's image keywords, since it will increase the amount of data too
  much"; and of a rent: "No need to record further details such as the room in which the rent took place".
- **Many alike are one log.** Edits "which occurred in succession, without the intervention of any other activity which
  needs to be recorded" are "grouped and summarized as a single editing activity log", and so is whatever else comes in
  bursts (cannon balls' hits).
- **A run of edits is told by how long it took**, recorded "with not a single timestamp, but the total amount of time
  spent - expressed in plain human language (e.g. "for 4 minutes")": the time spent in edit mode over it, all its visits
  to that mode together.
- **Going into a mode is no log.** "merely entering the edit mode, without doing any editing, won't be logged": only the
  sum of what was done there is.
- **One list.** The logs are "listed alongside the user's chat logs (That is, we should have a single shared list of
  events, not multiple)": a log is kept where the lines are (`RecentHistoryUtil`) and told in its place among them.
- **Only what happened.** A log is noted where the server does the thing, once it is done: a refused edit or a purchase
  that failed is none.
- **In a few plain words** (`ActivityLogWordsUtil`), as their talk is told ("they ..."), with no more of where than this
  room or another, and never a word of a restricted zone.

## What a helper or a pet did

A pet sent to tell another pet something did so, and asked a minute later whether it had, answered "Not yet! I'm up to
it!". He proposed the cure himself (2026-12-28): "the AI-responder(NPC/pet)'s behavioral response to the user's message
(e.g. talk-to-target, attack, follow, guide, and so on), too, should be logged as part of the user's `RecentHistory`",
and then "why don't we let each AI-responder(NPC/pet) have its own 5-minute history of its own chat responses and
recent events in which it has been involved?". To the outline put to him he said "Yes, build the history for each
helper and pet", with one condition and one addition, both below.

- **A task is a kind of log** (`TaskLog`): what a helper or a pet did at someone's asking, with who asked, who did it
  and whom it went to. One sent to tell someone is one log that fills in as it goes: on its way, then its word there
  and the word said back, or that it never got to them. A task over in a moment (a hop, a run about) and giving one up
  are not noted. A new kind of task gets its words there (`TASK_WORDS` in `ActivityLogWordsUtil`) in the same change, or
  is left out for being as slight as those: a kind without words is not noted.
- **Each helper and each pet has its own five minutes** (`OwnHistoryUtil`): what people said to it, what the model had
  it answer them, what it did at anyone's asking, what another helper or pet was sent to tell it, what someone did for
  a pet, and a pet's frights and fights. All but the last are the users' own entries, held by both. "I think user-owned
  pets should have their own 5-minute histories, too": a user's pet goes by its owner and its own id, so it keeps them
  from room to room and through its owner's reloads.
- **What people said to it, it may tell others**, at his word of 2026-12-31: "when player A says something to the pet and
  then player B comes over and asks the pet what player A just said, the pet will be able to answer player B correctly".
  Until then a person's words reached nobody but whoever answered them. What he agreed to with it, which the privacy
  policy and the agents' instructions say too:
  - **Only to someone who asks**, but that a pet may also gossip, "although not always (High-sociability pets should have
    higher chance of gossiping than low-sociability pets)" (`PetGossipUtil`). A helper never does.
  - **Nothing private**: no line with an email address, a web address or a long number, and nothing of a player's talk
    with it once they ask it to keep a secret (`ChatPrivacyUtil`). Both are kept from it in code: told a secret and that
    it is one, the model says "it's a secret", and then the secret.
- **A pet's frights and fights** (`PetIncidentUtil`), of the same day: what had it panic or run away, another pet's attack
  on it with whether it fought back or ran, and its own attack on one, unless someone asked for that, which is a task.
  A slight start and a shying away are not noted, and several frights alike in a row are one.
- **Told apart, never as one list.** His condition: "please make sure that the AI responder won't be confused and/or
  interpret its context in an erroneous way, due to the fact that it now has two simultaneous histories (that of the
  user and that of itself)", and again of people's words: "The only thing I am worried about is the problem of "mixing
  people up"". So what it heard, said and did with others is a list of its own, each line naming its player as someone
  else, told ahead of all that is about whoever it answers (`RecentHistoryUtil.describe`). A change to either is heard
  through the model on someone who asks what they asked of it or told it, having done neither (see the
  [`gameplay-ai`](../skills/gameplay-ai/SKILL.md) skill).
- **What its own history holds is his to say**, as the kinds are: a new thing done by, for or to a helper or a pet is
  put to him with whether it is among that one's own minutes too.

## What a change does

Paths here are from `robot-rooms/`, where the game's commands run too.

1. **Notice it.** A feature "introduces new types of user activity" when it gives people something new to do in the
   game, or something new that happens to them: a thing to use, make, break, buy, sell, give, win or lose, that someone
   standing by could remark on.
2. **Ask him**, in the hand-over of the change that adds the feature: a question in a paragraph of its own, naming each
   new kind of activity, what its log would record and what it would leave out, with a recommendation. The feature is
   finished without waiting for the answer.
3. **At his yes**, in that session or the next, the kind is added whole:
   - its shape in `ActivityLog`, and a function of `ActivityLogUtil` that notes it, called where the server does the
     thing;
   - its words in `ActivityLogWordsUtil`, and a word in the form's line on what they did (`CHAT_PROTOCOL` in
     `chatReplyUtil.ts`) and in what agents are told a helper or a pet knows of them (`INSTRUCTIONS` in `AgentMcpUtil`,
     see [`agents-keep-up.md`](agents-keep-up.md)), where those name the kinds;
   - `FORMAT` in `RecentHistoryCookieUtil` raised, since what an entry is has changed;
   - the privacy policy (the repository's `ssg/views/page/static/privacyPolicy.ejs`), which lists what of a person's
     doings is sent to Anthropic and kept in their browser's cookie, with its date;
   - the samplers' `--did` (`dev/scripts/helper/lib/chatSample.js`), with their `--its` where a helper or a pet holds
     the thing too, and a few replies heard on it, as the [`gameplay-ai`](../skills/gameplay-ai/SKILL.md) skill says;
   - a word in `docs/gameplay/ai_chat.md`, and a test only where [`tests-stay-small.md`](tests-stay-small.md) gives
     one.
4. **At his no**, nothing is added, and the kind goes under *Turned down* below with the date, so that it is not asked
   about twice.
5. **A new type of placeable object** is no new kind of activity, only one more thing the edits of a room count: it gets
   its entry in `ACTIVITY_THING_WORDS` in the same change, unasked (what one of them and several are called, or `null`
   for a type nobody places). A test fails on a type left out.
6. **An old kind kept true** is unasked too: a new way of doing what is logged already (another way to edit a room, to
   pay for a pet's repair) is noted by the same log.
7. **Say so** in the hand-over: the question, or in a line that the feature gives people nothing new to do.

## Turned down

- **A cannon switched on or off** (2026-12-28).
- **Dollars come by**, a bill picked up or the reward for coming back (2026-12-28): "too trivial".

A helper or a pet sent to tell someone something, and a pet asked to attack another pet (of which he said "the user's
chat history would provide the related context anyways"), were turned down that day too, and taken up hours later as
tasks (see *What a helper or a pet did*): the talk alone did not tell a pet what had come of its errand.

## Where the line falls

- **Asking is owed, adding is his.** No kind is added because it resembles one he chose, and no question is left out
  because the answer seems plain.
- **Not every change is a new activity.** A new setting, look or sound of a thing, a change to how something behaves, a
  control that moved and a refactor give people nothing new to do. Nor is an admin's tool gameplay: replies are not
  fitted to the few who run the game.
- **What the game already let people do on 2026-12-28** and he did not name was put to him in that change's hand-over.
  He answered that day for a pet got or dead, a look and a shape, a cannon's switch and dollars (see *What a log holds*
  and *Turned down*), and passed over the places visited inside a room and the edits of a single-player room: those two
  are neither added nor turned down. Any of it is asked about again only where a change makes it new.
- **Single-player rooms** are played by the browser alone, and the server sees only the talk and the coming and going
  there. A log a browser would have to report is a different thing to ask him: a browser's word is trusted as the
  server's own is not.
- **Agents are users**: what an agent does is logged by the same calls, and it is told what helpers and pets know of it.
- **Only this history**, and the one each helper and pet has of itself. What a helper or a pet remembers of someone
  from one visit to the next is the model's own notes (see `ai_chat.md`), and what an agent is told happened around it
  is `whats_new`'s.
- **How long the history reaches, how much it holds and its wording** are tuning: his, changed in their one line.
