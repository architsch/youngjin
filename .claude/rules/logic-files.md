# Logic Files and the Code Say the Same

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **a gameplay
system's logic file under `robot-rooms/src/logic` and its code say the same: the file is read before the
system is changed, and whichever of the two changes, the other follows in the same change.** This page is
why, what a logic file is, and how each direction goes.

## Why

The maker asked for them on 2026-12-24, to keep track of the game's logic and to change it from there: a file
for each gameplay system which he reads, edits by hand, and then asks to have applied to the rest of the
repository, "or vice versa".

The first one written for him was a specification: every rule of the system, in a notation of its own, over
650 lines. He turned it down the same day as "way too long and way too detailed". What he wants is "a set of
rough concepts - just a few easy-to-understand logical statements which I will be able to monitor and tune
easily", written in so "human-readable and layman-friendly" a manner "that it won't even need any glossary of
preliminary definitions".

Nothing fails when a file and the code part. And a file found wrong in one statement is trusted in none: it
then tells him nothing, and an edit of his is applied against the wrong picture.

## What a logic file is

- **One file a gameplay system**, named for it: `pet.md` so far. Another is written when he asks for it, in
  the form of the ones there.
- **An outline, never the whole.** The system's main rules: what it keeps count of and how fast that changes,
  what each thing it does begins on, how long that lasts and what it leaves behind, what comes before what.
  Its statements "do not have to cover every single algorithm". A detail goes in only if he would tune it,
  or if a statement would be untrue without it.
- **Short.** `pet.md` is about 220 lines, and may yet get shorter at his word. A session's own change that makes a file much longer has taken on
  details.
- **Plain statements**, each a line or two, in code blocks under plain headings, in the manner of the
  statement blocks in his own writings (the last posts of `public/shards-of-sanity/source.txt`): "A pet has
  a health ...", `IF ... AND ..., THEN ... ELSE ...`, and `WHILE`, `UNTIL`, `UNLESS`, `EVERY` likewise. No
  sentence of explanation, reason or history around them.
- **Nothing to learn first.** No notation section, no glossary, no abbreviation or symbol of the file's own,
  no reference to a rule by its number. A word a statement needs is an everyday one. He named "as defined
  under X" and "between statements side by side" as constructs too strict for it.
- **Only what a keyboard types**: `>=`, `<=`, `!=`, `=`, `+`, `-`, `*`, `/`, `sum(...)`, `->`, and words for
  the rest (`AND`, `OR`). No mathematical symbol, and no mathematical expression where a statement in words
  does.
- **Only everyday units**: seconds, minutes, hours, days, world-space units, degrees, a percentage for a
  chance. None coined for the file, and none of the machinery's (a beat, a reaction time).
- **The numbers it states are the code's**, each once: where two statements would share a number, one gives
  it and the other says so in words ("as long as it does for joy"). A number that goes by a trait is its
  three values, under Low, Medium and High.
- **Nothing of how it is built**: no file, function, type, signal or constant by name, and nothing of
  networking, storage, drawing or sound. A thing the system does bears the code's name for it or one plainly
  near it (`Attack`, "Small talk"), so that a statement is found in the code by its words.
- **What it leaves out**: content (the words a pet says, which picture shows which theme), looks, sounds,
  speeds and places, the exceptions to a rule that seldom matter, and what only the machinery needs (how a
  way is found, how often something is tried again).

It parts from the pages under `robot-rooms/docs` in stating numbers (see
[`documentation.md`](documentation.md)): that rule is not this folder's, and no docs page repeats what a
logic file states.

## Before working on a system

Read its logic file whole, with its page under `docs`: the file says what the main rules are, the page where
the code is. A request in the file's terms ("a cry should take off more sadness") is answered from the file.

## When the code changes

The file changes in the same change, unasked, where the change leaves one of its statements untrue: a number
it states, a condition, an order, a thing the system does that it names. A constant retuned alone counts,
where the file states it.

- **Nothing for what the file never held**: a detail, a refactor, a look, a sound, a wording. A new thing the
  system does gets a statement only where it stands beside those there (a new action, a new thing counted).
- **In place**, in the file's manner, and no longer than the change is.
- **He tunes constants by hand**, so the file may be behind the code when a session opens it. A statement
  found untrue along the way is put right and named in the hand-over. When he asks for a file to be brought
  up to date, the diff of the system's code shows where to look first (`git diff HEAD` and `git log -p` on
  the files its docs page names, back to the file's last change), and each statement it bears on is checked.
- The hand-over says which statements changed, or that the change left the file as it was, and why.

## When he changes the file

He edits a logic file and asks for the edit to be applied.

1. **See what he changed**: `git diff HEAD -- robot-rooms/src/logic/<file>`; where that is empty,
   `git log -p -3 -- robot-rooms/src/logic/<file>` shows what he committed last. A file never committed has
   no diff: ask him which statements, or check the whole file against the code if he prefers that.
2. **Only those statements are his orders.** For each, see what the code does now: one the code already
   agrees with (an earlier session's, in the same diff) needs nothing. The rest of the file is not applied
   anew.
3. **Apply each to the code**: a number to its constant, a condition or an order to the code that decides
   it, a new rule to new code. A statement is rough where the code is exact, so the code keeps the details
   his statement does not speak of. Then all that follows as for any change to the game: its tests, its docs
   page, what agents and helpers are told (see [`agents-keep-up.md`](agents-keep-up.md) and
   [`helpers-keep-up.md`](helpers-keep-up.md)), sized by [`work-fits-the-change.md`](work-fits-the-change.md).
4. **A statement that reads two ways, contradicts another, or asks what the game has no means for** is asked
   about, with the rest applied: a rule is never guessed at.
5. **Tidy the file after**: a number he changed in one place is changed wherever else it is stated, his
   wording stays as he wrote it where it is plain, and what the code ended up doing differently from his
   statement (a value a stored format can't hold, say) is written as it is. The hand-over lists each
   statement of his with what was done about it.

## Where the line falls

- **The code is what runs.** Where a statement and the code differ outside an edit of his, the statement is
  the one that is wrong, until he says otherwise: it is corrected, and the hand-over says so. The file is
  never applied to the code unasked.
- **The code doing more than the file says is no difference between them.** The file is an outline: only a
  statement that is untrue is wrong.
- **The form is his to change.** He said they would "keep adjusting the format until it ends up looking
  good": a request to reshape a file is expected, and this page follows what he settles on.
- **No test compares a logic file with the code**: it would fail at every tuned constant (see
  [`tests-and-constants.md`](tests-and-constants.md)).
- **A change to a logic file alone gets no checks**, like any document; what it brings to the code gets the
  code's.
- **It is under `robot-rooms/src/`**, so it is written with Edit or Write (see
  [`source-edits.md`](source-edits.md)).
