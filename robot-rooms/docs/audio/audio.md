# Audio System

Reference: @src/client/audio/audioManager.ts , @src/client/audio/util/audioTriggerUtil.ts , @src/client/audio/types/audioVoice.ts , @src/client/audio/types/spatialAudioVoice.ts , @src/client/audio/types/bundledClipPlayer.ts , @src/client/audio/types/bundledPhrasePlayer.ts , @src/client/audio/types/streamedClipPlayer.ts , @src/client/audio/types/petVoice.ts , @src/client/audio/util/petVoiceUtil.ts , @src/client/audio/util/petRevivalSoundUtil.ts , @src/client/audio/util/audioContextUtil.ts , @src/client/audio/util/audioStreamUtil.ts , @src/client/audio/util/audioBundleUtil.ts , @src/client/audio/util/spatialAudioUtil.ts , @src/client/audio/weatherSoundSystem.ts , @src/client/audio/util/weatherSoundMixUtil.ts , @src/client/audio/util/weatherExposureUtil.ts , @src/client/audio/types/weatherSoundGraph.ts , @src/client/audio/util/weatherSoundSynthUtil.ts , @src/client/audio/maps/audioBundleMap.ts , @src/server/ssg/builder/audioBundleBuilder.ts , @src/server/ssg/data/proceduralSounds.ts , @src/server/ssg/util/proceduralSoundUtil.ts , @public/app/assets/audio/manifest.json

`AudioManager` plays sound in the browser; the server plays none. Short clips are cut from one bundled file on the static site, downloaded and decoded once; long ones stream from files of their own.

A sound is made by code wherever code can make it, since that ships no recording: by the browser as it plays (the weather), or by the build (most clips). A recording is for a real thing that code can't make convincing (see `.claude/rules/synthesized-sounds.md`).

## Playing
- Each sound is a voice its owner keeps to stop it: a clip once, one clip looping, several in an endless shuffled sequence (each once a round, never one twice in a row), or a phrase of the bundle's clips, each once at its own time, rate and loudness, all scheduled as it starts. Any but a phrase at a fixed volume or at a position in the world, a phrase at a position. A voice may play faster, and so higher.
- A positioned voice's position is its owner's to move as its source does. After each frame is drawn it is heard from the camera (`SpatialAudioUtil`):
  - fading with distance, to silence at its range;
  - quieter and duller for each wall in between: a block the line enters through a drawn face, as the eye would meet it, so a wall hidden from the orbit camera muffles nothing;
  - panned toward the side it is on, never into one ear alone.
- A clip is named by `ProceduralSounds` or the audio manifest. `AudioClipName` comes from the generated map, so a name in neither fails to compile.
- Between rooms, positioned voices stop with the room, and the rest play on. A positioned loop its owner never stopped is reported.

## What sounds
- Gameplay and the UI never call `AudioManager`. They publish what happened, and `AudioTriggerUtil` is the one table of which event sounds as what, as `ParticleTriggerUtil` is for effects.
  - The UI, chat and building make none, whoever builds: no press, popup, panel, selection, tutorial mark or line sent, and nothing put up, taken down, moved, turned, repainted or changed.
  - Others coming and going sound where they do (a door opening, a door shutting), as do the dollars they collect. A ghost is never heard, nor is what a person or a helper says, nor what a helper shows of what it is doing. A pet's words are its voice's (below).
  - An admin also hears a doorbell, alike from anywhere and in a hidden tab too, as someone who is no admin comes into their room (see [admin.md](../gameplay/admin.md)).
  - What the user is given and spends, and their travel, are heard alike from anywhere: a door shutting as they leave a room and one opening as they arrive in any (once the first has shut), dollars reaching the count, the day's reward, and dollars spent.
  - A [cannon](../gameplay/cannon.md) firing, and its ball bouncing or bursting, sound where they happen, fading more slowly than anything else, the shot and the burst the loudest. Two balls bouncing off each other clang once. A cannon that has fired its last turns to scrap with a puff.
  - A [pet](../gameplay/pet.md) sounds where it is: as a battery or a wrench goes into it, as it rams another, as it is taken away, beamed out or broken down, and as it stands there again, brought back to life. Several leaving with their owner sound once.
- One moment is one sound: a sound of something done (travel, dollars spent, the day's reward, the puff of a cannon turning to scrap) plays at once, and is the only one of its moment. Others' coming and going, an admin's doorbell, collected dollars and what cannons do are each their own.
- An object's own sound is its game object's: a fan's wind is a loop from just in front of it, louder and higher the more blades it has, its air above a cannon's gears and its hum below them (`FanGameObject`), and a cannon's gears grind while its barrel turns toward someone, heard from farther off than it fires (`CannonGameObject`). Over a pet's scrap a choir and bells rise for as long as the pet takes to come back to life (`PetScrapGameObject`), and resolve into a last chord as it does: phrases of two clips, each note one of them played at another rate (`PetRevivalSoundUtil`).
- The room's weather is `WeatherSoundSystem`'s, made in the browser as it plays, with nothing in the bundle: looping noise that filters shape, set by the room's settings (`WeatherSoundMixUtil`).
  - The wind is heard whether or not anything falls, louder the stronger it is, in gusts that go by its turbulence. Rain adds its drops: louder the larger they are, none below a smallest size, and from single drops to a steady patter by how thickly and fast they fall. Snow adds nothing.
  - It comes from no one place. A few times a second, `WeatherExposureUtil` listens at places spread round the camera for where the sky lies open (`RoomWeatherUtil`) and how many walls stand in between, which sets how loud, how muffled and from which side it is heard. An orbiting camera outside a room with one color outside it hears only the places inside (see [camera_control.md](../graphics/camera_control.md#the-solid-blocks-in-view-roomsolidsystem)).
  - Only the parts a room's settings need are built, and nothing is while it has no weather.
- A pet's voice is its own too (`PetVoice`, in every browser), softer and nearer than what befalls it, one sound at a time from where it is:
  - each line it begins is said aloud (`PetVoiceUtil`): a babble of its syllables, drawn afresh each time, as many as the line is long, in its own pitch (from its id) and the tune of its face, now and then with a beep or a boop. Asking for a battery, it opens with notes falling and runs down as it speaks. A new line cuts the last short.
  - a feeling it shows with no words (a start, a fright, a temper, falling asleep, a flat battery) sounds a frame later, unless a line said with it voices it instead; a sudden one cuts in on its words, any other is let go while they sound, and none sounds again soon.
  - what it shows as it comes into a room is no change, and sounds nothing.

## When sound is heard
- Browsers keep a page silent until the user does something on it, so the AudioContext is made at once only on a page already used, and else at the first input (`AudioContextUtil`).
- A clip played once is heard now or never: asked for before the page can make sound, or while it is hidden, it is dropped rather than saved up. A loop waits, and starts as soon as it can: a stream once there is a context, a clip of the bundle once it is decoded too.
- While the page is hidden the context is suspended and streams pause, since no frame runs there to keep positions in step with the room. They go on where they were once the page is shown. A stream the browser refuses to start waits for the next input.
- An alarm (an admin's doorbell) is heard while the page is hidden too. It plays in a context of its own, which only a page with alarms makes and which goes on while hidden. While the page is shown, that context also keeps the browser from letting the sound device sleep, since waking it holds up the next sound.
- The bundle downloads while the first room is on its way, so that coming into it is heard if an input has let the page make sound by then. An agent's camera page loads no sound.

## The clips
- SSG's `AudioBundleBuilder` makes them, and writes where each is to `AudioBundleMap`.
- Most are made, not recorded: `ProceduralSounds` describes each as tones and filtered noise under envelopes, in a hall's echoes where it has any, which `ProceduralSoundUtil` renders the same every time. A pet's syllables are among them, each a consonant and a vowel, the vowel a reedy tone whose partials stand where a child's formants would; a babble plays them at other rates, so its formants move with its pitch.
- The audio manifest lists the recordings (the doors, a cash register, a cannon's shot, burst and gears, an anvil struck for its ball's bounce), each by name and file: a WAV file goes in the bundle, and an MP3 file streams from where it is. Anything long has to stream, since the whole bundle downloads before any clip plays and stays decoded in memory.
- The bundle is one MP3, the one compact format every browser decodes (Safari included), at one rate, and stereo if any clip is.
  - Each clip lies between paddings: silence, which takes in what the encoder smears across its edges, or, for a loop, its own other end, so that its seam is encoded as it sounds looping. A loop is resampled as a periodic signal for the same reason.
  - It opens with a click alone in silence. Decoders differ in how much of the encoder's delay they trim, so the client finds the click and shifts every clip by as much as it moved.
- The bundle's file is named by a hash of what it holds (a stream is fetched under one), so a newer map never cuts an older file. The site serves staging and live alike: a new bundle is published beside the old, and the live build goes on cutting its own until a newer one is promoted. The build removes none; one that no build on the server (the backup a rollback restores included) plays and nothing else reads is removed by hand (`dev/scripts/audio/findObsoleteAudio.js` lists them).
- The bundle is encoded only when its samples change, so SSG needs an encoder (LAME, see [local_dev.md](../devOps/local_dev.md)) only then. The map is written only when it changes, since the dev server restarts on it.
- A recording comes with terms: the README in its folder names its source, author and license and how it was cut (a test checks each file is named there), and `THIRD-PARTY-NOTICES.md` lists it. Keep recordings mono, since one stereo clip makes the whole bundle stereo.

## Traps
- A stream plays through a media element, which can't be scheduled: a sequence of streams has a short gap between files, and a streamed loop's seam isn't exact.
- The wall count leaves out the block a point lies in, so a sound placed on a wall's face would carry through that wall unmuffled: a fan's wind sounds from just in front of it.
- Panning is stereo alone: a sound in front of the camera and one behind it sound alike.
