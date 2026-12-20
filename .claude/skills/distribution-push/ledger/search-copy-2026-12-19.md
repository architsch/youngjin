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
"multiplayer", and not found for any other of them that was read. He then committed the rest (bc38f287) and
promoted it to live, and the registry took 2.2.2 at 13:31 KST, with mcpservers.org asked to read it again.

## Live listings

| Venue | What was done | Where it stands |
|---|---|---|
| 3D Web Games Directory | Pull request #56, `description` alone | Open, its check passed |
| GameHub | One message by its "Report it" button, as the developer: pitch, tags, description | "Thanks, we will take a look." |
| DEAD.ARMY | Tagline, description and tags, in his Chrome | "Changes were submitted for review" |
| Foundplay | Short description and "About the game" filled in his Chrome | He saved it that afternoon; the page serves both |
| GameDevDB | The 300-character opening as its "Short description", in his dashboard at his yes | "Changes saved"; served at once, with no new review |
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
  line approved on 12-18. Its description is an edit in his dashboard there, made that afternoon at his yes (the
  table above).

## What search showed that day

Before any of this was live: the assistant's web search found the game for none of four phrases, its name
included, and no listing of it; the server's access log showed 14 page loads from a search engine in the 15 days
it keeps, 12 of them from Google, all at the app's front door (`searchArrivals.js`). Later readings are in
`reference/search-copy.md`, "Seen in search".

## The pages' own signals, that afternoon

He asked for the structured data and the picture links proposed to him, for the README and the manual's opening
paragraph in the search copy's words, and whether the game's page could be pinged somewhere besides his Search
Console without his doing it. He had also added a `:l:` line to his page source, for the sitemap's date. The
arcade's builder read no such line: the page showed it as text (in his tree only, unpublished), and the sitemap
still said 2026-11-18.

In the working tree, for his commit:

- **Structured data** on both of the game's pages: one `application/ld+json` block each, saying the same of the
  game under one `@id`: a `VideoGame` co-typed `WebApplication` (Google shows nothing for a game typed `VideoGame`
  alone), with its name, description, address, picture, genre (Sandbox, Building, Virtual pet), platform (web
  browser), play mode (multiplayer), price (0), language and maker. It holds no rating and no review, since the
  game has none, so it earns no star snippet and claims none. The site's page builds it from `structuredData` on
  the game's entry (the repository's `ssg/data/arcadeData.ts`), the app's from `views/page/dynamic/mypage.ejs`, and
  a test compares the two (`game-page-search.test.ts`).
- **The sitemap's date**: the arcade's builder now reads a `:l:` line at the top of a game's page source, as a
  library post's is read, so his line stands as he wrote it. The sitemap says 2026-12-19, and the feeds list the
  game's page first, dated that day.
- **Picture links**: the Play picture's alt text is "Play Robot Rooms" on the home page and on the game's page
  (on every game's page, "Play" and its title). The arcade's pictures already name each game.
- **The READMEs**: the game's opens with the 300-character opening, and its Build and Raise Pets lines are in
  kinds; the root README's line of the game takes the opening's words.
- **The manual**, 1.9.1 → 1.9.2: its opening paragraph in the agents' copy's words (both copies, and the plugin
  package's two manifests). Not sent to ClawHub: its search goes by the display name and the topics, which 1.9.1
  set, so 1.9.2 rides with the manual's next change unless he says otherwise.
- **The app's own host** served no IndexNow key. The public server now answers `/<key>.txt` with the site's key
  (`INDEXNOW_KEY`), so the front door can be pinged once live has that build.

Done that afternoon: the site's game page was pinged through IndexNow at 14:15 KST (`200`), for the title,
description and keywords published that morning. The two finished forks (`awesome-useless-websites`,
`awesome-philosophy`) were walked to GitHub's "Confirm access" page in his Chrome at 14:18 KST, at his yes.

Put to him, his to take or leave: the first paragraph of the game's page, which is his own sentence, holds none
of the head words (the page's visible text has no "game", "sandbox", "multiplayer", "free" or "browser"), though
its title promises them. A copy of his page source with that one line in the opening's words is at
`temp/distribution/search-copy-2026-12-19/RobotRooms-page-text.txt`.

Later that afternoon he took that line into his page source and rebuilt the site, passed GitHub's check for both
forks (each answered 404 from then on), and asked for the pings to go out by themselves ("let's make the ping
step part of the workflow, so that it will happen by itself"). Built for his commit:

- `ssg/pingSearchEngines.ts` (`npm run ping` in the repository's `ssg/`): given a commit, it tells IndexNow of the
  sitemap's pages whose files were added or changed since, and of any address named. It first asks the page's
  host for the key and the page itself, and tells nothing of a page whose host does not serve the key or that
  does not answer as itself.
- `.github/workflows/ping-search-engines.yml`, a workflow of its own that follows the two it is started by: after
  a publish of the site it compares with the commit of the publish before, and after a promotion it tells of
  the app's front door where the game page's templates changed since the promotion before. Live reads those
  templates as it starts, which that morning's push had shown: staging had the new title at once, live not
  until its promotion.
- A publish that changes more than a quarter of the sitemap's pages at once tells of the new ones alone. Of the
  59 publishes since 10-31, eight changed 179 to 496 of its pages at once (a template each time), and no other
  more than 23; IndexNow's own pages say it is "not designed for submitting every URL on your site at once".

Tried before his push: the script's dry run named the seven pages his next push changes (the home page, the
game's page and the five older games' pages), and refused the app's front door, whose host did not serve the key
yet; the workflow's steps ran in a scratch checkout made the way the workflow makes its own, against the publish
of 12-11. Its first real runs are at his next push and promotion. The promotion is needed this once in any case:
it brings live the key and the game page's structured data.

## The first runs, that evening

He committed all of it with work of his own (4a13e852), pushed at 17:40 KST with a change of his (07c7fc94) and
again at 19:53 (f095b2e9), and promoted to live at 20:03. The ping workflow ran after each, all three green:

- **After the 17:40 publish**: told of seven of the site's pages, the ones the dry run had named (the home page,
  the game's page and the five older games' pages).
- **After the 19:53 publish**: "No page to tell the search engines of." It changed none of the sitemap's pages.
- **After the promotion**: `mypage.ejs` and `header_min.ejs` had changed since the promotion before (bc38f287),
  and the app's front door was told of.

Read at 20:10 KST: live serves the key at its root (staging answers 404, as it should: it is not the public site),
and its page under the new title and description, with one structured-data block that says the same of the game
as the site's page's, but for the properties each page keeps as its own. The site serves the game's page with his
new first paragraph, its structured data and "Play Robot Rooms" as the Play picture's alt text; the sitemap dates
it 2026-12-19; the manual there is 1.9.2.

Each run carried GitHub's notice that `actions/checkout@v4` and `actions/setup-node@v4` target Node.js 20 and "are
being forced to run on Node.js 24". Every workflow of the repository uses the two (their latest are v7), so it is
no fault of this one's: put to him as upkeep of its own.

What his change of that evening left behind is in the records: the registry lists 2.2.2 where live serves 2.3.0
([its record](mcp-registry.md)), and Claude's connector directory will lack a second tool
([its record](claude-connectors-directory.md)). GameHub had taken the pitch by then ([its record](gamehub.md)),
and Foundplay's free boost had started ([its record](foundplay.md)).

He asked of both whether they were urgent, and neither is. The registry's 2.3.0 waits for the next major gameplay
feature ([its record](mcp-registry.md)). The actions wait for the next run of the `vps-maintenance` skill, which
has a step for them since that evening (its Step 5): GitHub took Node.js 20 off its runners on 2026-09-23 and has
run those actions on Node.js 24 since, and the runner on the VPS keeps itself current (2.338.2 that day).
