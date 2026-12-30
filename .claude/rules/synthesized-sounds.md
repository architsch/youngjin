# A Sound Is Made in Code Where It Can Be

The rule in one line, as [`../../robot-rooms/CLAUDE.md`](../../robot-rooms/CLAUDE.md) states it: **a new sound is made
by code, in the browser as it plays or by the build, and not shipped as a recording, wherever that helps performance and
saves memory and bandwidth; a recording is for what code can't make sound real.** This page is why, the order the ways
are tried in, what a sound made in the browser owes, and where the line falls.

## Why

The maker asked for the sound of a room's wind and rain (2026-12-30) on one condition: "tell me if the implementation of
any of the aforementioned features will degrade performance (or memory efficiency) significantly. I would rather not
have them if there is no way to implement them efficiently." They were made in the browser, of noise and filters, with
no audio file. His answer: "Thanks for making the sound synthetic rather than file-based; that's exactly the sort of
approach we should take wherever it helps improve performance and save memory/bandwidth", to be written down here "so as
to continue developing in this manner whenever it is deemed appropriate."

What each way of having a sound costs (see [`audio.md`](../../robot-rooms/docs/audio/audio.md)):

- **A clip in the bundle**, recorded or made by the build: every visitor downloads the whole bundle before any clip
  plays, and it stays decoded in memory while the page is open, whether or not that clip is ever heard.
- **A stream**: a file of its own, fetched when it plays.
- **A recording**, either way, is one sound, which follows no setting, and comes with someone else's terms to keep (see
  [`license-files.md`](license-files.md)).
- **A sound made in the browser** downloads nothing, is there only while it is heard, and follows every setting it is
  made from. It costs work on the audio thread, which is measured.

Nothing fails when a recording goes in where code would have done. The bundle only grows, for everyone.

## The order the ways are tried in

For each new sound, the first of these that sounds right:

1. **Made in the browser as it plays**, of the page's own audio nodes, as `WeatherSoundSystem` makes the weather: a
   sound that lasts, or that changes with a setting or with the world while it is heard (an ambience, a rush, a hum, a
   tone). As a file it would be the longest in the bundle, or one file for every value of its setting.
2. **Made by the build, into the bundle** (`ProceduralSounds`): a short cue of tones and noise, heard as one event. It
   costs a fraction of a second of the bundle and nobody's terms. More sounds come of few clips played at other rates
   and times (a pet's babble, the chord it comes back to life to), not of more clips.
3. **A recording** (the audio manifest): the sound of a real thing that neither makes convincing. Of the doors as code
   made them he said (2026-11-09) that they "don't really sound like a real door", and they have been recordings since,
   like the other real things the manifest lists. A long one streams.

## What a sound made in the browser owes

- **Nothing while there is nothing to hear**: no node and no sample is made before the sound is wanted, only the parts
  it needs are, and all of it is let go when it ends.
- **Little to work out**: short samples made once and played over and over, and values set once a frame or more
  seldom. Never work for each sample on the page's own thread.
- **Its cost, measured** in the running game and told in the hand-over: the audio thread's load (Chrome tells it:
  `WebAudio.getRealtimeData`, over the DevTools protocol), the memory its samples take, and how long it takes to start.
  The weather's, as first measured, are the yardstick: under one percent of the audio thread, under two megabytes, and
  about a frame.
- **His ear.** No session hears what it made. Examples of it are rendered to files for him, through the real nodes,
  with the constants to tune named; and where it is a close thing, a recording is offered beside them.

## Where the line falls

- **Only new sounds.** Nothing the game has is remade for this rule: a recording stays until he asks for another.
- **Right comes before cheap.** A sound code can't make convincing is a recording, whatever that costs. Where a session
  can't tell, the sound is made by code first, if that is quick to try, and put to him with the other way offered.
- **"Wherever it helps".** Made by code is no gain where it costs more than the file would: heavy work in every frame,
  or a long sample worked out while the page loads. Then the file.
- **It adds no sound.** What sounds at all is `audio.md`'s (*What sounds*) and his to say. This page is only how a
  sound that is wanted gets made.
- **Beyond sounds**, his word reaches as far as "the sort of approach": what code can make as well as a file would (a
  pattern, a shape, an effect) is made in code where that helps the same three things. It sets aside no word of his on
  what a thing must be: a photograph, a picture of his own, a recording of a real door.
- **Say so** in the hand-over: how each new sound was made and why, with what was measured.
