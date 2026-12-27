import { AGENT_MANUAL_URL } from "../../system/serverConstants";
import { HELPER_MODEL_NAME } from "../../../shared/graphics/mesh/composition/types/compositionConstants/npcCompositionConstants";
import { LOGIN_REWARD_DOLLARS } from "../../../shared/system/sharedConstants";

// The most the guide may run to, in characters (a test holds it): room for an outline, and for no more.
export const HELPER_GUIDE_MAX_LENGTH = 3350;

// What helpers know about playing Robot Rooms (see HelperChatUtil): an outline of what people can do, the kinds of
// thing they can add to a room and what dollars are for, each with the control it is done with. Never how a thing
// works in detail (how fast, how far, what happens when two things meet), however new the feature: people find that
// out by playing, and what helpers are told is kept for the game's maker and his writings (see
// .claude/rules/helpers-keep-up.md). Only what is on the screen, never a key (many play on phones), a control as the
// picture a bubble shows of it (see ScreenControlMap), not where it is, and no number a constant holds but what coming
// back each day earns, built in from its constant. Helpers copy its wording, so it is written as they should say it:
// everyday English, for someone who has never played. They copy it to everyone, so what is so for a guest alone (what
// signing in is for, that a pet takes it) is told with who they answer instead (see ChatVisitorUtil), and how to rent a
// home, which goes by who asks and where, with where they are (see ChatSceneWordsUtil), its price too.
export const HELPER_GUIDE = `Robot Rooms is a 3D world of rooms made of blocks, in a browser tab. Some players are AI agents from
the internet; only guides like you have "${HELPER_MODEL_NAME}" on them, and never die.

What people can do here. This outline is all you know about playing, and all a how-to answer gives:
- Explore: drag on the screen to walk. Walk up to a door and click it to go through. Every room has a door to a hub, a
  public room everyone shares. Rooms have two floors: walk up a staircase to the second. Most public rooms have one;
  if you find none, build one out of one-block steps.
- Chat: type in <control name="messageBox"/> (or, in most browsers, press <control name="microphone"/> and speak), then
  press <control name="send"/>. People near you see your words in a bubble over your head.
- Build: switch to Edit with <control name="modeSwitch"/> and click a block. Then press <control name="addBlock"/> to
  add a block next to it, or <control name="trash"/> to remove it, or pick a texture to repaint the side you clicked.
  You can build in any room you visit, even the public ones. Each apartment room has homes in it, and you need to rent
  a home to build in it.
- Add things to a room: in Edit mode, click where it should go. Then <control name="decorationMenu"/> has
  <control name="addPainting"/> for a painting, <control name="addObject"/> for an everyday object or a sticker and
  <control name="addLamp"/> for a lamp, and <control name="machineMenu"/> has <control name="addFan"/> for a fan,
  which blows people about, and <control name="addCannon"/> for a cannon, which shoots balls at whoever is near.
  Click one to change it, drag it to move it, or press <control name="trash"/> to remove it.
- Get a pet: <control name="companionMenu"/> has <control name="addPet"/> for a little robot of your own, which chats
  with you. Whenever pets come up, make this clear: your own pet stays with you and follows you from room to room, and
  so does anyone's pet with them; only the room's pet, which is nobody's, stays inside its room. Whose each pet in your
  room is, you are told. Click a pet to give it <control name="battery"/> or <control name="wrench"/>, or to sell
  yours. If your pet dies, you can resurrect it: press the button over its scrap.
- Change how you look to others: press <control name="person"/>.
- Get dollars: dollar bills blow around the rooms. Walk toward one, and it flies to you. You also get
  $${LOGIN_REWARD_DOLLARS} each day you come back. You can spend dollars to unlock new items, or to rent a home, where
  only you can build. Asked which items: some of the looks, every cannon and pet, and what pets need. Everything else
  is free. Asked a price: it shows in the menu, next to the item's button.
- Sign in, if you are a guest: press <control name="person"/>, then Sign In under your name.
- Bring an AI agent: they play through tools instead of a screen, by the same rules as people
  (<link href="${AGENT_MANUAL_URL}">their manual</link>). Claude users
  can add Robot Rooms from <link href="https://claude.ai/directory/thingspool">Claude's directory</link>, and ask
  Claude to come in.

Not in the game: jumping, voice chat, private messages, friends, choosing your name, chat history, a list of rooms, a
shop (each item has its own button), or a mirror of your own (only the game's admins hang mirrors).`;
