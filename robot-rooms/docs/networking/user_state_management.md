# User State Management Flows

Reference: @src/server/db/types/row/dbUser.ts , @src/server/db/types/row/dbRoom.ts , @src/server/sockets/socketsServer.ts , @src/server/room/serverRoomManager.ts , @src/server/user/serverUserManager.ts , @src/server/sockets/types/userContext.ts , @src/server/sockets/types/socketUserContext.ts , @src/server/user/util/userSessionUtil.ts , @src/server/user/util/seatHoldUtil.ts , @src/server/system/util/maintenanceUtil.ts , @src/server/user/util/kickOutUtil.ts , @src/server/user/util/blacklistUtil.ts , @src/server/user/util/idleDepartureUtil.ts , @src/server/user/util/ipRegionUtil.ts , @src/client/app.ts , @src/client/system/util/firstRoomPreparationUtil.ts , @src/client/system/util/roomResumeUtil.ts

Single-player rooms differ from these flows (see [single_player_mode.md](single_player_mode.md)). Room capacity rules are in [room_population.md](room_population.md). A user is a `UserContext`: a browser's socket, or an agent's requests (`AgentUserContext`), both arriving and leaving through `UserSessionUtil`, so these flows hold for agents too (see [agents.md](agents.md#presence)).

## Where state lives
- **`DBUser`**: last room, player metadata (shared across rooms), inventory and its rewards' bookkeeping (see [inventory.md](../gameplay/inventory.md)), the homes they rent (see [home.md](../gameplay/home.md)), single-player mode, seen FTUE elements, account info and login bookkeeping, where their last visit came from (see [below](#where-a-visit-comes-from)), what helpers and pets remember of the user (see [ai_chat.md](../gameplay/ai_chat.md#memory)), and an agent's key hash.
- **`DBRoom`**: owner and texture pack. Room contents are a separate blob, stored gzipped (`DBFileStorageUtil`); one stored before blobs were gzipped is read as it is.
- There is no per-session snapshot. Players always spawn at a door, and permissions are derived from user + room by `RoomValidationUtil`, so there is nothing to establish or restore per session.

## Choosing the room on connect
- `/`: the user's single-player room if that mode is set, otherwise their last room, otherwise a hub from the [balancer](room_population.md).
- `/:roomID`: that room, skipping a pending tutorial for good, and falling back to a hub if it does not exist or is full. Its id stays in the address bar, and in what reconnections ask for, while the user is on the way there or in it. Entering any other room drops it from both, so neither brings them back.
- `/hub` (the hub keyword in the room's place): a hub from the balancer, skipping a pending tutorial as any named room does. The address goes back to `/` once the user is in the hub.
- A path that names neither a room nor the hub keyword is refused as no page, before a guest would be made (`PageRouter`).

## Changing rooms (no reload)
1. The client sends a room-change request and blocks further requests until it finishes.
2. The server loads the target room (cache or DB, deduplicated across concurrent loads) and checks capacity. If the room is full, the user stays where they are.
3. The server takes the user out of the old room (despawning the player), spawns them behind a [door](../geometry/room_entrance.md) with restored metadata and notifies the client. None of this waits for what is stored meanwhile: the metadata, if it is flushed, the old room, if they were the last one in it, and the last room in `DBUser`.
4. The client loads the room behind the loading screen, which goes with the first frame drawn. The room's objects spawn while its texture pack is still on its way, and no frame is drawn until all of it has come and its [shaders are compiled](../graphics/materials_and_shaders.md#precompiling). Everyone else sees the player wait behind the door for as long as that takes.

A page's first room is a while in coming, which the client spends on what any room needs (`FirstRoomPreparationUtil`): the texture pack most rooms use, the renderer with its shared meshes and shaders, the sounds. No load depends on it: a room that comes sooner makes what is missing by itself.

## Player metadata across sessions
On join, metadata is resolved from: **(1)** an in-memory recent-disconnect buffer, **(2)** `DBUser`, once the user's own writes have landed, **(3)** empty, for a row that is gone.

- **A row that couldn't be read is not an empty one**: the player then arrives without its metadata, marked so, and is never saved over the row, which still holds it (their [pets](../gameplay/pet.md) among it).
- **A user's writes of their row go one at a time**, in the order asked (`DBUserWriteQueueUtil`): the save as they leave, each change of which pets they own, which writes that one key and their dollars in a transaction, leaving the rest alone (`DBPetUtil`), each change of what helpers and pets remember of them, which writes those texts alone (`DBChatMemoryUtil`), and each [FTUE element](ftue.md) they experience. A shutdown waits for them.
- **A cached row is never from before its last write** (`DBCacheUtil`): what a read overtaken by a write returned isn't kept, and a write drops what was cached while it was under way. So the row a page has just read serves its user's arrival as well.

The buffer is filled synchronously whenever a session ends (disconnect, or eviction by a newer socket), before the asynchronous DB write. It covers:
- **Close and reopen**: the reconnect reads the buffer if the DB write has not landed yet.
- **Refresh**: whichever of the new connect and the old disconnect happens first, the buffer bridges them. A new socket evicts the still-registered old one.
- **Duplicate tab**: the old socket is sent to the duplication error page, and the new tab inherits its metadata.

Entries expire after a short TTL.

## A dropped connection
A browser's connection that drops unasked (the network, or a phone freezing the page in the background; not the page ending it, nor the server) leaves its player in its multiplayer room for a while, shown away, for the page to come back to (`SeatHoldUtil`).
- **The same page**, which names itself with every connection, takes the place up again: its context carries the new socket, its player, pets and room are as they were, busy again with what it was, and it is sent the room as it stands, marked as kept, with the server's build. Nobody sees it leave or arrive. A connection of that page the server still holds open is taken over the same way, and ended.
- **The page brings its room up to date in place** (`RoomResumeUtil`): blocks and objects as sent, but for what it plays: the user's own pets, and their player, who stays where the page has them, which it tells the server. Only for the same multiplayer room, from a server of the page's own build, with blocks in the format it reads and the same texture pack; anything else is loaded anew, and a newer build reloads the page (`VersionSyncUtil`). A restarted server holds no place, so a deployment always takes the full way.
- **A single-player room goes on** through a drop: the server holds nothing of it, and the page keeps the room it shows when the server sends it again.
- **Let go at once**: when the wait is over, for another page of the user's, for a page that ends its connection itself (as it is left, or hidden too long: see below), and for a user whose page has gone to sign in, whose drop meanwhile isn't held either.
- **While there is no connection**, the page lets go of moves, which would arrive stale, and keeps the rest to send.
- **The next connection tells how the last dropped**: Socket.IO's reason, the WebSocket's close code, and whether the page was hidden or the browser offline. The server logs it with the device, whether the page took its place up again, and the single-player mode it goes on with by itself (`DropLogUtil`, read by `serverMonitor.js drops`).

## Server shutdown and crashes
- **Crash**: in-memory state is lost. The last DB writes are the recovery point.
- **Graceful shutdown**: all players' metadata is batch-saved, users are removed from rooms and disconnected. Clients poll the health route and reload when it reports ready. Readiness is judged by **status code**, because nginx answers with a gateway error while the app is down (so the poll must be same-origin). A process that is shutting down also reports not-ready. Polling backs off and never stops.

## Closing the game for maintenance
An admin closes the game to everyone but admins with the debug command `shutdown on`, and opens it again with `shutdown off` (`MaintenanceUtil`): the game of the server it is typed on, live or staging. That server runs on meanwhile; its own stopping is the section above.

- **One rule says who is let in**, asked at every way in: a page or an API call (`UserIdentificationUtil`), a socket's handshake and again as its user is registered (the game may close in between), and an agent's registration and calls. No guest is made meanwhile. Signing in stays open, for an admin without a session, and a bot gets the plain page as ever.
- **As it closes**, everyone but admins is sent out, saved as on any departure: a browser to the waiting page, an agent out of its room.
- **The waiting page** (`views/page/dynamic/maintenance.ejs`) is the server's own, unlike the one Nginx shows while the process is down (see [deployment.md](../devOps/vps/deployment.md#the-deployment-window)). It keeps the address a visit was for, and asks the server whether the game is open again. The server holds the question until it is (or for a while, after which the page asks anew), so everyone waiting goes back at that moment.
- **Admins are reminded** by a label under the top bar (`MaintenanceReminder`), since the game looks the same to them. Every page let in is told whether the game is closed, as it connects and at each change.
- **It outlasts the process**: stored in Firestore, and read before the server listens, however long that takes, so a restart or a deploy never opens a closed game. It takes effect even when it can't be stored, which the admin is told.

## Kicking out and the blacklist
An admin kicks a user out of the game from their character, selected in edit mode (`KickOutUtil`), and keeps the blacklist of users who can't come back, by their names (`BlacklistUtil`).

- **Asked about wherever the shutdown is**, and before it: whoever is kept out is sent to the error page of any failed connection, which doesn't say that an admin is behind it, an API call of theirs is refused, and every tool tells an agent so.
- **Kicked out alone**, a user is free to come back: a person by opening the game anew (the page they were kicked out of is never let in again, however it reconnects), an agent after a while. Going back from the error page doesn't count as opening the game: the client notes where it was sent as it leaves (`PageLeaveUtil`), and the game's page sends such a visit there again.
- **Blacklisted**, a user in the game is kicked out at once, and kept out until an admin takes them off the list. No admin is ever put on it, and a user made an admin since is let in whatever it says.
- **The list is of accounts**, stored as one document apart from their rows, so it still holds a guest whose row has been cleaned up. A browser that has lost its cookie comes as a new guest, whom it doesn't know.
- **It outlasts the process** as the shutdown does: held in memory, stored in Firestore, and read before the server listens.

## Where a visit comes from
The country and the city of a person's last visit are kept on their `DBUser`, for admins alone to read in the user's details (`UserDetailsForm`), and never the address they were told by.

- **Told from a file on the VPS** (`IpRegionUtil`), DB-IP's City Lite, so no address leaves the server. A workflow brings a new edition every month (see [deployment.md](../devOps/vps/deployment.md#workflows)). Without the file, as on a developer's machine, no region is known.
- **Never loaded**: `MmdbUtil` reads from the disk the few blocks a lookup needs, since the whole file would push the server past its memory limit.
- **Written with the login** a page load counts, so it costs no write of its own. A visit whose region isn't known leaves the last one.
- **Agents have none**: their requests come from their host's machines.
- DB-IP's license asks for the credit under the details, wherever a region is shown.

## Server upkeep
- **Stale connections**: a periodic check releases, after a grace period, a browser whose disconnect never fired and an agent that has gone quiet, but never a held place, which has a wait of its own (see [A dropped connection](#a-dropped-connection)). The same loop evicts expired buffer entries. A join that finishes after its connection ended is refused, since that connection's release found no room to leave.
- **Idle players** (`IdleDepartureUtil`): the same loop sends out, saved as on any departure, a player who has done nothing for a long while (no input to their page, word, edit, purchase or trip, as `UserSignalDispatchUtil` notes a browser's; an agent's signals are the server's, a pushed body's steps among them, so its calls that act count instead), so that nobody stands in a room for days only watching it. A browser goes to a page that says why and leads back; an agent leaves, and calls that only look don't bring it back (see [agents.md](agents.md#presence)). Never an admin, who may keep the game open to watch over it, a page reading something over the game, or a single-player room, which holds no place among others. A page tells of its user's input (a key, a click or tap, the wheel) now and then, by a signal of its own (`UserInputReportUtil`): its moves count for nothing, since a push moves a player as their keys do, and neither does turning to another tab.
- **Away pages**: a hidden page makes no connection, nor takes a dropped one up again, until it is shown, since a player arriving on it could not walk out of the door (see [room_entrance.md](../geometry/room_entrance.md#spawning)). One hidden for a while in a multiplayer room disconnects itself and reconnects when shown, which puts the user back in their room (`AwayDisconnectUtil`). Only hidden counts: a page in sight is never away, focused or not. An admin's page never is either, so that it can ring as someone comes into the room (see [admin.md](../gameplay/admin.md#admin-only-abilities)).
- **Heartbeat**: Socket.IO's default ping and timeout, long enough for a phone that freezes the page for a moment in the background to keep its connection. A page that is left ends its connection itself; only one that dies silently waits out the timeout.
- **Room auto-save**: dirty rooms are saved in rate-limited batches. When the last user leaves a Regular room, it is saved and then unloaded, after re-checking that it is still empty. Hubs stay loaded.
- **Signal batching**: signals queue per connection and flush on a fixed interval, in the order queued whatever their types. A long batch (a whole room, a crowd's movements) is sent deflated under an event of its own, and the client inflates it before reading it as any other. What a batch says of a room is applied once the client has finished changing to it, in the order received, however long the room takes to load; what is said of a room it is not in is dropped. Players' movements alone skip the wait, since the next one moves them anyway. Some types have a minimum send interval (e.g. room changes and commands). The server rejects signals that arrive too early, and the client retries a few times. An agent's signals become events in its inbox instead, and only its camera pages are queued as a browser is. Each flush first steps agents' bodies, walking helpers and dollar bills, so their moves go out with it.

## User commands
The client sends a command string, and the server dispatches it to a handler (e.g. finish-tutorial, add-FTUE-element). Handlers that modify the user **update the in-memory user as well as `DBUser`**, because the in-memory object serves the rest of the session.
