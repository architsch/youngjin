# First-Time User Experience (FTUE)

Reference: @src/client/ui/util/ftueHintUtil.ts , @src/client/ui/util/ftueActionUtil.ts , @src/client/ui/types/ftueHint.ts , @src/client/ui/util/ftueUtil.ts , @src/client/ui/util/houseRulesUtil.ts , @src/shared/user/types/ftueElementCode.ts , @src/shared/user/util/ftueElementUtil.ts , @src/client/ui/components/overlay/screenCoachMarks.tsx , @src/client/ui/components/hud/topBar/topBarMenu.tsx , @src/server/user/util/userCommandUtil.ts , @src/server/user/util/newcomerSplitUtil.ts , @src/server/user/util/newcomerLogUtil.ts , @src/server/db/types/row/dbUser.ts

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
- **One at a time**: several times a second, `FTUEHintUtil` shows the first in its list (one list for play mode, one for edit mode) whose element isn't experienced and whose moment it is: somebody in front who would hear a line, a line written and left alone, a block just added, a while in edit mode.
- **Each gives up** once it has shown for so long on a page, so that one left undone never keeps the next away. All waits count play alone, not loading, nor time under a popup.
- **Moving comes first**, without the chat's field, which would take the letters of whoever tries to walk by them. What else comes unasked waits its turn: a reward and the prompt to sign in for the hint on the screen, the other hints for a reward, and the top bar's two (its mode switch, its person button), due a while after the user lands in the page's first multiplayer room, for any mark.
- **None** shows under a popup or a panel. How edit mode was opened holds none back, nor does having one's own character selected. In a single-player room the steps have the same diagram, outline and arrow to themselves.
- Whom to talk to is whoever `ChatListenerUtil` finds well in front: a helper or a pet before another player.

## Coach marks
A coach mark is a short bubble beside a control, which it points at unless the control is outlined. An observable holds the active marks (element, target DOM id, text), and `ScreenCoachMarks` renders them.
- Three advertise no element, so nothing records them (see [inventory.md](../gameplay/inventory.md)): a reward's, a day's or a new guest's welcome, green and bouncing, under the dollar count for a while each time one is given; the prompt to sign in, green but still, with a button and an x, there after each dollar a guest gains, for a while or until closed; and a refusal's (`RefusalCoachMarkUtil`), saying why a click came to nothing, over what was clicked, in a short bounce of red light, for a moment or until closed.
- Marks keep the pointer input that lands on them from the room, since a bubble is easily taken for the control it tells of. They sit below popups, and stay on screen by flipping side and clamping to the edges. A refusal's stands above its target, and over any grid it lies in, which its x leaves open.
- Several marks can be active at once, at most one per element.
- Beside the hints' marks, room settings' is scheduled by the UI that owns the button, once it has been offered and unused for a while. It goes when that UI reports that the control is no longer offered (hidden, disabled, or the user left the room); the wait restarts next time.
- A mark whose control is off screen draws nothing meanwhile.
- Entering your own room for the first time shows a welcome popup instead of a coach mark, recorded the same way.

## Experienced
- A control's element is experienced once the user **used it**: opening what it opens is enough, by any route (edit mode however entered, the identity however opened).
- What the hints teach is recorded by `FTUEActionUtil` as the user does it, in the tutorial as anywhere: moving and turning the edit camera **by hand** (never by a push or a door), a line said to somebody who hears it, a block of their own added or removed, edit mode left.
- Showing guidance records nothing, but for the reminder that Enter sends, for whoever sent a line by its button: recorded as it shows, it shows only once.

## Where newcomers start
An A/B test: a new guest starts in the tutorial or, a set share of them, in a hub, where the hints teach the same (`NewcomerSplitUtil`).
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
