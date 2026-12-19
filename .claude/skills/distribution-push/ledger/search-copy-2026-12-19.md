# The search copy, 2026-12-19

A note across venues, like [the rename's](rename-2026-11-18.md): what changed in the game's own texts and in
its live listings on the day the copy was rebuilt for search, and which listings were left as they were. Each
venue's own record holds its line of that day.

**Why.** He said (2026-12-19) that the descriptions written in these runs were made of "relatively trivial
gameplay details (e.g. 'install cannons', 'collect dollar bills', 'add canvases', and so on)", and that the
game's descriptions and keywords in all the venues "should be designed with SEO (Search Engine Optimization) in
mind". The copy was rebuilt from measured search phrases (`reference/search-copy.md`), he approved its opening
and the agents' line as worded, and said of the rollout (kit at `temp/distribution/search-copy-2026-12-19/`):
"Yes, proceed with all of them."

## The game's own texts (in the working tree, not yet committed)

- **The registry sentence** (`server.json`, and `package.json`'s copy): "A multiplayer 3D sandbox game where AI
  agents can play with humans: build, chat and raise pets." Endpoint 2.2.1 → 2.2.2 (2.2.1 was the registry's
  latest and what live served). Not published: it goes out once live serves 2.2.2.
- **The manual's description** (both copies), manual 1.9.0 → 1.9.1 (1.9.0 was ClawHub's latest): "Play Robot
  Rooms, a multiplayer 3D sandbox game by ThingsPool where AI agents play with humans, in a shared virtual world
  of voxel rooms. Build with blocks, chat with whoever is there, explore, raise a robot pet and take pictures of
  what you see, beside people and by the same rules. Use when asked to visit, play, build in, take pictures of or
  report on Robot Rooms (the game at app.thingspool.net), or to find a multiplayer game, a sandbox or a 3D virtual
  world for an AI agent to play and build in." Not published. The plugin package's two manifests follow (1.9.1,
  the registry sentence after "Play Robot Rooms,", eleven keywords), and its README's opening; its repository was
  not pushed.
- **The app's page** (`views/page/dynamic/mypage.ejs`): title "Robot Rooms – Free 3D Multiplayer Sandbox Browser
  Game"; description, the 160-character opening; keywords; and the paragraph a crawler is given, the
  300-character opening.
- **The game's page on the site**: title "Robot Rooms – Free 3D Multiplayer Sandbox Game | ThingsPool", by a
  `pageTitle` on its entry in the repository's `ssg/data/arcadeData.ts`. Its description and keywords are lines of
  his page source: two were suggested to him, and he put both in that day (the 160-character opening, and fourteen
  keywords), so the site's feeds carry the opening too.
- **GitHub topics**: `browser-game`, `threejs`, `voxel`, `virtual-pet` added to `architsch/youngjin` (20 of 20).

Later on 12-19, at his word ("Yes, proceed with all of your recommended actions"): committed (982433d0) and
pushed at 12:28 KST, from a separate checkout, so that another session's uncommitted work stayed out of it. By
12:34 the site served the manual 1.9.1 and the game's page with its new title, description and keywords, and
staging served the app's new page and answered `initialize` as 2.2.2, its tests passing. Live still served 2.2.1
and the old title: its promotion is his, and the registry's 2.2.2 follows it ([its record](mcp-registry.md)).
The manual went to ClawHub at 12:40 KST, with five topics where the kit had twelve ([its record](clawhub.md)):
`latest` and clean by 12:46, and two minutes on, first in ClawHub's search for "multiplayer game", "3d game",
"virtual world" and five more phrases, where before it was first for "sandbox game" alone, sixth for
"multiplayer", and not found for any other of them that was read.

## Live listings

| Venue | What was done | Where it stands |
|---|---|---|
| 3D Web Games Directory | Pull request #56, `description` alone | Open, its check passed |
| GameHub | One message by its "Report it" button, as the developer: pitch, tags, description | "Thanks, we will take a look." |
| DEAD.ARMY | Tagline, description and tags, in his Chrome | "Changes were submitted for review" |
| Foundplay | Short description and "About the game" filled in his Chrome | `prepared`: Save changes is his |
| Indielisted | A mail from his Gmail, at his yes to its text: the name, with the new description offered | Sent 12:21 KST; look for the name to change |
| Claude's connector directory | Nothing: its edit of 12-12 is still in review | The new one-liner and description wait for that |

## Left as they are

- **Three.js Resources**: its text already opens "a free multiplayer 3D sandbox that runs in a browser tab", and
  only a new form to its curator would change it.
- **The lists** (OSGL, OpenSourceVideoGames, flaviosilva's, TensorBlock's, Sagargupta16's): one line each, already
  in kinds; a pull request to reword one's own line would cost a maintainer's time for nothing a search weighs.
- **Bored.com, the buttons, Agent Nexus, the Commonworld Atlas, agentweb.directory**: their words are their own, or
  can't be edited. Those that read the app's page take its new title and description by themselves.
- **browse.games**: editing means claiming the listing by a DNS record of his, for one arrival in 30 days.
- **Claude's plugin directory**: refuses every update.
- **In a review queue** (Random Web Game, OttersPlay, Jumpstick, MMORPG.com, FreeToGame): a submission can't be
  edited. Each is brought in step when it lists the game.
- **GameDevDB** was in that queue when the kit was written, and had listed the game the evening before, with the
  line approved on 12-18. Its description is an edit in his dashboard there: not made, waiting for his yes.

## What search showed that day

Before any of this was live: the assistant's web search found the game for none of four phrases, its name
included, and no listing of it; the server's access log showed 14 page loads from a search engine in the 15 days
it keeps, 12 of them from Google, all at the app's front door (`searchArrivals.js`). Later readings are in
`reference/search-copy.md`, "Seen in search".
