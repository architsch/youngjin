# Chat

Reference: @src/shared/object/util/messageLinkUtil.ts , @src/server/user/util/playerMessageExpiryUtil.ts , @src/shared/object/maps/screenControlMap.ts , @src/client/ui/components/basic/screenControlPicture.tsx , @src/shared/object/maps/objectMetadataEntryMap.ts , @src/shared/object/types/objectTypeConfig/playerObjectTypeConfig.ts , @src/shared/object/types/speakerActivity.ts , @src/client/object/components/speechBubble.ts , @src/client/object/util/playerActivityUtil.ts , @src/client/ui/components/hud/chat/chatTextInput.tsx , @src/client/ui/util/chatInputEditUtil.ts , @src/client/ui/util/chatTypingUtil.ts , @src/client/ui/util/chatFocusUtil.ts , @src/client/ui/util/chatVoiceUtil.ts , @src/client/ui/util/messageLinkOpenUtil.ts , @src/client/ui/components/form/webPageForm.tsx

What a player or NPC says is its `SentMessage`, shown in a speech bubble over it to whoever is near (`SpeechBubble`).

## Messages
- A player's shows at most `OBJECT_MESSAGE_MAX_LENGTH` characters, a pet's `PET_MESSAGE_MAX_LENGTH` (a short line of its own), an NPC's (a helper's whole reply) `NPC_MESSAGE_MAX_LENGTH`. A player's or a pet's past it is refused; an NPC's is cut.
- **Trap**: a player's cap has little room to grow. One key holds every speaker's message, cut at the NPC's cap, so a player's must stay within it; and a room full of players saying the longest messages must still fit `MAX_ENCODED_OBJECTS_BYTES`, which the current cap nearly fills.
- A bubble is as wide as its speaker's type has it, and widened for a message that would otherwise take more than a few lines.
- `:debug`, in any case, is never said: it opens the debug panel where there is one (`DebugPanelUtil`; see [admin.md](admin.md)). Elsewhere it is words like any others.
- The chat's field (`ChatFocusUtil`): where the main pointer is a mouse or trackpad, it keeps the keyboard while it is on screen and no popup or panel is open, so lines follow one another without a click. A click on nothing or on a control gives the keyboard back to it; another field, a frame or a control Tab went to keeps it. On a touch screen a tap focuses it and a line sent lets it go, since a focused field holds the on-screen keyboard up.
- The field glows green while its user is typing, for as long as the dots by their name show it (see below), and throughout voice mode. With the keyboard and some text, every key types or edits, the arrows too; empty, it lets the arrows walk (only the arrows ever walk: see [camera_control.md](../graphics/camera_control.md#input)). Entering edit mode empties it, so a line left half written never holds the arrows back in play mode.
- **Voice mode** (`ChatVoiceUtil`): the microphone at the field's right end writes what is said into the field as the browser's own speech recognition hears it (nothing passes through our server), after what the field holds; a line sent or typed into begins anew. It never takes the field, so no on-screen keyboard rises; on a touch screen the microphone goes, and stops listening, while the field has the keyboard. On across lines and the sessions a browser ends, until pressed again, the field full, a silence, sessions ended at once over and over, a popup or panel, or the page hidden. Left out where the browser has no recognition that works (Brave keeps the interface alone), or where it failed before ever working, but for the user's own refusal. Listening counts as the field in use for the typing dots.
- A player's message clears itself `PLAYER_MESSAGE_EXPIRATION_MS` after it is said, or after its player arrives in a room still saying it (`PlayerMessageExpiryUtil`). The server clears it for the room as its user would, and the user's browser for itself, so a line said just as the last one runs out is never cleared with it.

## What a speaker is busy with
- One key, `Activity`, holds one `SpeakerActivity` at a time, for players and helpers alike. A new state is a new value of it, never a new key.
- **Typing**: dots by the name, last words still up. A person's chat field in use or its microphone listening (`ChatTypingUtil`), an agent's `typing` tool, or a helper or a pet thinking of an answer (a pet's is shown to the room by the server, never kept).
- **Editing**, **Reading**, **Away**: "Editing..." (see [game_mode.md](game_mode.md)), "Reading..." or "Offline..." in place of the message, which shows again afterwards. Reading is a page of the website over the game; Away is the page hidden, as behind another tab, or its connection dropped, held for the page to come back (see [user_state_management.md](../networking/user_state_management.md#a-dropped-connection)); a page in sight but unfocused never counts.
- A browser works out its user's one state, away first, then reading, editing and typing (`PlayerActivityUtil`), and sends it as the signal for that key. Nothing else tells the server a person is typing.
- The server never saves it with the player: each browser tells it again on arrival, and an agent's typing ends with the room.

## Links
- A message carries a link as markup, `<link href="https://...">label</link>`, shown as a button with its label, or else its site's name (`MessageLinkUtil`). A label too long for a button (a title, as models write) is shown as text before the button, which then shows the site's name. Only an http(s) address makes a link; any other is its label, as text.
- Every message is stored canonical (`ObjectMetadataEntryMap`): each bare web address made a link, only a few links to a message, and a link kept whole or not at all. So people, agents and helpers all send links, however they write the address.
- A link counts toward a message's length as its label, never its address.
- The chat input turns an address into a chip once a space follows it, or as it is pasted. A chip is the link, and Backspace takes it whole.
- Clicking a link (`MessageLinkOpenUtil`):
  - a room of this game goes there, after asking;
  - a page of ThingsPool's website shows over the game, in a frame that may open tabs but never navigate the game away (`WebPageForm`); the frame is named, and the site's pages, knowing it by that name, tell the game of a click on a link back into it, which closes the frame, or off the site, which asks over the page before opening a new tab (`WebPageFrameUtil`, the footer in the repository's `ssg/` views): the game can't see into a frame of another origin;
  - anything else opens in a new tab, after a prompt showing the whole address, since a label is whatever its sender wrote.
- The game won't start inside a frame of its own origin (a page in that frame linking back to the game), so a tab never runs it twice as one user.
- Agents speak by a tool, told the markup, and hear what is said as events. Helpers hear what is said near them, or to them by name, or still shows over someone who comes near, stand still facing whoever types them a line while facing them, answer it with addresses only as links, and show typing dots by their name while they think of an answer (see [agents.md](../networking/agents.md#helpers)). A [pet](pet.md#talking-with-people) a line is for answers it instead, in plain text. Both remember whoever they answer, and an answer may set either about something for a while (see [ai_chat.md](ai_chat.md)).

## Pictures of controls
- A message shows a small copy of a control on the screen where it carries `<control name="..."/>` (`ScreenControlMap`), so a helper shows the button it means rather than say where on the screen it is. A name no control has is shown as that name, in text.
- Stored as written there, and counted toward a message's length as the control's words, kept whole or not at all.
- Drawn as the control is, from its icon or words and its face (`ScreenControlPicture`), sized by the text around it and taking no presses. A bubble isn't React's, so each picture is drawn by React once and copied (`ScreenControlPictureUtil`).
- **Trap**: a picture is a copy made by hand, so a redesigned control keeps its old picture. Whenever a pictured control's look changes, change its picture to match in the same change.
- Agents, with no screen, hear a picture as the control's words in square brackets.
- A [pet](pet.md)'s words for what it needs picture the control that gives it.

## A bubble's buttons
- A bubble can show buttons of the browser's own under its words (`SpeechBubbleButton`), one under another, which nobody else sees, each with small print of its own under it, if any, and shows for them alone where its object says nothing. Its object keeps them current; a disabled one still shows. Words of the browser's own may follow them, as large as speech, which change in place, without a new line's bounce. A [rent kiosk](home.md#on-screen)'s are such.
- A bubble may hang from its object's point instead of standing on it, so it never covers what is above.
