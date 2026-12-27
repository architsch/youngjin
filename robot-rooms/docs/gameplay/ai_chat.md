# AI Chat: Memory and Tasks

Reference: @src/server/agent/util/chatReplyUtil.ts , @src/server/agent/util/chatMemoryUtil.ts , @src/server/agent/util/saidLinesUtil.ts , @src/server/agent/util/saidLinesCookieUtil.ts , @src/server/agent/util/chatVisitorUtil.ts , @src/server/agent/util/playerLookUtil.ts , @src/server/agent/util/chatSceneWordsUtil.ts , @src/server/agent/util/helperSelfWordsUtil.ts , @src/server/agent/types/chatRoomKind.ts , @src/server/db/util/dbChatMemoryUtil.ts , @src/shared/object/util/chatSceneUtil.ts , @src/shared/object/types/chatTask.ts , @src/shared/object/types/chatTaskKind.ts , @src/shared/object/types/chatSceneSubject.ts , @src/shared/object/types/chatSceneTie.ts , @src/shared/object/types/helperTask.ts , @src/shared/object/types/petTask.ts , @src/server/agent/util/helperChatUtil.ts , @src/server/agent/util/petChatUtil.ts , @src/shared/object/util/helperBehaviorUtil.ts , @src/shared/object/util/petBehaviorUtil.ts

What a helper or a pet that answers through Claude (see [agents.md](../networking/agents.md#helpers) and [pet.md](pet.md#talking-with-people)) remembers of whoever it answers, what that answer sets it doing for a while, and the face a pet says it with. All ride on the one reply: none costs a request of its own.

## One reply, in parts
| Part | Written as | Read into | Goes to |
|---|---|---|---|
| its words | plain lines | the speech | the bubble |
| the face a pet says them with | at most one `FACE` line | a `FaceExpression` (`CHAT_FACE_WORDS`) | its screen, for whoever plays it |
| what it then does | at most one `DO` line | a `ChatReplyAction`: a kind, and the number of something around it | a `ChatTask`, for whoever plays it |
| what to remember | `NOTE` lines, always | `ChatMemoryEdit`s | the user's row |

- The form (`CHAT_PROTOCOL`) is one text for helpers and pets but for the face, how each is to speak of who it answers, and what only a pet does (`CHAT_PET_TASKS`), which a helper is to turn down as the pets' to give: told nothing of hugs, it made up a reason. It comes after each one's own rules, cached apart from them.
- `ChatReplyUtil` reads a reply. Whatever is none of the marked lines is its words, but for a tool's call, which a model now and then writes by mistake; a marked line it can't make out, or a helper's `FACE` line, is dropped, never said.
- Nor is a model's note on its words: a label before them or their length after them, taken off (the words it meant are said, out of their quotes), or a line holding nothing else. Nor is a line where it thinks aloud about whoever it answers, in the talk's own terms ("the user", "the speaker"), which no character uses. A reply left with no words is answered as one never had: a pet's fixed words, a helper's stand-in.
- The `NOTE` part is asked for every time, "none" included, so that the model weighs it every time; and what it is told ends on a reminder (`CHAT_REMINDER`) of the form, and of answering chat as a friend would, a pet as one of its own nature, since it heeds best what it read last.
- Its earlier replies are shown back to it as written, marks included, which keeps it to the form.
- After its own instructions it is told, anew for each reply: who it answers, what is remembered of them, their talk of late, where it is, what is in its room, and what it is doing now (`ChatSceneWordsUtil`).

## What it is told of itself
- What its own object holds as each reply is asked for, read anew, so an admin's change is told at once:
  - **A helper** (`HelperSelfWordsUtil`): its name, the kind of room it stands in, who an admin's description in its `BehaviorPrefs` says it is (ahead of the rest, as who it is and where it stands in every reply, its character only the manner; nothing when there is none), the admin who put it there, its look in words (`PlayerLookUtil`), and how its `BehaviorPrefs` have it get about (how far it wanders, whether it climbs, whether it goes back to its spot, how long it stands between). A browser sends the same of a helper it plays with its request (`HelperRouter`).
  - **A pet** (`PetChatUtil`): its name, its body's color, its traits, how it is now, and its owner, or, a room's pet, the admin who brought it. Never its sign, which is an admin's alone to know. A fight or a fright it is in is also what it is doing now, and is told once more after everything else, so that it sways the whole line, where a milder feeling only colors it.
- What shows only for a moment (which way it faces, its bubble, its thinking, its face) is left out.

## Memory
- **Where**: `DBUser.chatMemory`, a map of texts. One, under `CHAT_MEMORY_GENERAL_KEY`, every helper and pet shares: what the user is like. Each other is one helper's or pet's own: what is between the two, opening with a line of the days they have talked.
- **Keys**: a helper's by its room and its NPC (by its single-player mode, where a browser plays it); a user's pet's by its owner and itself, so it knows someone in whichever room it meets them; a room's pet's by its room and itself.
- **Who the user is** (name, kind of account, email address, visits, their robot's look in words, their pets' names) is never stored: `ChatVisitorUtil` reads it from the connected user and their player as each reply is asked for, so a sign-in, a new look or a new pet is told at once.
  - A pet is told neither the name, the kind of account nor the address: a model says a name it is told in every line, and told anyone who asked who they are of their account. It is told that it doesn't know the name, unless they gave it one, and that it is none of those around it: told nothing, it called them by one of those. A shared line that names the user is dropped, so that no pet is told it. The one name it has from what it is (its owner's, or the admin's who brought a room's pet) it is told, and a call by it after a talk's first answer is taken out (`ChatReplyUtil.withoutCalling`).
  - A helper is told the address only while `HELPER_TOLD_EMAIL`. Nothing said aloud or remembered holds one: the form forbids it, and both are scrubbed.
  - A guest may have an account, last used in another browser. So one with no pet here who asks after a pet, dollars or a look of theirs, or says they go further back than it remembers, is to be told to sign in to see it.
  - Signing in is a guest's matter alone. The helpers' guide, which goes with every reply, says only how it is done, so a helper is told here, with the kind of account, what it is for, where it answers a guest; where anyone else, never to send them to do it, but, told that something of theirs is gone, to ask what is missing. A pet has no guide, and is told nothing of it.
  - Of someone with no pet, a helper alone is told that they have none; but not of a guest, nor where what their row keeps of them isn't known: in a single-player room, or after a failed read.
  - An admin is told as a member: replies are not fitted to the few who run the game.
- **Asked whether it remembers them**, guest or not, it is to say:
  - that it does, once it has answered them before, however lately;
  - that it has heard of them, where only the others have noted something of them (but for a pet's own owner, whom it knows by itself);
  - to a guest nobody has noted anything of, that it can't tell who they are until they sign in.
- **Changes**: the lines are shown numbered, and a reply asks for a new line, a line put anew or a line forgotten, by its number. A numbered change is made only while the lines are still those the reply was shown; a new line always, the oldest giving way once the text is full. A pet brought back to life is given a line of that by the server, where nothing need give way for it.
- **Limits** (`CHAT_MEMORY_MAX_*`): the lines of a text, the length of a line, and how many helpers and pets keep lines of one user, past which the one talked with longest ago is forgotten. No line holds an email address, a web address or a long number.
- **Reading and writing** (`ChatMemoryUtil`, `DBChatMemoryUtil`): read once and held in memory a while; written in turn with the user's other writes (`DBUserWriteQueueUtil`), each text by its own field, so the rest of the row is left alone. A row that couldn't be read is told nothing of, and never written.
- Agents are remembered as people are.

## Their talk of late
- Whoever answers someone is told their talk of the last few minutes (`SAID_LINES_TOLD_MS`), line by line in the order said, each with when, who said it and to whom (`SaidLinesUtil`). So one that only stood by knows what talk it joins.
- **Their own lines**: to the answerer itself, to the player they faced (`FacedPlayerUtil`), by name, to another helper or pet, or to nobody.
- **What a helper or a pet answered them**: the model's own words alone, never a stand-in, a greeting or a fixed line.
- **Another player's lines**: only those said in front of them, by the player they faced or by one who faced them. A ghost's are told to nobody.
- The lines being answered are left out, since the reply has them already. The mark they come with names the player they were said facing, if any, so that whoever answers joins in instead of speaking as that player.
- **Never in the database**: the lines are held with their connection, told to nobody but whoever answers them.
- **Past a reload, a lost connection or a restarted server** they last in a cookie of the user's browser (`SaidLinesCookieUtil`), which lives as long as the lines are told. The server sends it after each line, for the page to write (`SetCookieSignal`), and reads it as the page connects. It is signed and names its user, so that no page can make up lines or bring another user's. As many of the newest lines go in as a browser takes in one cookie.
- A single-player room's lines, which its browser's own helpers hear, are sent to the server only to be noted here.

## Where it is
- The kind of room (`ChatRoomKind`): the Main Hub, a guest room or an apartment room, where an admin's description of the room marks it as one (see [my_room.md](../networking/my_room.md#room-settings)); else another hub, a room a player made, or a single-player room. Nothing else makes a room one of the three, a door to the Main Hub included.
- The description itself, where it says more than its mark.
- **That it goes through no door**, for a helper and a pet the room keeps, or through none but with its owner, for a user's pet that someone else asks: asked along to another room, it says it stays, and takes them as far as the door, or, keeping to its post, says where the door is. With it, that the room's other floor is no other room, and whether it takes the stairs: told only that it never leaves the room, it refused to go up them, or even to hug whoever asked. A user's pet that its owner asks is told nothing of the kind.
- **Which doors it goes through**: each door that leads somewhere is marked, beside where it leads, as one it never goes through (a helper, a room's pet), or one it goes through only with its owner (a user's pet that someone else asks). Told only in its rules, it promised to come along.
- **What the rooms behind the doors are for**: a guest room to build in, an apartment room to rent a home in, any other to visit.
- What to answer, only to whoever asks it just then, since these crept into talk of anything else:
  - **Where someone may build**, in that room's terms: in a guest room, an empty area of this one; anywhere else, a guest room, whose doors are on the Main Hub's second floor, and never this room. Before either, the [home](home.md) they rent, or one for rent in this room. In the Main Hub it goes by the floor it stands on itself, so that nobody already on the second is sent up.
  - **How to have a room, a house or a home of their own**: by renting one, at a kiosk of this room that has one for rent, or else in an apartment room, through a door on the Main Hub's second floor that says so; a guest is told to sign in first. Whoever rents one already (`ChatAsker`) is told so, how to rent another only while they may, and the way to theirs: led to its kiosk in this room, sent through the door to its room, or told no more than the kind of room it is in.
  - **The way to the Main Hub**. In it, it says so; else the door whose plate says "Main Hub", letter case aside, or the nearest leading there: within its reach it leads them (`DO LEAD`), out of it it tells where the door is; with none, it tells them to find that door.
- A pet's talk goes along with it from room to room, where what it said before may no longer be true, so each line said to it is kept with the room it was said in.

## What is around it
- A `DO` line names where it goes by a number in the scene it was told (`ChatSceneUtil`), observed from the room as whoever plays it holds it.
- Within its reach, the scene lists whoever it answers, first and with no name (left out, they were taken for someone else about), the nearest things placed that it could be sent to (a picture, a lamp, a fan, a cannon, a mirror that reflects, a sign), the homes rented at the room's kiosks, every door, the pets, helpers and people about, and a few places with nothing of their own, told apart by the blocks about them (`ChatPlaceKind`). Then, marked out of its reach (beyond how far it may go, or higher or lower than it steps for one that doesn't climb), the room's other homes and doors and those moving about: told of, but never named by a `DO` line. No thing out of its reach is listed.
- A door is told with where it leads: a room by the mark its description gives it, or else the door's own plate (`RoomDescUtil`), and by that description (`HubRoomUtil` keeps every hub's); a pet with whose it is (`ChatSceneTie`), its owner's name when it is neither the speaker's nor the answering pet's own owner's; a home likewise, or as for rent, one for rent never left out for nearer ones; a pet's own owner with no name, as "your owner", never "your human", which a pet repeats and sounds robotic.
- One that keeps to its post is told so, with everything as out of its reach, and no places.
- The server finds the words (`ChatSceneWordsUtil`): what each is, its name, how far off and on which floor. Another floor is told only of what stands on the room's other storey; a rise within one (stairs, a platform) as a little higher or lower, since a reply repeats a floor as fact. A thing's name is `ChatThingUtil`'s: a painting by its title and painter, an everyday object by its picture's title, a lamp by its light's color, a door by its plate, a sign by its words where they are short and plain. A picture of what is never spoken of (`UNSPOKEN_KEYWORDS`: Korea and its food, at the maker's wish) is told by no name. It is told to tell of nothing else in the room.
- The server observes for its own helpers and for every pet. A browser observes for the helpers it plays, sends the list with its request (`HelperRouter`), and reads the action it gets back against that same list.

## Faces
- Pets alone have them, on their screens: a helper has a player's head, with eyes and no more.
- A `FACE` line is the model's to write where its words carry a feeling of the pet's own (never the speaker's); it stands beside a `DO` line, so a pet may hop looking glad, or keep away looking sad.
- The pet (`PetBehaviorUtil`) shows it in place of its mood's, as long as that would last, or while the task lasts; a start, panic, sleep and an attack still come first. The server sends it with the answer (`PetChatSignal`), and it reaches the room in the pet's shown state.
- Agents see it in `look`, as the pet's `expression`.

## Tasks
- `ChatTaskKind`: going to a thing or a place, leading whoever asked there, joining someone else, following whoever asked, keeping away from them, hugging them (a pet alone), hopping, running about, and giving up the one before. A new one takes the place of the last.
- Whether it does what was asked is the model's to decide, in character: it refuses in its words, for its mood or its character and never for where it is, and writes no line.
- Sent by number to whoever it answers, it follows them; a hug for anyone else is joining them.
- A task begins once the answer is up (a pet's, once it has been read) and runs until it is done, or its time is up (`TASK_MS`, `PET_TASK_MS`). It may end on words: the remark written after the line's bar, said on getting there, or the excuse for leaving off following.
- **Going**: a helper stands where it would to look at a thing, or as near a place as it can get. A way cut short (someone or something in it since) is looked for again; once ways stop bringing it nearer, it says its word where it stands.
- **Leading**: it goes ahead at a pace a person keeps up with, stops where they fall behind, turns to them and calls them on, and goes on once they are near again.
- **Joining**: it goes up to the other and says its remark, which a helper or a pet answers in fixed words, no model asked (`VISIT_REPLIES`, a pet's line for the cue).
- **Played by** `HelperBehaviorUtil` (`HelperTask`) and `PetBehaviorUtil` (`PetTask`), wherever each is played. The server tells a browser the task of a pet it plays with the pet's answer (`PetChatSignal`), and of a helper it plays with the reply.
- **A helper** gives its task up when held, left alone, or left by whoever it leads, follows or keeps from, and stands by while it answers someone or waits on someone typing. One that never wanders only hops, and is told so (see above).
- **A pet** leaves it for whatever is more pressing (see [pet.md](pet.md#behavior)) and takes it up again after, while its time lasts. It shows which it is at until it is done with it (`PetShownState`), and so its next answer, which the server asks for, is never told of a hug that is over.
- Agents see it in `look`: a guide's `doing`, and a pet's action.

## Keeping it current
- A feature that adds something to go to, or a new kind of thing to do, reaches the scene, the tasks and the form in the same change (see `.claude/rules/helpers-keep-up.md`).
- The samplers ask the real model for whole replies, parts and all, and show what each would remember, show and do: `dev/scripts/helper/sampleHelperReplies.js`, `dev/scripts/helper/samplePetReplies.js` (the `gameplay-ai` skill says how).
