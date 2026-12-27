# New Images Are Marked New, and Named for Whoever Speaks of Them

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **whenever images are
added to the picture map, they take the New mark from the ones added before them, and what helpers, pets and agents call
each of them, and what pets say of it, is checked, in the same change, unasked.** This page is why, what a batch of new
images gets, and where the line falls. How the images themselves are made and saved is the
[`image-map-sampling`](../skills/image-map-sampling/SKILL.md) skill's.

## Why

The maker, on 2026-12-27, with the first stickers: "images which are marked as "New" must come first in the list of image
thumbnails in PropEditOptions. Later on, if we add yet another set of new images, we will take off the "New" mark from
the ones we are adding now and mark those new ones as "New" instead. The purpose of this is to ensure that the list of
image thumbnails will always show recently added ones first, so as to let the user know that there are new images he can
use." And of the characters: "whenever you are adding new images to the ImageMap, you are also making sure that pets will
be able to react to and/or describe these new images appropriately in their remarks as well as AI chat responses." Of
those remarks, the same day: "add specific remarks for other canvas/prop images, as well as make sure that there are
procedural remarks which use the image's title/keywords as its parameters - in order to further enhance the diversity of
pet remarks."

Nothing fails when either is skipped. A batch without the mark sits wherever the order puts it, and nobody learns of it;
one saved while the last batch keeps its mark leaves two sets called new. A picture is told to every helper and pet by
its title and to every agent by its keywords, and pets' own words on it are made of both, so one titled or keyed
carelessly is spoken of wrongly by all of them.

## The mark

`isNew` on an entry of the manifest (`public/app/assets/pictures/manifest.json`), built into the map (`ImageMetadata.isNew`).

- **A chooser offers the new images first**, each tagged "New", then the others, both in the map's own order
  (`ImageMap.compareOffered`; see [`image_map.md`](../../robot-rooms/docs/graphics/image_map.md)). Agents are offered
  them the same way (`find_pictures` lists them first, marked `new`).
- **It goes by subfolder**, since each is one chooser's list: the objects props show and the paintings canvases show
  each keep their own latest batch.
- **It is no order.** Where an image comes once it is new no longer is the admin's to set, with its categories
  (`adminAssetSettings.json`).

## What a batch of new images gets

Paths here are from `robot-rooms/`, where the game's commands run too.

1. **The mark, by the editor's own command**, once the batch holds up (the skill's Save step):
   `npm run imageMapEditor -- --mark-new <path> ...`, naming every entry of the batch, or `--mark-new` alone in the run
   whose `--save-samples` saves all of it. It marks those and takes the mark off every other entry of their subfolders,
   and rebuilds the map. The manifest is never edited by hand for it.
   - **A batch is all one request adds.** A picture mended or swapped while the batch is still being made is part of it:
     name the whole batch again.
   - **Disabled entries are marked too**: the mark shows once he enables them.
2. **What helpers and pets call each one**: `the <its title, as said mid-sentence>` for a prop's picture, its title and
   author for a painting (`ChatThingUtil`). Read each name as it will be said ("the heart sticker", "the 'welcome'
   sticker"):
   - a title names the thing in a few words, with nothing a sentence can't hold;
   - a word that keeps its capital mid-sentence (a people, a place, a brand) is in `PROPER_WORDS`;
   - a picture of what is never spoken of keeps one of `UNSPOKEN_KEYWORDS` (see
     [`helpers-keep-up.md`](helpers-keep-up.md)).
3. **What agents are told it shows**: its first keywords, its categories aside (`find_pictures`). They name the picture
   by themselves, also where its kind word is its category's name, which the build takes out of them.
4. **What pets say of it, in fixed words**: besides their words on any canvas or prop, a picture comes by lines of its
   own by itself, out of its title and keywords (`src/server/agent/data/petPictureLines.ts`, `PetPictureUtil`). Read
   them as said, a disabled entry's too: `node dev/scripts/helper/listPictureRemarks.js --new`.
   - **The lines made for any picture** take its name, its title and maker, and its first keywords. Each reads right
     with them in, and an object's first keyword is a plain word for it, which a pet says and spells.
   - **The lines of its kinds.** A kind of thing pictures show (a sticker, a clock, food, the sea) is marked by words,
     and a picture is of it when one is among its keywords, or in a painting's title or its maker's name. Every line
     of each kind the listing gives a new picture is true of it: where one isn't, the kind's word is made narrower, or
     the picture's keyword is changed.
   - **A picture of no kind** (the listing without arguments names them), and a new kind of picture, gets a kind of two
     or three lines, written as the [`gameplay-ai`](../skills/gameplay-ai/SKILL.md) skill says. A kind is never for
     one batch alone where a keyword of wider use marks it.
   - **The type's own lines** (`OBJECT_REMARKS` in `petLines.ts`) still fit every picture of the type: one that no
     longer does is reworded.
   - **The lines browsers fetch are written again**, since a test compares them with the server's: by the editor
     itself whenever it rebuilds the map, and after a change to the lines by
     `node dev/scripts/helper/writePetLines.js` (the build, `npm run beforeCommit`, writes them too).
5. **A new kind of picture** (stickers, after everyday objects) is also:
   - **a few words in the outlines** that say what a prop or a canvas shows: the helpers' guide and the agents'
     instructions and tools, by the two keep-up rules;
   - **heard once**, through the real model: `node dev/scripts/helper/samplePetReplies.js --pet=<one> --prop=<path> ...
     --line="..."`, and `sampleHelperReplies.js` with the same options (a disabled entry is told there as it would be
     once enabled), on two or three of the pictures, a handful of replies in all (see
     [`work-fits-the-change.md`](work-fits-the-change.md)). More pictures of a kind already heard are only read, as in
     2 to 4.
6. **Say so** in the hand-over: the entries marked and those that lost the mark, each new name as helpers and pets are
   told it, the kinds each fell under with any kind added, and the replies heard, or why none was needed.

## Where the line falls

- **Only the picture map.** No other image map has a chooser that shows the mark.
- **The last batch stays new until the next one**, however long that is. The mark is never taken off unasked with
  nothing to give it to, and never kept on two batches unless he says so: then `--mark-new` names both.
- **Enabling, staging, disabling or remaking an entry** leaves its mark as it was. He sets it himself, too, in the
  editor (an entry's "New" checkbox), and what he set stands.
- **Its category and its place in the row** are not this rule's: an admin's, in the game, unless the request itself
  names them (see the skill).
- **Whether a batch is enabled** is his: entries are saved disabled unless he asks for them shown.
- **Pets' words on a picture are words alone.** Nothing a pet feels or does goes by what a picture shows: that left with
  the pets' revert (2026-12-25), and comes back at his word alone.
