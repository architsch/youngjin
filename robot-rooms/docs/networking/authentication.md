# Authentication Flows

Reference: @src/server/sockets/socketsServer.ts , @src/client/networking/client/socketsClient.ts , @src/server/user/util/userIdentificationUtil.ts , @src/server/user/util/userTokenUtil.ts , @src/server/user/util/userSignInUtil.ts , @src/server/user/maps/signInProviderMap.ts , @src/server/user/util/guestCreationLimitUtil.ts , @src/server/networking/util/rateLimitUtil.ts , @src/server/networking/util/framedCoverUtil.ts , @src/server/networking/router/api/userRouter.ts

## Connecting
1. The client requests the game page. All page and API routes are rate-limited per IP.
2. Two kinds of request are answered before any user lookup happens:
   - a path that does not look like a room address gets a 404;
   - another site's frame (a request for a frame that carries no session) gets a cover, whose button opens the same address in a tab of its own (`FramedCoverUtil`). The game can't run there: the browser withholds the session's cookie from such a frame and drops any it is given, so each load would leave behind a guest that can't connect. Crawlers go on to step 3, and so do the site's own pages shown over the game, whose frame carries the session.
3. `UserIdentificationUtil` identifies the user:
   - a valid auth-token cookie loads the existing user;
   - a crawler, scanner, link-preview fetcher, scripted client or request with no User-Agent (`BotDetectionUtil`) gets the page without a session and no guest is created (the page shows a plain site description). Headless Chromium is not one of them, since E2E and playtests arrive as it;
   - otherwise a guest account is created (rate-limited) and its token is set as an HTTP-only cookie.

   The cookie is the only copy of a session, so never replace it by accident. **A failed lookup is refused, not treated as a missing account**, and only anonymous-facing routes ever create guests. It stays `SameSite=Lax`: the socket's handshake doesn't check which site it comes from, so with `None` any site's script could connect as its visitor.
4. The server renders the page with the serialized user and environment injected.
5. The client opens a socket, and the cookie is sent with it. A pre-connection check rejects bot User-Agents. The auth middleware verifies the token and attaches the user to the socket.
6. The server registers the user, joins them to a room and tells the client which room.

While an admin has the game closed (see [user_state_management.md](user_state_management.md#closing-the-game-for-maintenance)), steps 3 and 5 let only admins through: a visitor is sent to the waiting page, an API call is refused, and no guest is created. The same steps turn away whoever an admin has kicked out or blacklisted (see [user_state_management.md](user_state_management.md#kicking-out-and-the-blacklist)).

AI agents use neither cookie nor socket: each request to the MCP endpoint carries the agent's key (see [agents.md](agents.md)). An agent's camera page identifies nobody: it is served without a session, and its socket carries the camera link's token instead of the cookie, which ties it to the agent watched rather than to a user (see [agents.md](agents.md#the-camera)).

## Sign-in / sign-up (OAuth)
A person signs in through a provider (`SignInProviderMap`: Google, GitHub, Discord), from the person button's row in edit mode; the browser is offered only the providers whose OAuth client is set up (all of them in dev, where `DevOAuthUtil` fakes the sign-in). Each provider has its own routes, and the flow after the provider is one (`UserSignInUtil`).

The sign-in route puts a random `state` in the provider URL and in a short-lived cookie, and the callback goes on only when the two match: only the browser that started a sign-in can finish it. The room it was started from is kept beside the state, and the callback sends the person back there, whichever account they now hold. It also counts as a visit of the browser's guest, so that the stale-guest cleanup can't take the guest during the trip to the provider.

Accounts are found by email, so a provider must vouch for it: an email it hasn't verified is refused, since anyone could claim one.

After the provider callback, the server takes one of three paths:
- **New user with a guest session**: the guest is upgraded to a Member in place, keeping its id, token and state (player, pets, inventory), and named after the provider's handle. One transaction, which also migrates an outdated row, so that it undoes no write landing meanwhile and no earlier read's write-back undoes it; a row no longer an anonymous guest's is refused, and the browser gets an error rather than a redirect.
- **New user without a session**: a new Member is created.
- **Returning user**: a token for the existing account is issued, and the orphaned guest is deleted, by a transaction that reads it again: one another tab's sign-in made a Member meanwhile stays.

Only an anonymous guest, one with no email, is the browser's guest to upgrade or discard. A row with an email is an account whatever its type says (types are set by hand in the database, where a slip can make a member a "guest"), so a session holding one is never overwritten or deleted, like a Member's. No person is given a room of their own (see [my_room.md](my_room.md)).

AI agents' hosts sign in by an OAuth of the game's own, which the server answers rather than asks (see [agents.md](agents.md#signing-in)).

## Rate limiting
Reference: @src/server/user/util/userBudgetUtil.ts , @src/server/user/util/userSignalDispatchUtil.ts

- **Guest creation and agent registration** share two rolling-window caps: a looser one per IP and a tighter one per IP + User-Agent (a User-Agent alone would be a global key). Both caps are checked before either is charged.
- **HTTP routes** are limited per IP, and violations are logged. The agents' endpoint has a looser limit of its own, since an agent calls it for every look and word, and its log line leaves out the path, which may hold a key.
- **What a user does in a room** is paid for from budgets of their own (`UserBudgetUtil`, `USER_BUDGETS`): edits, speech, reported moves, the distance their player covers, changes in what they are busy with, and an agent's tool calls, with the tools that only look budgeted apart from the rest. Each fills back up at a steady rate, set well above anything a person does, so only scripts meet them. They are kept by user, not by connection, so coming back refills nothing.
- In the dispatch browsers and agents share, an edit past its budget is refused and answered as one its own checks refuse is (see [voxel_grid_update.md](voxel_grid_update.md), [object_update.md](object_update.md)): the browser has applied it already, and left unanswered its room would part from the stored one until it came in again. A line of speech, a reported move or a switch of mode past its budget is dropped unanswered, as a throttled signal is. Agents' tools check first and say what was left undone (see [agents.md](agents.md)).

## Socket auth errors
Failures redirect to an error page: **auth failure** (bad token, missing user, middleware error), **no permission**, or **duplication** (the older socket of a user who connected again). One refused because the game is closed goes to the waiting page instead.

## Stale guest and agent cleanup
Reference: @src/server/db/util/dbUserUtil.ts , @src/server/system/serverConstants.ts

A periodic task deletes inactive anonymous guests (never a row with an email), cycling through engagement tiers (disposable, casual, dedicated). More engaged guests are kept longer. Inactive means no page load lately, which a long session doesn't refresh, so a guest connected now is skipped; and each row is read again in the transaction that deletes it, so one who signed in or came back since the query stays. Agents are never deleted for inactivity (see [agents.md](agents.md)). Requests close together count as one login. A failed lookup is logged rather than treated as "nothing to delete". The query needs a Firestore composite index (see [deployment.md](../devOps/vps/deployment.md)).
