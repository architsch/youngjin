# First-Time User Experience (FTUE)

Reference: @src/client/ui/util/ftueHintUtil.ts , @src/client/ui/util/ftueActionUtil.ts , @src/client/singlePlayer/util/editLessonUtil.ts , @src/client/singlePlayer/util/editLessonStepUtil.ts , @src/client/singlePlayer/util/editLessonFaceUtil.ts , @src/shared/voxel/util/editLessonSpotUtil.ts , @src/server/voxel/util/editLessonSpotServerUtil.ts , @src/client/ui/types/ftueHint.ts , @src/client/ui/util/ftueUtil.ts , @src/client/ui/util/houseRulesUtil.ts , @src/shared/user/types/ftueElementCode.ts , @src/shared/user/util/ftueElementUtil.ts , @src/client/ui/components/overlay/screenCoachMarks.tsx , @src/client/ui/components/hud/topBar/topBarMenu.tsx , @src/server/user/util/userCommandUtil.ts , @src/server/user/util/newcomerSplitUtil.ts , @src/server/user/util/newcomerLogUtil.ts , @src/server/db/types/row/dbUser.ts

The FTUE shows people, in the rooms they play in, what they haven't done yet: moving, talking and editing a room a step at a time, which the [tutorial](single_player_mode.md) teaches too, and what nothing else on screen explains (the room can be edited, your character can be customized, your own room is yours to build in, where room settings live, Enter sends a line of chat). Each is an **FTUE element**, and once it is *experienced*, its guidance never appears again. Tools already visible in a selection menu get no coach mark.

It goes by **what someone has done**, never by how they came. Whoever played the tutorial through has done all it teaches, so sees none of that; whoever skipped it, came by a room's link or was started in a hub (see [Where newcomers start](#where-newcomers-start)) is shown it as they play. It leaves nothing for a helper to explain, as nobody has to talk to one.

One element has no guidance here: `Basics`, having been told how to walk and build. The tutorial's last lesson records it, and so does the server when a helper first tells someone (see [agents.md](agents.md#helpers)), so that no helper tells them again.

## House rules
Before anything else, every user is told once that offensive behavior can get them removed (`HouseRulesUtil`), so that an admin may [kick someone out](user_state_management.md#kicking-out-and-the-blacklist) without another word. The popup opens in whichever room they first come to, the tutorial or any other. Whoever played before it existed sees it at their next visit.
- **Only its OK closes it**, and is what records it: no x, Escape, back gesture or click beside it. Left unanswered, it is there again at the next page load.
- **What comes unasked waits for it**: the hints and their clocks, a reward, helpers' greetings (the tutorial's receptionist's too). Nobody walks under it, or under any popup, so the tutorial's first step can't pass unseen.
- The site's terms of service, the agents' instructions and their manual state the same rule.

## Hints
A **hint** (`FTUEHint`) teaches one element on a multiplayer room's screen, by a gesture diagram, a coach mark, an arrow, or an outline on the control to use.
- **One at a time**: several times a second, `FTUEHintUtil` shows the first in its list whose element isn't experienced and whose moment it is: somebody in front who would hear a line, a line written and left alone, a room's chat gone quiet for a while, a later visit played for a while.
- **Each gives up** once it has shown for so long on a page, so that one left undone never keeps the next away. All waits count play alone, not loading, nor time under a popup.
- **Moving comes first**, without the chat's field, which would take the letters of whoever tries to walk by them. What else comes unasked waits its turn: a reward and the prompt to sign in for the hint on the screen, the other hints for a reward, and the top bar's two for any mark.
- **The mode switch's** is due once the user has been in a room for a while with no chat going on: a letter typed, a line sent and a helper's or a pet's answer each start the wait anew. **The person button's** is due on a later login alone (the page is told which login it belongs to, so a reload is no later visit), once that visit has been played for a while, which edit mode starts anew.
- **None** shows under a popup or a panel, nor in edit mode, which has its lesson instead. In a single-player room the steps have the same diagram, outline and arrow to themselves, as the lesson's have.
- Whom to talk to is whoever `ChatListenerUtil` finds well in front: a helper or a pet before another player.

## The editing lesson
Whoever opens edit mode by its switch in a multiplayer room, without having learned editing, is taken through the [tutorial](single_player_mode.md)'s own editing steps there, with their headlines, marks and locks: turning the view, selecting a face, painting it, building a block on it, taking that block out, painting the face back, leaving the mode. `EditLessonStepUtil` makes the steps for both, and `EditLessonUtil` plays them here.
- **Owed until done.** Only the end of its last step records it, as the element for leaving edit mode, which the tutorial records as the mode is left there. Given up before that (the room left, the page closed, too long a wait), it begins anew the next time the switch opens the mode.
- **The face** is chosen as the mode opens (`EditLessonFaceUtil`): the nearest to where the mode would have opened, so in front of the user where that can be, which they may paint and build on, with nothing on it and another face beside it to open on. With no such face within reach the mode opens as usual, the lesson still owed.
- **Its spot is the learner's alone** meanwhile. The browser proposes its best faces and the server keeps the first it can (`EditLessonSpotUtil`), answering which; no step after the first begins before that answer. Nobody else may add, take out, move or paint a block in the face's block or the cell built on, until the lesson ends, its user leaves the room or a time limit passes. Only someone who still owes the lesson is kept a spot. Others' browsers aren't told of it: an edit refused there is put right as any refused edit is.
- **The person button opens no lesson**: it opens edit mode on the user's own character, and is hidden while a lesson runs.
- A script spares its user the lesson through the setup bridge (see [workflow.md](../testing/playtest/workflow.md)).

## Coach marks
A coach mark is a short bubble beside a control, which it points at unless the control is outlined. An observable holds the active marks (element, target DOM id, text), and `ScreenCoachMarks` renders them.
- Three advertise no element, so nothing records them (see [inventory.md](../gameplay/inventory.md)): a day's reward's, green and bouncing, under the dollar count for a while each time one is given; the prompt to sign in, green but still, with a button and an x, there as a bill a guest collects brings what they hold to enough, for a while or until closed; and a refusal's (`RefusalCoachMarkUtil`), saying why a click came to nothing, over what was clicked, in a short bounce of red light, for a moment or until closed.
- Marks keep the pointer input that lands on them from the room, since a bubble is easily taken for the control it tells of. They sit below popups, and stay on screen by flipping side and clamping to the edges. A refusal's stands above its target, and over any grid it lies in, which its x leaves open.
- Several marks can be active at once, at most one per element.
- Beside the hints' marks, room settings' is scheduled by the UI that owns the button, once it has been offered and unused for a while. It goes when that UI reports that the control is no longer offered (hidden, disabled, or the user left the room); the wait restarts next time.
- A mark whose control is off screen draws nothing meanwhile.
- Entering your own room for the first time shows a welcome popup instead of a coach mark, recorded the same way.

## Experienced
- A control's element is experienced once the user **used it**: opening what it opens is enough, by any route (edit mode however entered, the identity however opened).
- What the hints teach is recorded by `FTUEActionUtil` as the user does it, in the tutorial as anywhere: moving and turning the edit camera **by hand** (never by a push or a door), a line said to somebody who hears it, a block of their own added or removed. Edit mode left is recorded that way in the tutorial alone: a multiplayer room records it as its editing lesson ends.
- Showing guidance records nothing, but for the reminder that Enter sends, for whoever sent a line by its button: recorded as it shows, it shows only once.

## Where newcomers start
An A/B test: a new guest starts in the tutorial or, a set share of them, in a hub, where the hints and the editing lesson teach the same (`NewcomerSplitUtil`).
- The user's id alone decides, so it is the same on every connection and nothing is stored.
- In it are only guests on their first login who owe the tutorial and have been neither through it nor in a room. A room's link and a browser that has finished the tutorial leave someone out.
- As each leaves, `NewcomerLogUtil` logs where they started, how long after arriving they last gave the page input and came to a multiplayer room, and what they did of what the game teaches. A connection soon back goes on with the same visit. `serverMonitor.js newcomers` compares the two (see [workflow.md](../testing/playtest/workflow.md#servermonitorjs)).
- **Trap**: changing what either half is shown makes a new test. Count anew from the day it is live.

## Storage
- Experienced elements are one string on the user record, **one letter per element**.
- **Positions are permanent**: a retired element leaves a reserved gap, because shifting positions would change what returning users are credited with.
- **Only letters are allowed** (the server enforces this), because the user record is embedded verbatim in the page.
- The client updates its local user immediately and sends the add-element command. The server validates, ignores duplicates, and updates the in-memory user and `DBUser` (see [user_state_management.md](user_state_management.md)).
- An element the server records itself (`Basics`, by a helper) goes the same way, in-memory user first; the client's copy has it from the next page load.
- Older records migrate to an empty string, but for whoever had been in a multiplayer room, who is credited with what the hints teach. The restart-tutorial debug route also clears the record.
