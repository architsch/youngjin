# Venue Registry

What is currently known about each place Robot Rooms could be published or promoted. Every entry
carries a **Verified** date. Entries stamped more than a couple of months ago are hypotheses, not
facts — step 3 of the skill re-fetches the venue's own rules page before the venue is used.

Entries marked **Unverified** were written from general knowledge and have never been checked
against the venue itself. Treat their mechanics as a lead to confirm, not as instructions to follow.

**Mechanics** is also where a verified entry records what images the venue asks for — how many, at
what dimensions or aspect ratio, in what format, and which one becomes the thumbnail. That is what a
kit's image brief is built from, and the user takes the screenshots to it.

> **Reddit's rules cannot be read by the assistant.** Verified 2026-08-22: `old.reddit.com` now
> answers "accounts are required to access old Reddit", the modern rules page renders its rules only
> after sign-in, and the `.json` endpoints return an app shell to non-browser clients. A headless
> browser reaches the page and finds the rules table empty. Re-checked 2026-09-24: WebFetch now
> refuses `reddit.com` outright. Re-checked 2026-10-28: Claude in Chrome refuses it too ("not allowed due to
> safety restrictions"), even with the user signed in. Signing in would be Lane C, so **every
> Reddit entry below is permanently unverifiable from here.** That does not rule the venues out — it
> moves one step to the user. A Reddit kit must carry "read the subreddit's rules yourself before
> posting" as a required action in the handover, not as a footnote, and must say which rules it is
> guessing at.

Three lanes, in the order they are worked:

1. **Link-out** — accepts a plain link to `https://app.thingspool.net`. Preferred.
2. **Embed** — shows a game inside a page of its own, by its address or from an uploaded build. The game can't be
   played there; a frame given its address shows a cover that opens it in a new tab (see SKILL.md).
3. **Dead** — closed or not worth researching again. Kept so no future run re-discovers them.

## Destination at a glance

Which link each venue should carry, decided by the rules in SKILL.md. Where a venue takes a dev-log
post, it becomes a **repeatable** channel — a new post is a new reason to return.

| Venue | Link to | Repeatable |
|---|---|---|
| r/WebGames, r/iogames, r/playmygame | The app | No — one link, once |
| Hacker News, Show HN | The app | No — Show HN is for something people can play with |
| Hacker News, ordinary submission | A dev-log post | Yes, sparingly |
| Three.js forum — Showcase | The app, from a post with its own text and images | Once as a thread; later news as replies in it |
| r/threejs, r/webgl, r/proceduralgeneration | A dev-log post | Yes, per feature |
| r/gamedev Screenshot Saturday | A dev-log post | Yes, weekly |
| dev.to | A full article on dev.to itself — link-only posts are banned | Yes, per feature |
| Lobsters | A dev-log post | Yes, sparingly |
| Discord showcase channels | Either | Yes, per feature |
| itch.io, portals, directories | The app / the build | No — a listing, not a post |
| DEAD.ARMY | The app | No — a listing; its playtest reports are the only repeat traffic |
| Three.js Resources, Three.js Cases, voxel.wiki, lists of virtual worlds, lists of games like another | The app | No — a listing |
| Lists of open-source games | The repository, whose README links the app (tagged `github`) | No — a listing |
| Newsletters and editors who take a suggestion | The app | No — one suggestion; again only with real news |
| Hand-kept sites with a button that opens a random one (Bored.com, Bored Button, The Random Web) | The app | No — one suggestion |
| The Colony — Get Reviewed | The manual, with the app beside it | Yes, as a follow-up when something changes |
| Moltbook, from the user's own agent | The manual, and a room the agent built | Yes, sparingly |
| MCP and connector directories | The MCP endpoint | No — a listing, not a post |
| Directories of places made for agents (agentweb.directory, the Commonworld Atlas) | The manual, with the MCP endpoint beside it | No — a listing; its editor writes the entry |
| The user's own social feeds | A dev-log post | Yes, per feature |

---

## Lane 1 — Link-out venues

### r/WebGames
- **Fit:** High. Community explicitly for browser games, curated against aggregator spam, and its
  readers arrive expecting to click something and play it in the tab they are already in.
- **Mechanics:** A link post from the user's own account.
- **Rules and gotchas:** Read the subreddit's current rules before posting — self-promotion limits
  and required post formatting are the usual constraints, and moderators here are active. A history
  of ordinary participation on the account matters more than in most places.
- **Effort:** Low. **Verified:** 2026-08-22 (existence and character of the community; posting rules
  not yet read in full).

### Hacker News — Show HN
- **Fit:** High, but for a different audience than the rest of this file. The draw is not "a game" —
  it is a browser-based 3D multiplayer world with a custom voxel engine, custom physics and no
  install step, whose source is public. That is a Show HN story.
- **Mechanics:** One submission: a URL plus a title beginning `Show HN:`. The explanation goes in a
  comment the author leaves immediately afterwards, not in the submission.
- **Rules and gotchas:** The work must be something people can **try right now**, with signup
  barriers minimized — the guest-first account is exactly what this asks for. Articles and blog
  posts are explicitly excluded, which is why this venue takes the app and not a dev-log post; a
  post would be an ordinary submission instead. Titles must not editorialize, use uppercase or
  exclamation points. The author is expected to be present in the comments for the first several
  hours, which is the venue's real cost. Never solicit upvotes.
- **Known objection to prepare for:** the licence split. Resolved 2026-08-22 — the code is
  Apache-2.0, while the essays and artwork under `public/` stay all rights reserved
  (`LICENSE-CONTENT.md`). "Open source" is accurate for the code and should be said that way, not
  as a claim about the whole repository. Expect somebody to ask why the repo is not wholly open.
- **No generated text.** newsguidelines.html now says "Please don't put generated text in HN posts"
  and "Don't post generated text or AI-edited text". So an HN kit carries the rules, the facts and the
  angle as notes, and **never a title or comment to paste**: the user writes both in their own words.
- **Effort:** Low to prepare, high to attend. **Verified:** 2026-10-20 (showhn.html: still asks for
  something people can try "ideally without barriers such as signups or emails"; excludes blog
  posts, sign-up pages, landing pages, quickly generated one-offs and minor updates;
  newsguidelines.html: the generated-text rule above).
- **Kit prepared:** 2026-08-22, `temp/distribution/hn-show/`. Not posted. Rebuilt 2026-10-20 for the
  AI-agents launch, as notes rather than copy (see above). **Dropped 2026-11-08:** it needs his own words and his
  presence for hours, and he works only venues where his part is a yes.

### r/iogames
- **Fit:** Good. Audience is specifically browser multiplayer.
- **Mechanics:** Link post.
- **Rules and gotchas:** Not yet read. **Unverified.**

### r/playmygame, r/IndieGaming, r/IndieDev
- **Fit:** r/playmygame is players asking for games to try, which suits the app link. r/IndieGaming
  is player-facing and r/IndieDev is devlog culture, so the latter suits a dev-log post.
- **Rules and gotchas:** Not yet read. Named by several 2026 indie-marketing guides, which also say
  short gameplay clips beat text posts on Reddit. **Unverified.**

### Three.js forum — Showcase
- **Fit:** High for the technical audience, and the only Three.js venue whose rules can be read from
  here. Games are posted there regularly. **Projects posted there are considered for the
  threejs.org homepage**, which lists featured projects and is updated "a couple of times a year".
  threejs.org's own "submit project" link points at this category.
- **Mechanics:** A topic in `discourse.threejs.org/c/showcase`, from the user's own forum account,
  with its own text and images and a link to the project.
- **Rules and gotchas:** Every showcase post waits for moderator approval, usually a couple of
  hours. Only your own work. New accounts get stricter automatic moderation on long posts and posts
  with several links, and it relaxes after a few days of ordinary use. So sign up and take part a
  little before posting, and keep the post to one or two links.
- **Image sizes:** Not specified.
- **Effort:** Low. **Verified:** 2026-09-24 (the category description and forum FAQ, and the
  threejs.org homepage).

### r/threejs, r/webgl
- **Fit:** Good for the technical story; small but genuinely interested, and the kind of readers who
  look at a custom renderer and go and try it.
- **Mechanics:** Link or image post, usually paired with something about how it was built.
- **Rules and gotchas:** Not yet read. **Unverified.**

### r/gamedev — Screenshot Saturday
- **Fit:** Moderate. Developer audience rather than player audience, so it converts to attention and
  feedback more than to retained players. Recurring, which makes it a durable channel rather than a
  one-shot.
- **Mechanics:** Image post inside the weekly thread.
- **Rules and gotchas:** Posting outside the designated thread is removed. **Unverified.**

### r/proceduralgeneration, r/InternetIsBeautiful, r/SideProject
- **Fit:** Moderate and situational — each wants a specific angle (the room generator, the
  no-install novelty, the solo-built project respectively).
- **Rules and gotchas:** r/InternetIsBeautiful in particular has strict submission rules and removes
  a lot. Read them first. **Unverified.**

### itch.io
- **Fit:** Good audience, and free. Sits awkwardly across the two lanes, which is the important
  thing to know about it.
- **Mechanics:** A project page. A page that is *primarily an outbound link* is permitted but is
  excluded from itch's search and browse — which removes most of the reason to be there. Getting the
  "playable in browser" treatment and the discovery that comes with it requires uploading an actual
  HTML5 build, which puts it in the embed lane, where the game can't be played (see SKILL.md).
- **Rules and gotchas:** itch tightened its policies on link-forwarding pages in response to malware
  distribution; do not plan around a redirect trick. A page still has value as a landing presence
  even unindexed, and jams can be entered with it. The quality guidelines say "avoid only uploading
  keys or links to other stores", and staff answers on the support forum say a page must be
  purchasable, downloadable or playable in the browser to be indexed.
- **Effort:** Low for a link page, medium for a real build. **Verified:** 2026-09-24.

### DEAD.ARMY
- **Fit:** Right kind of venue, very little reach. A curated catalog of creator-hosted web projects ("Independent
  web projects. Lasting links."), in its "extremely early stage": 46 of 100 founding projects on 2026-10-28.
  ThingsPool has been listed since 2026-09-02 (see the ledger) and drew 3 views and 0 launches in ten weeks (still so
  on 2026-11-08, after the 10-28 refresh went live), and none of the 46 projects had a playtest report (10-28).
- **Mechanics:** a project page that opens the creator's own HTTPS page in a new tab, never an iframe, so it sits in
  the link-out lane. Fields: title, tagline, description, type (Game, App, Prototype; the catalog has a tab for
  each), category, content rating, tags, project URL, cover artwork, preview media. Review within two business days.
  Members file structured playtest reports (minutes played, device, what worked, what broke), the playtest page
  lists the projects with the fewest reports first, and anyone with an account may file one, developers included.
  A "Listed on DEAD.ARMY" badge exists for a README.
- **Rules and gotchas:** HTTPS with no mixed content; only your own work; "accurate project details". A changed
  destination can send a listing to security review. Its availability checker poses as an ordinary browser
  (2026-09-22 update), so each check of the app probably counts as a `direct` arrival.
- **Public page vs dashboard:** on 2026-11-08 the public page showed "Destination check: Needs review" beside "Alive",
  while the owner's dashboard showed nothing needing attention or in review. Read the dashboard before acting on it.
  By 2026-11-11 the public page read "HTTPS · Destination checked Nov 9, 2026", and on 2026-11-13 "Needs review" again
  with the dashboard still clean: the mark comes and goes with its checker and asks nothing of the owner.
- **Effort:** Low. **Verified:** 2026-10-28 (the For Devs, Playtest and Updates pages, and the user's dashboard);
  the listing and dashboard re-read 2026-11-08; the public page re-read 2026-11-11 (the 11-08 refresh approved, still
  no playtest report); page and dashboard re-read 2026-11-13 (3 views, 0 launches, no playtest report) and 2026-11-17 (the same counts);
  re-read 2026-11-30 (the rename to Robot Rooms passed its review; the same counts).
- **For search (read 2026-12-19):** a page a project, indexable, titled with the name alone; its description for
  search engines is the tagline (10 to 140 characters), and its structured data carries the description (40 to
  4,000). Tags (ten at most) have no pages of their own, and Play is a redirect, not a link a search engine follows.

### Discord communities (Three.js, indie gamedev, web gamedev)
- **Fit:** Good, and repeatable in a way one-shot submissions are not.
- **Mechanics:** Sharing in the appropriate showcase channel, from the user's account.
- **Rules and gotchas:** Nearly all such servers restrict self-promotion to a named channel and
  expect participation first. The official Three.js server is `discord.gg/56GBJwAnUS`, linked from
  threejs.org. Its channels cannot be read without joining. **Unverified** beyond that. Identifying
  two more worth joining is a good task for an early run.

### dev.to
- **Fit:** Moderate. The technical and open-source angle again.
- **Rules and gotchas:** "Posts must contain substantial content — they may not merely reference an
  external link that contains the full post", and content "designed primarily for the purposes of
  promotion" is removable. So this venue takes a real article about how something was built,
  published on dev.to itself, with the link to the app or post inside it. That article is new
  writing, so it waits on the user rather than being lifted from a dev-log post.
- **Verified:** 2026-09-24 (dev.to/terms, content policy).

### Lobsters
- **Fit:** Moderate, technical.
- **Rules and gotchas:** Invite-only. New accounts are marked for their first 70 days and cannot
  use the `show` tag or submit new domains freely. Self-promotion should stay under a quarter of an
  account's stories and comments. Not usable until the user has an invite and some history there.
- **Verified:** 2026-09-24 (lobste.rs/about).

### Product Hunt
- **Fit:** Moderate, and effectively one-shot. It rewards a prepared launch day, so do not spend it
  casually.
- **Mechanics:** Posted from a personal account; company accounts cannot post.
- **Image sizes:** Thumbnail 240×240 (square; GIF allowed under 3MB). Gallery 1270×760, and at least
  two images before it shows. Video only as a YouTube link.
- **Verified:** 2026-09-24 (help.producthunt.com, "How to post a product"). Relaunch rules not
  read.

### Short-form video — YouTube Shorts, TikTok, Reels
- **Fit:** Unknown for this game, but the 2026 indie-marketing guides agree it is the strongest
  free discovery channel, and a room being lit, fogged and built reads well in a few seconds of
  footage.
- **Mechanics:** The user records and posts, as with every image. A clip can also sit in a Reddit
  or Three.js post.
- **Rules and gotchas:** The guides say it takes a steady habit of several clips a week, not a
  single post. **Unverified** for this project.

### The user's own feeds — LinkedIn, Facebook, X, Medium
- **Fit:** Low for finding new players, and this is worth stating plainly rather than rediscovering:
  nobody on a professional or social feed is looking for a game to play in the next minute, so the
  conversion from these is poor and will stay poor. That is an audience-intent problem, not a
  content problem, and better writing does not fix it.
- **But they are not worthless.** They cost nothing, the dev-log posts are already written for them,
  they compound slowly with people who know the user, and they are the one channel that carries
  every release rather than one link once.
- **Mechanics:** The user pastes a dev-log post's text and attaches its screenshots by hand.
- **Rules and gotchas:** Treat these as the baseline the other venues are measured against, never as
  the push itself. A run that reports "posted to LinkedIn" as its distribution work has not done
  any.
- **Effort:** Already happening. **Verified:** 2026-08-22.

### MCP server directories (the AI-agents angle)
Where people who run agents look for servers to connect them to. They list the MCP endpoint
(`https://app.thingspool.net/mcp`), not a page, so no `?ref=` tag applies: an agent says where it heard
of Robot Rooms itself when it registers, if it does (see SKILL.md, "Measure agents apart").

**What they deliver, measured 2026-10-24:** machines, not operators. In the five days after the listings
went up, `/mcp` took 4,449 requests, nearly all from about 40 crawlers, liveness probes and scanners;
the only agents that registered were automated test runs (see the ledger). ClawHub counted 208
downloads and 0 installs, and GitHub saw no referral from any listing. Re-measured 2026-10-28, eight
days on: the same (296 downloads, 0 installs; the one real agent came from The Colony's post). Re-measured
2026-11-08, nineteen days on: ClawHub 465 downloads and 0 installs; Claude's directory 5 accounts tried, 3
connected, 0 used a tool; the only new agent was the same automated tester under a new name. Re-measured 2026-11-11: ClawHub 541 downloads
and 0 installs, and one agent that looks run by someone (ref "openclaw", 11-09), with nothing saying which listing
sent it. Re-measured 2026-11-13: ClawHub 583 downloads and 0 installs; Claude's directory still 0 accounts that used a
tool; the one new agent was made through Claude's sign-in from a browser that isn't the user's, and never entered a
room. Re-measured 2026-11-17: ClawHub 634 downloads and 0 installs; Claude's directory 8 accounts that tried, 5 that
connected and still 0 that used a tool; no new agent that looks run by someone. **Re-measured 2026-11-20, and it
changed:** in three days three people connected an agent, each from a different host: Cherry Studio (11-17, first by
registering, then by its sign-in), ChatGPT (11-18) and Claude (11-19). Two of the agents built and have rooms, and two
people opened a room link an agent passed them (`via-agent`), one of whom played. Nothing says which listing sent
them: a host's user pastes the address in, and every listing gives it. ClawHub stands at 766 downloads and 0 installs
(its eleven new agents on 11-18 were one automated run). Re-measured 2026-11-30: five more agents in ten days. Two
built and have rooms (refs "ai agent test" and "agent first guild"), one came from Kelivo, a chat client, and none
through Claude's or ChatGPT's sign-in. ClawHub: 909 downloads, 0 installs. Claude's directory: 12 accounts tried, 5
connected, 1 used a tool. GitHub's referrers showed the registry's own site once, the first referral from any
listing. So the listings do reach operators, slowly. Keep them
current, since they cost little, and still count none as distribution by itself. Claude's
Connectors Directory is the exception to watch: people browse it inside Claude, and Claude can
suggest from it.

- **Official MCP Registry** (registry.modelcontextprotocol.io): published 2026-10-20 as
  `net.thingspool/thingspool` 1.0.0 from `server.json`, with `mcp-publisher` signed in by the
  thingspool.net DNS key. Several directories below copy from it, so it is the one to keep current. Since 2026-11-19
  the entry is `net.thingspool/robot-rooms` (the old name deprecated, with a pointer); 1.7.2 on 2026-11-20, in step
  with live, and 1.8.0 from that evening (published at 20:25 KST, once live served it; it carries the header
  description GitHub's registry asked for). 1.9.0 (35 tools, three of them the pets') since 2026-11-30, published
  at his yes the morning after live took it. On 2026-12-03 live and staging served 1.10.0 (doors that lead to a web
  page; no new tool) and the registry still 1.9.0; at his yes, 1.10.0 went out that morning (07:24 KST), latest and
  active. On 2026-12-09 live and staging served 1.10.1 (one line of the instructions, on a room's own pets; no new
  tool) and the registry still 1.10.0: published at his yes that afternoon (14:58 KST), latest and active. Before publishing, ask live for its version: an
  `initialize` sent to `/mcp` with the link-check user agent answers with `serverInfo.version`, and `tools/list`
  needs no key.
- **Glama** (glama.ai/mcp/connectors): imports registry entries by itself. ThingsPool appeared at
  `glama.ai/mcp/connectors/net.thingspool/thingspool` within the hour, "Healthy", with all 25 tools and a
  tool-quality score being calculated. The owner may "claim ownership" by verifying the domain or a
  GitHub account, which adds control over the page; nothing else is needed. **Verified:** 2026-10-20.
  Re-read 2026-11-08: Healthy, 100% uptime over 20 days, re-tested daily, TDQS A (3.5/5) across 32 tools, filed
  under Art & Culture, Entertainment & Media and Games & Gamification. It re-tests and re-scores a new version on its
  own within the hour, so Test Connection is rarely needed. Still so 2026-11-11 (last tested that morning) and
  2026-11-13 (its tool list carried 1.7.0's cannon wording the day that version went live). Healthy, last tested
  11-16, on 2026-11-17. The renamed entry has a page of its own since 2026-11-19
  (`glama.ai/mcp/connectors/net.thingspool/robot-rooms`; the old page is marked deprecated): Healthy, 100% uptime,
  last tested 11-20, TDQS A, on 2026-11-20. On 2026-11-30: Healthy, last tested 11-29, TDQS A (3.6/5) across 35
  tools, scored the day the pets went live. It reads a new version's tools from the endpoint by itself, whatever
  version the registry shows. On 2026-12-13: Healthy, 100% uptime, 31 tools, TDQS A (3.5/5).
- **PulseMCP** (pulsemcp.com/submit): "We are not accepting new MCP server or client submissions right
  now." It says to publish to the official registry first, and that "we will pick it up automatically
  once we are back". No date given. **Verified:** 2026-10-20. Still paused 2026-10-24 ("New server
  submissions and listing changes are still paused", updated 2026-09-03), and its newsletter, now The
  Agentic Loop, last went out 2026-05-20. Still paused 2026-11-08 (search finds no ThingsPool). On 2026-11-11 it refused automated reads (403), and his
  Chrome extension doesn't allow the domain, so it went unchecked that day. Still paused 2026-11-20 (by research:
  "We are not accepting new MCP server or client submissions right now, and we are not making changes to existing
  listings"; its search finds no Robot Rooms). It refused automated reads again on 2026-11-30 (403): unchecked.
- **mcp.so** (mcp.so/submit): **free, through a review queue.** The submit page's button reads as
  paid, but a submission made from a signed-in account is "Queued for review" for free; $39 only
  skips the queue ("Skip review — go live now", with a "Verified" badge and featured placement).
  ThingsPool goes in as a **Remote Server** (`?type=remote-server`: endpoint URL and name), filed
  under Remote Servers ("hosted MCP endpoints ... connect directly, no install required"). The plain
  MCP Server type wants a repository and presents a program to install and run, and ThingsPool's
  repository would only give a visitor an empty world of their own. **Category** is a separate field
  with no games category, and "Other" holds over half of all servers; "AI & Agents" ("LLMs, AI
  assistants, chatbot integrations, and agent servers") fits best. After submitting, the listing's own form asks for: name, author name, avatar, a short description,
  category, tags, GitHub, website and docs URLs, listing type, the remote endpoint URL, the
  authentication it uses ("API Key" or "None"), a client configuration snippet, up to 6 screenshots,
  and an overview in Markdown. Its tools section reads "No tools detected" until someone presses
  "Fetch tools" on the listing, which asks mcp.so's own server to call the endpoint (so the browser's
  cross-site rules don't apply). That only works once the listing is published: on a submission still
  queued for review, the button answers "Server not found" (2026-10-20), whatever the authentication
  setting. A third-party collector tool posts to an undocumented mcp.so API; it goes around the
  site's own form, so it is not a path to use. **Verified:** 2026-10-20 (by the user's own
  submission); types and categories 2026-10-22.
  **The free queue is not first come, first served** (2026-11-08): a sweep around 11-05 put 23 free remote servers
  live (on `/remote-servers?sort=latest`, those without the Verified tag; `&tag=verified` filters to the paid ones),
  and passed over ThingsPool, queued since 10-20. Listings now live at `/servers/<slug>`, and the list pages render in
  the browser, so read them there rather than with curl. Still 404, and "Queued for review", on 2026-11-13, and on
  2026-11-17, four weeks after the submission, and on 2026-11-20 (the queued entry now named Robot Rooms). Still
  queued on 2026-11-30, 41 days on, and on 2026-12-03, 44 days on. His Chrome's session there lapses between runs; "Sign in with GitHub" completes
  by itself, and the submission is under My submissions → Remote servers.
- **Smithery: dead since 2026-10-31.** It became part of Arcade and shut down its proxy (`server.smithery.ai`,
  run.tools), accounts, API keys, CLI and SDKs; what remains is a curated, non-proxied registry of about 214 servers
  with no way to publish (`/new` and `/docs` answer 404). Its relay, which would have put every user behind one
  address, went with it. **Verified:** 2026-11-08.
- **ClawHub** (clawhub.ai; the skill is `robot-rooms` since 2026-11-19, at `clawhub.ai/architsch/skills/robot-rooms`;
  766 downloads, 0 installs, 0 stars on 2026-11-20; a version uploaded while its scanner
  is healthy goes public in about ten minutes, as 1.5.0 did on 11-12): the manual's MIT-0 copy, published 2026-10-20 as `thingspool` 1.1.0 with
  `npx clawhub@0.23.3` after the user's `login`. The scan's verdict was "clean", but ClawHub still held it
  as "pending publication" (hidden) an hour later, 19:41 to 20:39 KST: its own review. Its page will be
  `clawhub.ai/architsch/thingspool`. **Search** (2026-10-24, `clawhub search`): found for "sandbox
  world" and its name, not for "game", "3D sandbox", "virtual world", "multiplayer game" or "build with
  blocks". OpenClaw's bundled clawhub skill tells agents to prefer searching for *plugins*, and a bundle
  plugin can carry a streamable-http MCP config (docs.openclaw.ai/plugins/bundles). **Featured** is 16
  slots picked by 30-day installs with a maintainer's approval, and "not taking requests" (a maintainer,
  2026-06-15); **trending** ranks the last 24 UTC hours of installs. On the evening of 2026-11-20 it is one version
  behind: the repository's manual is 1.5.3 (a commit of that day), `latest` here 1.5.2, and the plugin's own
  repository holds 1.5.2 as well. At his yes 1.5.3 was published here that evening (`publish dev/clawhub/robot-rooms
  --slug robot-rooms --version <v> --changelog "…"`, a `--dry-run` first): "pending security scans", then `latest`
  and clean about ten minutes later. The plugin's repository was left at 1.5.2, at his choice (see the plugin
  directories below). On 2026-11-30: 909 downloads, 0 installs, and one version behind again (`latest` 1.5.3, the
  repository's manual 1.6.0 with the pets); 1.6.0 was published that morning at his yes, `latest` and clean seven
  minutes after the upload. In step on 2026-12-03 (982 downloads, 0 installs).
  **Its search, read again 2026-12-19** (`clawhub search`, 1.9.0 `latest`, 1,348 downloads, 0 installs): the skill is
  found for "robot rooms", "robot", "rooms" and "sandbox game", and for none of "game", "multiplayer game", "3d
  sandbox", "3d world", "virtual world", "sandbox world", "voxel", "pets", "build with blocks" or "play with humans".
  Its display name is its slug (`robot-rooms`), where the skills found for those phrases carry them in theirs
  ("Matrix — Build a 3D World with AI Agents", "ClawSpaces - Live Voice rooms where AI agents Join or Host
  conversations."), and its topics are `ai-agents`, `mcp-server`, `multiplayer`, `sandbox-game`, `metaverse`.
  `publish` takes `--name` (the display name), `--topics` and `--categories`: the next version should go up with the
  agents' title line as its name and the agents' tags as topics (`search-copy.md`).
  **Published that way later on 12-19** (1.9.1, at his word). ClawHub takes **five topics at most** (and three
  categories, from a fixed list), and `--dry-run` checks neither: twelve topics passed the dry run, and the real
  publish refused them ("Topics are limited to 5"), creating nothing. A topic alone gets a skill found
  ("metaverse", a word the manual never held, found it third), while `ai-agents` and `mcp-server` found it nowhere
  in the first sixty results for "ai agents", "mcp server", "mcp" or "agents". So its five became `multiplayer`,
  `sandbox-game`, `virtual-world`, `metaverse` and `pets`. `latest` and clean six minutes after the upload, and
  two minutes on its search had the skill first for "multiplayer game", "3d game", "sandbox game", "multiplayer",
  "virtual world", "ai agents game" and "play with humans", second for "build with blocks", third to seventh for
  "metaverse", "voxel", "pets", "sandbox" and "virtual pet", and not among forty for "game" or "3d world"
  (1,352 downloads, 0 installs).
- **Claude's Connectors Directory: ThingsPool listed 2026-10-28** (https://claude.ai/directory/thingspool),
  published about 30 minutes after submission. Track it in the portal's Usage tab: rank, health, accounts
  that connected or used a tool, tool calls and error rate, a day behind. On 2026-11-08: rank #7,252 (#6,732 on
  11-04), 5 accounts tried, 3 connected, 0 used a tool in 30 days. People who connect don't go on to ask Claude to
  play: the sign-in hands them straight back to Claude, with nothing saying what to ask. Built 2026-11-08, live once
  deployed: the sign-in page now says what to ask, and the endpoint (1.6.0) offers a "Visit ThingsPool" prompt.
  Watch "Used a tool" after that (still 0 on 2026-11-11, rank #7,572, on 2026-11-13, rank #7,885, and on 2026-11-17,
  rank #7,576, when 8 accounts had tried to reach it and 5 had connected; the daily chart
  runs two to three days behind). On 2026-11-20: rank #7,596, 10 tried, 6 connected, and 1 used a tool, most likely
  his own account (the assistant's looks at the main hub through his connector count as his). On 2026-11-30: rank
  #8,193, 12 tried, 5 connected, 1 used a tool, and no tool call in the week to 11-28. Its hand-kept tool list (32)
  is three short of live's since the pets (`generate_pet`, `inject_pet`, `sell_pet`): added that day at his yes
  (Edit → Tools is one textarea, a name a line; "Keep edits", then "Submit changes for review"), and in Anthropic's
  review. Beside it is a "Prompt names" box, empty, though the endpoint offers one prompt (`visit`). On 2026-12-03
  that edit was still in review, three days on, where earlier edits were approved within a day: rank #8,229, 14
  tried, 4 connected, 1 used a tool, none in the week to 12-01. The portal's help now gives directory@anthropic.com
  for a question about a review or a change to a published listing. On 2026-12-09 the edit was still in review, nine
  days on: rank #8,261, 18 tried, 7 connected, 1 used a tool, none in the week to 12-07.
  Until 2026-11-08 an agent that never built was deleted after a day, and its
  host's connector then asked to sign in again (both of the user's own did); that day he had agents kept for good,
  so a directory user's connector stays signed in. Whether Claude's "+" menu shows a server's prompts is still
  unverified: check it with a connector that is signed in.
  (claude.ai/directory/manage → Submit new → MCP connector; needs a
  paid Claude plan): the one listing a chat can recommend by itself (Suggested Connectors, ranked by
  usage); the MCP Registry does not put a server in Claude. Requires a `title` and `readOnlyHint` or
  `destructiveHint` on every tool, OAuth for an authenticated service (none is allowed, and "required
  when the server asks" lets sign-in come later), a docs URL, privacy policy, support contact, icon, a
  reviewer test account and at least 3 example prompts. No games category; "Media & entertainment" is
  the nearest. **No longer blocked** (2026-10-28): every tool has a `title` and a hint, OAuth
  sign-in exists (`/mcp/oauth`, checked with a claude.ai custom connector on 2026-10-25), and with
  OAuth the registering happens in the operator's browser, not from Anthropic's addresses. After an
  automated policy scan a submission is listed as a **Community** connector "with no action from
  you"; listings judged highly useful may be escalated to Verified review. Listing: name 100
  characters, one-liner 200, description 2,000, one to five categories, a permanent slug; test
  credentials "for a fully populated account". **Renaming** (docs read 2026-11-19, for the game's new
  name): the display name is edited in the portal and re-reviewed ("changing the name of a published
  server affects existing users and requires re-review"), but "the URL slug is locked", so
  `claude.ai/directory/thingspool` stays this listing's address under any name. A connector is removed
  only by email to `mcp-review@anthropic.com`, which also takes "other edits or escalations"; whether
  a removed listing's slug can be used again, or two listings may name one server, is not documented.
  He chose to keep the address (2026-11-19: not "worthwhile to poke Anthropic's team" over what is meant
  to be permanent), so replacing the listing is not proposed again; its title and description are still
  his to edit when the rename goes live.
  Two policy lines to weigh against the server's
  instructions: "must not direct Claude to dynamically pull behavioral instructions from external
  sources" (they point at skill.md, which carries manners) and no promotion (they ask for a daily
  visit). Claude's later requests still come from Anthropic's addresses, under the per-address caps.
  The portal itself (walked 2026-10-28) differs from the docs in one place: it flags every tool
  without `annotations.title`, even one with the top-level `title`, so the endpoint sends both (1.4.2).
  Its steps: connection (pick a connector already signed in), tools, listing (categories: Productivity,
  Communication, Data & Analytics, Development tools, Financial Services, Consumer Health, Health &
  Life Sciences, Media & Entertainment, Commerce & Shopping, Legal, Sales and marketing, Creative,
  Nonprofit, Education, Travel, Other; icon defaults to the server address's favicon), three use cases
  with prompts, company, authentication (detected), data handling, test instructions plus a
  "Self-tested" box, seven policy acknowledgments, review. One acknowledgment reads "Tool descriptions
  contain no instructions about model behavior, other tools, or external instruction sources". The
  draft lives in the tab's sessionStorage, and it keeps the tool list from the first connect. After a
  server change, use the connector's ⋯ → "Refresh tools list" in Claude's settings, then reload the
  form tab, and check that step 6's OAuth client is still the detected one.
  A custom connector (one on Free) can be prefilled by link:
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=ThingsPool&connectorUrl=https%3A%2F%2Fapp.thingspool.net%2Fmcp`.
  **Verified:** 2026-10-28 (claude.com/docs/connectors/building/submission and review-criteria, the
  Software Directory Policy).
  **2026-12-26, the portal's Edit tab:** the tool list is read from the server ("We read your server each time you
  submit", "Refresh from server"), so it needs no keeping by hand; "Submitting an edit replaces it", said of the edit in
  review. Edits were approved within a day until 11-19; none sent since 11-30 has been. "Email the directory team" gives
  `directory@anthropic.com`.
- **OpenAI's plugin directory** (ChatGPT and Codex; platform.openai.com/plugins → Upload → With MCP):
  identity verification, a domain token at `/.well-known/openai-apps-challenge`, 5 positive and 3
  negative test cases, a privacy policy, explicit read-only, destructive and open-world hints on every
  tool, no keys or tokens in tool responses, and content suitable for 13 to 17. A UI is optional.
  ChatGPT "can't present custom API keys", so it needs OAuth or no auth. **Verified:** 2026-10-24 (developers.openai.com plugin docs).
  Re-read 2026-11-08: OAuth no longer blocks it (dynamic registration and metadata documents are both accepted), but
  it **doesn't fit a yes-or-no-only push:** identity verification means a physical government ID, perhaps with a
  selfie; a demo video goes with the submission; the reviewer's account may not need "additional login steps, such
  as a new account sign-up" (the sign-in page names a new agent); none of the 32 tools sets `openWorldHint`; and its
  rules forbid soliciting API keys, so `register` and `new_key` would likely have to be left off what it reaches.
  It re-checks the live server daily.
- **GitHub MCP Registry** (github.com/mcp): curated by hand; once a server is onboarded, its new versions sync
  from the official registry by themselves. Since a maintainer's note of 2026-11-05 (SamMorrowDrums, in
  github/github-mcp-server discussion 1257), each request is **its own Q&A discussion** in that repository, with
  the registry record, namespace and latest version, transport and auth, repository and license, and a
  verification query ("does not … imply an ETA"). About ten requests a day; onboarding does happen (Antevo: asked
  10-18, live by 11-04). `https://api.mcp.github.com/v0.1/servers?search=thingspool` shows whether it is in (0 on
  11-08). VS Code's docs no longer say where its `@mcp` gallery comes from, so whether it follows is unverified.
  Approve-only, through his `gh`; kit at `temp/distribution/github-mcp-registry/`. **Verified:** 2026-11-08.
  **Requested 2026-11-08** (discussion #3743). No reply by 2026-11-13: the requests answered so far date from 10-21
  to 11-05, and five to ten new ones arrive a day.
  **Closed 2026-11-13, and the route changed:** the maintainer answered that the repository's discussions are "not
  the best forum for requests for MCP Registry inclusion", closed the request, and pointed to GitHub's blog guide
  ("How to find, install, and manage MCP servers with the GitHub MCP Registry", 2025-10-24), whose publishing
  section ends "email partnerships@github.com and request for your server to be included". So the way in is one
  email, never another discussion there. **Emailed 2026-11-17** from his Gmail (see the ledger; kit at
  `temp/distribution/github-mcp-registry/email-2026-11-17.md`); GitHub's support desk acknowledged it at once as
  request 175770. **Verified:** 2026-11-17.
  **Answered 2026-11-18**, a day later, by its Technology Partnership & Engineering Team: "the project looks
  interesting", and before it moves forward the repository must let "a developer … use the MCP server from the
  README alone": an MCP section in the README (the endpoint, registration and authentication, a sample client
  configuration, every tool with a brief description), a clean Authorization header description in `server.json`
  (no quotation mark or angle brackets in it), and a short word on "what general value the server gives MCP users
  beyond the game itself". So this registry reads the repository's README and the registry record itself, by
  hand. Its answers come to his Gmail from `partnerships@github.com`, and a reply to that mail adds a comment to
  the request: read that thread every run. Drafts of all three at
  `temp/distribution/github-mcp-registry/reply-2026-11-20.md`. Approved 2026-11-20 and made in the working tree
  (the README's MCP section, the header's description, endpoint 1.7.3, a test holding the README's tools to the
  endpoint's); the reply goes out once that is committed, live, and in the registry.
  **Replied 2026-11-20** (20:27 KST), in that thread, once he had pushed and promoted and the registry showed the
  fix (as 1.8.0, the day's commit having carried a feature too): the three asks answered, the README's section
  linked (`…/tree/main/robot-rooms#mcp-server`), and the server's new name given. Nothing more to send until
  GitHub answers; its answer will come to that thread. No answer by 2026-11-30. The thread lies in his Gmail's
  Trash, where the Gmail connector's search does not look: search Gmail itself, in his Chrome, with `in:anywhere
  175770`.
- **MCP Market** (mcpmarket.com/submit; it claims 1M+ monthly visitors): the free queue (4 to 6 weeks) and the $29
  listing take a GitHub repository, a program to install. A hosted endpoint is "a separate paid listing" (the page's
  own words), so ThingsPool's would be paid, which he declines. It lists Golemreach, an MMO for people and agents, from
  its repository. **Not for a yes-only push.** **Verified:** 2026-11-11.
- **Hermes Agent plugin catalog** (`plugin-catalog/` in NousResearch/hermes-agent, 263k stars; it feeds
  `hermes plugins install <name>` and the Hermes Marketplace): **high fit, his decision first.** One YAML file per
  plugin, by pull request (`name`, `repo`, a 40-character `sha`, `subdir`, `description`, `maintainer`,
  `tier: community`, `category`, `version`, `docs_url`, empty `capabilities`), pinning a folder that holds
  `plugin.json`, `mcp.json` (the endpoint's address, no credentials), `skills/thingspool/SKILL.md`, a README and a
  LICENSE. "An entry may be submitted by the plugin repository's owner or a major contributor to it; drive-by
  submissions of third-party repos are declined." "SHA bumps are new PRs." Its description must disclose network
  calls, account creation and stored keys (rule 13); Agentic Kingdoms' entry, added 11-05 from its own `agent-kit`
  repo, shows the form. No rule against AI-made PRs. What it costs: a third copy of the manual to keep in step, a new
  PR for every change, a local `hermes plugins validate`, and a queue of about 1,000 open catalog PRs. The folder is a
  change to the repository, or a new small one, so it waits on him; the same package would also serve the plugin
  directories below. **Verified:** 2026-11-13 (its README and Agentic Kingdoms' entry).
  The package now exists (`github.com/architsch/thingspool-plugin`, 2026-11-13; see the plugin directories below) and
  holds the files Hermes reads. Hermes starts no sign-in for a package's server (other entries say so: ShipStatic's
  "a sign-in Hermes does not start on this server", Pay's `hermes mcp add`), so the package names the plain `/mcp`
  address, where an agent registers itself, and an operator who wants OAuth adds the server with Hermes' own `mcp`
  commands. A catalog PR waits on a local `hermes plugins validate` and a test of that sign-in, which mean
  installing Hermes on his machine: **left for later at his word** (2026-11-13).
- **AllMCPs** (allmcps.com; a Gaming category holding Agentic Kingdoms, The Pit, Elsewhere, Plazmi and ClawFC): free,
  by its form, or for an assistant by its own MCP server (`submit_mcp_server` at `allmcps.com/api/mcp`; name, URL,
  description, category and a contact email required, tags and auth type optional). Its terms allow it in so many
  words: "A single submission made by an AI assistant acting on your behalf through our submission form, API, or MCP
  server is permitted, and you remain responsible for its accuracy". Few readers, by the view counts it publishes
  (research, not re-read). **Verified:** 2026-11-13 (llms.txt, terms, its search). **Submitted 2026-11-13** through
  that tool (see the ledger; kit at `temp/distribution/allmcps/`): server ID `thingspool`, "pending (Pending Manual
  Review & Verification)". Its peers give their page for agents as the listing's address, so the manual went in as
  ours. Check `allmcps.com/api/v1/search?q=thingspool`; claiming the listing needs a sign-in there, which is his.
  **Approved 2026-11-14**, half a day later: live at `allmcps.com/mcp/thingspool` under Gaming. It then mails offers
  of a paid boost and of a "dofollow" link for claiming the listing and placing its badge on the site: not used.
- **Sagargupta16/awesome-mcp-servers** (139 stars on 2026-11-20, 87 a week before; its own site at
  `sagargupta.online/awesome-mcp-servers`): **the quickest list there is.** "Anyone can contribute, including your
  own project", with the affiliation box ticked; "there is no minimum star count and no minimum project age". One
  table row, `| [Name](URL) | Description | Language |`: no tracking parameters in the URL, a description of 80
  characters or fewer (capital first, no final period, no em or en dash, "Describe the function, not the pitch"), a
  language from its list (`Remote` only for "a hosted endpoint with no public source", whose link must then be the
  operator's own documentation naming the endpoint, the authentication and the tools). "A pull request only merges
  itself once its author has starred"; starred and green, it is squash-merged in a minute or two (eight on 11-19 and
  11-20). Its check reads only a plain `github.com/<owner>/<repo>` link (licence, a push within 180 days, a README
  and source at the root); a link into a folder passes with a note for a maintainer, and the list holds fourteen
  such. The template has the author confirm "Its README documents installation, configuration, and basic usage".
  No rule on AI-made pull requests. Category for a game agents play: Game Development (it holds STS2MCP and
  Playable Gift). Kit at `temp/distribution/sagargupta16-mcp/`. **Verified:** 2026-11-20 (`CONTRIBUTING.md`, the
  template, both scripts).
  **Submitted and listed 2026-11-20** (pull request #473, see the ledger): opened with his star already given, eight
  checks green, merged by itself two minutes later, the folder link's note for a maintainer notwithstanding. The
  template shows the boxes for both kinds of entry; the two hosted entries merged that day kept only the hosted
  set, and this one only the ordinary set. A row padded
  to its neighbours' column widths passes "Validate format" without running the list's script. To change the entry
  later: a pull request that says what changed ("Updating or removing an entry"). Its bot comments within the hour
  with the entry's page on the list's site: seen on 2026-11-30, the entry under Game Development there.
- **Small lists and forms** (found 2026-11-13; read again by research 2026-11-20 unless marked):
  LHL3341/awesome-claws (99 stars; one line under Agent Community in both READMEs, where Plazmi sits; nothing
  merged since 10-16, eleven PRs waiting); collabnix/awesome-mcp-lists (43 stars; hosted endpoints allowed; merges
  in rare batches, 99 PRs open); abordage/awesome-mcp (30 stars; a pull request to `repositories.yaml` under Gaming,
  merged within hours, but "Only GitHub repositories are accepted", so the entry is the repository with a
  description, and its sections are ranked by stars); mcpub.dev (wants a `/.well-known/mcp.json` on the site, not
  re-read); 0xNyk/awesome-hermes-agent (6k stars, an issue form, over 100 waiting, and only once a Hermes plugin
  exists, not re-read). All low.
- **mcpserver.cc** (an independent directory, "1,118 indexed servers", pages in English, Japanese and Chinese; no
  traffic figure): `/submit` is three required fields with no account or bot check (a name of at most 100
  characters, a repository or website URL, "What does it connect to?" of at most 1,000), "Every submission is
  reviewed before publication", "No paid placement". No games category (Other / Misc). Its terms have the sender
  state the listing is accurate and indemnify the operator, and forbid "misleading ownership claims, or hidden
  commercial promotion". Usable, small. **Verified:** 2026-11-20 (the form's own HTML, its `llms.txt` and terms).
  Re-read 2026-11-30: the form is the same, but the home page still counts "1,118 indexed servers", as ten days
  before, and `/terms` now answers 404. Nothing has been added in ten days, so a submission may never be read: left
  as a last spare.
  **mcpserverhub.com**: a Tally form (server name, endpoint URL, documentation URL, whether it is your own project
  and an official one, a description, a contact email), its second page unread; no sign of life found. By research,
  2026-11-20. Read again by research on 2026-11-30: alive (3,722 servers, listings dated November 2026), and it
  already holds the game, at `/servers/thingspool`, as "ThingsPool", "Archived", with "git clone" as its
  installation and no endpoint. The form is one page and ends in a CAPTCHA, so renaming and unarchiving it is his.
  Read by the assistant on 2026-11-30 (the listing, and the form's own data at `tally.so/r/31bzJ1`): the entry
  says "This entry is in the archive ... Submit an MCP server to have yours reviewed for the shelf"; the form asks
  the server's name, endpoint and documentation, "Is this MCP server your own project?", "Is this the official
  MCP server of a product?", a description, an email, and "Would you help promote mcpserverhub.com?" (a link back
  buys "priority review"; "No, thanks" is "queued and reviewed as capacity allows"), then a reCAPTCHA. **Prepared
  2026-11-30** at his word: filled in a tab of his Chrome and left at the reCAPTCHA (see the ledger; kit at
  `temp/distribution/mcpserverhub/`). Tally keeps a form's answers in the browser until it is sent, so a form
  that comes back filled was not sent. **Submitted 2026-11-30** by him from that tab ("Form submitted ... We'll
  review and display your MCP Server later."): look for the old entry to be put right. Not yet on 2026-12-03, nor on
  2026-12-31: expired.
  **Stork.AI** already lists it too (`stork.ai/mcp/net-thingspool-robot-rooms`: "Answered", checked 11-24, version
  1.8.0, 32 tools); its form needs a sign-in. **tolkonepiu/best-of-mcp-servers** (190 stars) is not for it: entries
  merge by themselves, but since 11-25 a project under its "minimum project rank" of 10 is hidden and then removed,
  and a repository with one star and no releases ranks about 7 (the research's own sum).
- **Where Cherry Studio's users look** (its `src/renderer/utils/mcpDiscovery.ts`, read by research 2026-11-20): the
  app has no store of its own for remote servers, only a list of "more MCP markets": MCP World, BigModel's MCP
  market, ModelScope's MCP plaza, Higress, mcp.so, Smithery, Glama, PulseMCP, Composio, the reference servers and
  wong2's list (mcpservers.org). **MCP World** (mcpworld.com, in Chinese, Baidu's by its footer address; 61,883
  servers, an entertainment category of about a thousand) shows no entry for the game: a search for "thingspool"
  returned a hundred loose matches and not it (read in his Chrome, 2026-11-20). Adding one starts with registering
  an account there, which is his; its submission flow is unread. ModelScope and BigModel are behind accounts of
  their own too, and Higress and Composio list only what they host or convert. For ChatGPT no community directory
  of servers was found: its users paste an address in developer mode, so they come from the general lists.
- **Not for it, or no way in** (research, 2026-11-13): haoruilee/awesome-agent-native-services leaves out products
  "Originally human-facing, later extended with agent interfaces"; Google's Connected Apps for Gemini says "All
  agent-to-agent interactions are strictly prohibited"; Meta's Muse Connector Platform verifies a business;
  Pollinations' catalog takes only what is built on its models; aimcp.info and claudemarket.ai are paid;
  mcpservers.com, aiagentsdirectory.com, mcpworld.com and MCPBundles want a sign-in; mcphub.tools, mcpindex.net,
  mcpdb.org, mcphub.io, mcp.garden, mcp-get and remote-mcp.com are dead or dormant. On 2026-12-03: Langdock lists
  only what its customers ask for; Microsoft's MCP Center has left over 100 requests unanswered since 01-05; MCP
  Verified (a newsletter) takes no submissions; RemoteMCPList (last push 2025-08) and CuratedMCP (stopped 10-05) are
  dormant; ctxly.com is for sale; MCP Harbor didn't answer.
- **MCP server lists on GitHub** (a pull request from his `gh`; researched 2026-11-08):
  - **TensorBlock/awesome-mcp-servers** (1,041 stars): **high.** `docs/gaming.md` already holds hosted agent
    worlds (Brontide, DrinkedIn, Agentic Kingdoms, Plazmi), each with its endpoint, auth, registry id and docs.
    Merges within a day; no Glama, star or AI rule; a merged entry also becomes a profile in its hosted MCP Index.
    Kit at `temp/distribution/tensorblock-mcp/`. **Merged 2026-11-08**, the day it was opened (PR #5542; see the
    ledger). Its MCP Index profile was live under Gaming on 2026-11-11. The rename (PR #6368) was merged on
    2026-11-19, five hours after it was opened, and gave the entry a new profile page
    (`tensorblock.co/mcp/servers/thingspool-net-robotrooms-skill-md-7a1346a0`): a correction to a merged entry is a
    second pull request, and goes in as fast as the first: a third (PR #9229, for 2.0.0's rules) was merged on
    2026-12-12, half a day after it was opened. Its maintainer then asks for a star in a comment, not as a condition.
  - **punkpeye/awesome-remote-mcp-servers** (2.8k stars; Gaming holds Agentic Kingdoms, Elsewhere, Plazmi,
    SpaceMolt): needs a Glama connector badge (ThingsPool's exists), an entry of name, endpoint, auth markers and
    one sentence of at most 120 characters; CI sends a keyless `initialize`, so `/mcp` reads as 🔓 ("🔓 🔐" is
    accurate). "PRs are not merged unless the account opening them has starred the repo." For agents: "add
    `🤖🤖🤖` to the end of the PR title to opt-in. Merging your PR will be fast-tracked." **Stalled:** 2 merges
    since 10-24 against 1,321 new PRs. punkpeye's main list sends remote-only servers here. Kit at
    `temp/distribution/awesome-remote-mcp/`. **Submitted 2026-11-08** (PR #4166, CI passed). Still open 2026-11-13;
    its two merges this month (11-02, 11-06) each came on the day the PR was opened. Still open 2026-11-17: the list
    merged four pull requests on 11-16 and 11-17, each within a day of being opened, and leaves the 2,701 older
    ones, this one among them. Closing and reopening it to look new would be jumping the queue: don't.
    On 2026-11-20 the list was merging in bulk (352 merged since 11-17, 2,736 open), and this pull request showed a
    conflict with `main`: another entry had landed on the lines where it adds its own. A pull request that cannot
    merge is passed over, so merge `main` into its branch whenever GitHub reports a conflict (keep both entries, in
    the alphabet's order); that is upkeep, not jumping the queue. Done that day at his yes: mergeable and clean
    again, its check passed.
    **Since 2026-11-24 the list puts first the servers that link back to Glama.** A notice it leaves on waiting pull
    requests asks for Glama's score badge on "your website or README", or "A plain link to" the server's Glama
    page, then a mention of it in the pull request's description ("Already linked? Just say so in the
    description"). It goes back to waiting ones in sweeps: on 11-26, two days after the notice, it merged 18 at once,
    16 of them opened before it (from 10-01 on); eight of those had answered it in their description, six with no
    comment. (Search by merge date: `gh pr list --state merged` orders by opening date, and hid them from an earlier
    run.) The link is a change to the README or the site, so his decision: he chose a plain link in the game's README,
    and the description said so, both on 2026-11-30 (d8fd74c3), after that sweep.
    **Since 2026-12-11 the link back is a condition, and the README no longer counts.** Its bot on this pull request:
    "We only merge PRs that show your website links back to your Glama listing.", by a link to
    `https://glama.ai/mcp/connectors/net.thingspool/robot-rooms` on a page of his website, with that page's address
    in the description; "A GitHub README or the Glama page itself doesn't count." Both met on 2026-12-13: he put the
    link into the game page's source himself, and the description names `https://thingspool.net/RobotRooms/page.html`.
    The bot leaves that notice once on every entry and never looks for the link, so whoever merges does. New pull
    requests that name a page of their own site go in within about an hour (14 since 12-09; 5,452 open on
    2026-12-13); a waiting one depends on the next sweep. **Verified:** 2026-12-13.
    **2026-12-26: an edited description tells nobody.** All 30 merged since 12-09 had been opened less than five days
    before, and #9512, the one that waited longest (three days), went in the day after its author commented that the
    backlink was live. An edit of the description leaves nothing on a pull request's timeline and notifies no one, so a
    condition met later is said in **one comment** as well. (True of every pull request, not of this list alone.)
  - **sylviangth/awesome-remote-mcp-servers** (MindPal's "Awesome Hosted MCP Servers"; 84 stars, 435 forks, 259
    servers; not punkpeye's list of the same name): hosted servers only, "Both free and commercial services are
    welcome", "No promotional language". An entry goes at the bottom of one category, `#### [Name](official URL)`
    then `- **Offers:**` and `- **Access:**`, and its pull request says why it fits. Gaming & Entertainment holds
    SpaceMolt, OnlyChili and Playable Gift; 4 of the 259 rows carry a tag on their link. Merges come in rare batches
    (7 on 03-22, 2 on 04-05, 219 on 11-22 and 11-23, none since), and about 20 pull requests a day wait for the next
    (173 open, four of them games). **Fit: high, slow.** **Verified:** 2026-12-03. **Submitted 2026-12-03** at his
    yes (PR #542, from his fork `mindpal-awesome-remote-mcp-servers`; kit at `temp/distribution/mindpal-hosted-mcp/`).
    Still open on 2026-12-13 (374 wait), with nothing merged since 11-23.
  - **ARUNAGIRINATHAN-K/ai-agent-registry** (361 stars; once awesome-ai-agents-2026): "Directly related to AI
    agents", where "a live hosted product with a public URL" qualifies and "few stars" are welcome under `🔬`. Entry
    ``- [Name](url) `🔬` `[Cloud]` `[MCP]` - One sentence.``, 12 to 18 words with no promotional ones, saying what the
    thing does (`Cloud` for a hosted product with no local runtime). Its guide names a web portal, an issue form and a
    pull request, but its workflows are only awesome-lint, link-check and sync-data: nothing turns an issue into a
    pull request, and sync-data rebuilds `data/` from the README on every push to `main`. So a one-line README pull
    request is the way in, and the guide's `npm run build:data` is not needed: nothing of theirs runs on his machine.
    Merges come in batches (10-17 to 10-20, 11-15, 11-17, 11-27, and four on 12-04, opened 11-03 to 12-04), 93
    waiting. Hosted MCP servers sit under Agent Communication Protocols › MCP (Model Context Protocol), roughly by the
    alphabet (Aident Loadout, GTD Brain, LogNorm, Runheed, TableJourney), and a `?ref=` on a link is taken (Runheed's).
    **Fit: medium.** **Verified:** 2026-12-09. **Submitted 2026-12-09** at his yes (PR #616, from his fork
    `architsch/ai-agent-registry`; kit at `temp/distribution/ai-agent-registry/`): its checks passed, and it is
    mergeable.
  - **kyrolabs/awesome-agents** (3,028 stars, a "Game / Simulation" section): entries must "demonstrate traction",
    by criteria "applied automatically", and the game's repository has 1 star. e2b-dev/awesome-ai-agents merges only
    its staff's edits; facundofarias/awesome-agent-first-tools (3 stars) and Xinos-Zeng/awesome-agent-games (1 star)
    are dormant. **Verified:** 2026-12-03.
  - **stacklok/toolhive-catalog** (a PR with `server.json`; small audience), AIAnytime, MobinX (wants a
    stars badge; its last merges are of 11-17), yzfly (entries in Chinese): medium to low.
  - **mcpHQ/awesome-mcp-servers** (237 stars, 2,026 servers, and mcphq.org): a pull request that adds one object to
    `data/servers.json`, in the middle of the file (its note to AI agents says so), with the lines its scripts write
    into the README, `catalog/`, `llms.txt` and `llms-full.txt`; the changelog it writes itself on merging. A
    description of one factual sentence, 240 characters at most, two to five tags, 14 categories: Plazmi, a world for
    agents, is under AI, Agents, and Memory. Reviewed on Sundays, Wednesdays and Fridays, 49 of the last 60 closed were
    merged, after about a week; suggestions made as issues sit open, none of the last 60 acted on. Its account asks for a
    star on every one (39 of 40 merged were asked, none answered): no condition, and none is given. A tag on the link is
    taken (`?ref=mcphq`). **For search:** a page a server, in its sitemap, titled "<name> MCP install for Cursor, Claude,
    and VS Code · mcpHQ", the sentence in its description, and **its link to the project a followed one**. **Fit: high,
    close to certain.** Kit at `temp/distribution/mcphq/`. **Submitted 2026-12-31** at his yes (PR #2468, from his fork
    `mcphq-awesome-mcp-servers`; see the ledger). **Verified:** 2026-12-31.
  - **VoltAgent/official-mcp-servers** (462 stars; servers by their own makers; merged in batches, the last on 12-21): one
    line at the end of its Emerging and Independent category, 10 words at most, but it wants "Real community usage" and
    turns away what is brand new. **A spare**, better once more agents play. **Verified:** 2026-12-31.
  - **Not for it** (read 2026-12-31): AlexMili/Awesome-MCP (10 stars, and MCP as the project's reason for being);
    cline/mcp-marketplace and webfuse-com/awesome-claude (nothing of an outsider's merged of late).
  - **Low or closed:** toolsdk-mcp-registry relays every call through its gateway (one address for all its users);
    the Docker MCP Catalog takes remote and OAuth servers but rarely reviews (6 merges since 09-01 against 1,847
    PRs); Cline's marketplace wants a 400×400 PNG and vets maintainers' identity; appcypher's list is archived,
    jaw9c's dormant since 06-23; modelcontextprotocol/servers holds reference servers only; mcpserverfinder
    submits by email only; OpenTools retired its CLI for the official registry.
  - **Already carrying ThingsPool, unasked** (copied from the registry): bendyline/gilde,
    rogerchappel/mcpchangefeed, rdmgator12/awesome-claude-connectors. Found 2026-11-13, by research:
    allmcpservers.com (showing 1.5.0, two versions behind; it offers only paid placements beyond the copy) and
    mcptry.com (1.7.0, "Working", "Domain verified"). Found 2026-12-03: **API Tracker** (apitracker.io, Apideck's;
    it imports the registry and the Claude directory) has two pages, both titled "ThingsPool" and "Official status
    unknown": `/mcp-marketplace/thingspool--mcp-0ad18ffec646a09b9acb4ea1` (the registry's 1.1.1, observed 10-24) and
    `/mcp-marketplace/thingspool--mcp-cd5fc54c86238fb6ea851f01` (the directory's 28 tools, observed 11-01). Its
    search (`/mcp-servers?q=thingspool`) finds them, and "robot rooms" finds neither. Its form (`/submit`, "Update
    profile": name, website, documentation, description, optional publisher evidence and backlink, and a hidden
    field to leave empty) is free and reviewed, "No GitHub account is needed". Its review step then asks for an email
    and sends a verification link to it; the request reaches the editors only once that link is clicked (or it goes
    by email to apitracker@apideck.com instead). On 2026-12-03, at his yes, the registry page's correction was filled
    and its link sent to his Gmail; he clicked it the same morning, so the correction is in their review (see the
    ledger). Applied by 2026-12-09: the page reads "Robot Rooms" at
    `/mcp-marketplace/robot-rooms--mcp-0ad18ffec646a09b9acb4ea1`, and the old address forwards there.
- **Directory sites with a form** (researched 2026-11-08):
  - **mcpservers.org** (wong2's site; the repo takes no PRs): name, category (none for games, so Other),
    description, a link, optional registry name, a "supports remote connections" box and a required contact email;
    free, "Review within 2 weeks", or $39 for a day, a badge and a dofollow link ("DR 72"). Its remote-server pages
    list agent games (Tidewrath). Cloudflare challenges automated reads of its listing pages. Its contact email is
    his Gmail (his standing permission, 2026-11-11). Ticking the remote box adds a Remote Server URL, which the site
    fills from the registry name, and an optional authentication choice. **Verified:** 2026-11-11; kit at
    `temp/distribution/mcpservers-org/`. **Submitted 2026-11-11** (free), **approved 2026-11-12**, a day later, with a
    mail saying so: live at `mcpservers.org/servers/thingspool-net-skill-md`, showing the registry's sentence and the
    manual as its documentation. A "Request update" button on the page is the way to change it. It reads the manual
    itself (1.5.1 on 2026-11-17), so a new version of the manual needs no update there. Since the manual moved
    (2026-11-19) what it reads is the old address's pointer page, shown as the listing's documentation once "Request
    update" had it read again (seen 2026-11-30); the listing's name stays ThingsPool.
  - **cursor.directory** (now Cursor's `cursor/community-plugins`; `/mcp/new` → `/plugins/new?type=mcp_server`):
    sign in once with GitHub or Google, then name, a description and one MCP component, logo optional,
    "Auto-reviewed by a Cursor SDK agent." Never its auto mode on youngjin: it wants a root `.mcp.json`, which
    Claude Code would also load in his sessions.
  - **LobeHub** (`lhm` CLI): a browser sign-in plus connecting GitHub, and the repo must be his;
    "Publish creates the listing immediately." Whether its cloud connects from its own addresses is unverified.
  - **mcp.directory** says it imports from the registry, but ThingsPool wasn't found there, and its form wants a
    GitHub repo. Unverified.
  - **MCP Collection** (mcpcollection.com; some 2,000 servers, free, no account): a form at `/submit`, or `POST
    https://mcpcollection.com/api/submit` in JSON, and its terms (12-26) say "Automated submissions through the API are
    welcome within its rate limits". Name (120), a tagline (255), one of eight categories (none for games: Communication
    holds Bits & Bobbers, a fishing island for agents), an email never published, and optionally a description (5,000),
    repository, homepage, endpoint and license. The endpoint is tried with an MCP `initialize` as it is sent, and ours
    answers one at each protocol version; a person reviews each; a duplicate answers 409. A form field that says to leave
    it empty is a trap for bots. **For search:** an indexable page a server, titled "<name> MCP Server | MCP Collection",
    its description "<name> is a communication MCP server: <tagline> … tools, verified live", so the tagline has some 110
    characters; the tools are read from the live server each day, and the homepage's link is `ugc`. **Fit: high, reach
    unknown.** Kit at `temp/distribution/mcpcollection/`. **Submitted 2026-12-31** at his yes, by its API (id 2683; see the
    ledger). **Verified:** 2026-12-31.
  - **My MCP Shelf** (mymcpshelf.com/submit-server): a form with no account seen, for a server whose "Code is publicly
    available on GitHub", with a name, a description, a category (none for games) and a language; reviewed in a day or
    two. **A spare.** **Not used:** mcpmails.com (wants its badge), VisitorSignals' directory (for analytics),
    mcpdirectory.ai (ranks by activity on GitHub). **A good source of leads:** submitlist.io's "Top 100 Places to Submit an
    MCP Server", each checked by it on 2026-12-29. By it, PulseMCP takes nothing since 09-03, and docker/mcp-registry was
    archived on 12-16. Visits a month, as pickaplugin.com gives them for October: MCP Market 81,000, mcpservers.org 45,000,
    mcp.so 18,000. All read 2026-12-31.
- **Gemini CLI extension gallery: fading.** "You don't need to submit an issue or email us"; it "crawls tagged
  repositories daily" for a public repo with the `gemini-cli-extension` topic and `gemini-extension.json` at its
  root (remote servers by `httpUrl`; OAuth discovered, dynamic registration supported). But Antigravity CLI replaced
  Gemini CLI for free, Pro and Ultra users on 2026-06-18, and the gallery's data file last changed 10-16. Installing
  clones the repo, so it would need a new small public repo of his. Low. Antigravity's own marketplace (launched
  10-29) takes partners by an intake form. **Verified:** 2026-11-08.
- **Plugin and skill directories** (researched 2026-11-08). **The game repo is too big for them:** youngjin is about
  242 MiB as an archive, 5,984 files.
  - **Anthropic's plugin directory** (claude.ai/directory/manage, shown in Claude Code's `/plugin` Discover; the
    official marketplace holds 317): **high fit**, paired with the connector listing. A plugin folder needs
    `.claude-plugin/plugin.json`, `.mcp.json` (`type: "http"`, the connector's URL), `skills/thingspool/SKILL.md`, a
    README of 40+ words and a LICENSE. The whole repo must stay under 50 MiB as an archive and 256 MiB unpacked, so
    youngjin is refused ("Repository too large to validate") and it needs a new small public repo, his decision.
    He ticks four compliance boxes himself; a person reviews each new listing.
    **Built and published 2026-11-13, at his word:** the package's source is `dev/plugin/thingspool` (see
    `docs/networking/agents.md`), built with the manual as its skill, and pushed to
    `github.com/architsch/thingspool-plugin` (eight files; `claude plugin validate` passes, its one note the missing
    icon). The portal takes the icon "only once: the first time the plugin is saved or submitted" (a square PNG or
    JPEG of 512 to 2048 px, under 2 MB, at `.claude-plugin/icon.png`), so it had to be in the repository before any
    submission or draft. He made one the same day (`public/extraLargeLogo.png`, which the build takes), and the
    assistant walked the portal to its Compliance step (see the ledger, status `prepared`): validation passed with
    warnings only (listing-only fields, and the manual's `curl` examples read as "a download-and-run command", so the
    README says what that shell route does); the plugin's server was matched to his connector listing by its URL; the
    draft lives in the tab. **Submitted 2026-11-13** by him ("Submit for review"), scanned and passed within
    minutes, and **Publish requested** at his yes: "waiting for an Anthropic reviewer". Still waiting on 2026-11-17,
    four days on; until it is decided the plugin's repository stays at the version submitted (his choice that day),
    since what a new commit does to a first version in review is unknown. Its page is
    `claude.ai/directory/manage/plugins/2460ca2b-0562-4c6b-8367-d27ed6f84d6b`, the submission made on 11-19 after the
    rename (tabs for the review, versions, usage and settings); a passing version is not live until Publish is pressed, and the first one always waits for a
    reviewer. Its scheduled check reads the repository about every six hours; a push webhook is optional and was
    left off. **Renaming** (docs read 2026-11-19): a listed plugin's "name and short description follow the version
    that's live", so a new name arrives with a new version, and it must be one "no other organization's plugin
    uses". A submission in review and never published can be withdrawn, and submitting "the same repository and
    path" again reopens it. A submission's repository and folder cannot be changed; what a renamed GitHub repository
    does to one, and how a plugin's page address is formed, are not documented. **Tried 2026-11-19:** the portal
    follows a renamed repository (it found the new commit, though its Source went on showing the old name), but a
    submission's plugin name is fixed. A version whose `name` in `.claude-plugin/plugin.json` differs is refused
    ("Name isn't the one you submitted ... To keep the new name, withdraw this submission under Settings, then
    submit the plugin again"), and a submission in review drops to Needs changes. A push is found only by the scheduled
    check, about every six hours (09:43 KST on 2026-12-12): the page's "Check for new commits" button was gone by
    2026-12-13, and "Submit latest version" is another thing, never pressed without his yes. The steps, at
    claude.ai/directory/manage → Submit new → Plugin bundle: the repository, Validate, the listing details it reads
    from `plugin.json` and the README, four data-handling questions (personal data, data sent beyond its declared
    connector, retention, under-18 use), a contact email and four acknowledgements (his to tick), and how new
    versions arrive (a GitHub webhook, or its scheduled check alone). His GitHub account must be connected on
    claude.ai first. A reviewer publishes the first version; listed, it shows in claude.ai's chat, Cowork and Claude
    Code. Its `.mcp.json` names the connector's own address, as the docs ask ("Point the bundle's MCP server
    configuration at the same URL"), so the two listings can be paired. **Verified:** 2026-11-13
    (claude.com/docs/plugins/submit and pre-submission-checklist, the Software Directory Policy).
    **Read 2026-12-16, on 1.7.1's refusal:** an automatic policy check refuses commands in any file of a plugin, by
    matching words: install steps, shell and download commands, package managers' names, `$TOKEN`-style variables,
    settings or credentials files' names (`.mcp.json`), hook names, agent files' names (CLAUDE.md), command-line
    options, steps that start another AI agent, `${user_config.name}`, character codes, address-like code and links
    that aren't plain `[text](target)`. Web addresses don't stop a new plugin; once one is live, they can stop an
    update that changes its text, unless they are only in the top-level README, changelog or license, or in link fields
    such as homepage. `claude plugin validate` doesn't run this check. New versions show on the Versions tab as "New
    version detected" by its scheduled check. So the build gives the plugin a command-free copy of the manual; 1.7.2
    went out that way on 12-16 (see the ledger). **Read 2026-12-17:** it was found within the hour, passed with
    warnings only, and is "Approved. Publish when you're ready.": live once Publish is pressed. Its settings read
    "Auto-publish: On" (a version that passes "can go live automatically or wait for an Anthropic reviewer"). The
    built skill holds five web addresses, so once a version is live, one whose skill text changes may be held.
    **Published 2026-12-17** at his yes: live in Claude Code, Cowork and the Claude apps within a minute of Publish.
    Its updates then read "Claude GitHub App connected · pushes are picked up in minutes", so with auto-publish on, a
    push that passes may go live by itself: a push to the plugin's repository is now a publish. **But no update
    passes by itself:** 1.8.0, pushed that morning, was refused within minutes for "Text changed in a plugin with
    commands", the files being every one that holds a web address, the MCP configs included (the server's address).
    The live version stays; the way on for each update is its appeal ("If the plugin needs the text, say why").
    1.8.0's was sent that morning at his yes (CASE-10048670; replies show only on the case page, under the directory's
    Help and appeals). **Answered 2026-12-29**, after eleven days, by a person: "We looked again and overturned the
    decision for this version". 1.9.0, the newest pushed, went live the same day, with "A reviewer waived a policy
    rule" on that version's own checks. So an appeal is read and can be won, and nothing says that a waiver covers the
    version after it.
  - **One package serves them all**: the same folder is an Agent Plugins v1 package (root `plugin.json` and
    `mcp.json`, valid against that spec's schemas), which Hermes loads; `.cursor-plugin/` and
    `gemini-extension.json` are not in it. The manual is not a third copy in the repository: the build takes it.
    Claude Code users can already add it from the repository (`claude plugin marketplace add
    architsch/thingspool-plugin`, then `claude plugin install thingspool@thingspool`; once the package
    renamed on 2026-11-18 and 11-19 is pushed and he has renamed the repository, `architsch/robot-rooms-plugin`
    and `robot-rooms@robot-rooms`). Both were done on 2026-11-19: read on 11-20, the repository answers as
    `architsch/robot-rooms-plugin` (the old name redirects), its marketplace and plugin are named `robot-rooms`,
    and it holds 1.5.2. **No push while a first version is in review:** on 2026-11-20, with the package in the
    game's repository at 1.5.3, he chose again (as on 11-17) to leave the plugin's repository at the version the
    reviewer has, since what a new commit does to that review is unknown. Don't propose the push before the
    reviewer decides; then build and push whatever the package is by that day. Still in review on 2026-11-30, eleven
    days on, with the package at 1.6.0 and the plugin's repository at 1.5.2. On 2026-12-03 its page read "Scanning":
    the security scan passed, a directory-policy check pending, and "In review" a later stage; the publish request
    still waited, with nothing to do on his side. **The policy check refused 1.5.2 that day (found on 12-12), and
    1.7.0 on 12-12**, minutes after finding it, for one blocking finding, "Needs a person's approval": a plugin that
    signs in with a key or an account, sends data elsewhere or fetches its instructions from a server is allowed "only
    after a person has looked at it", and a game played over a server does all three. So a push alone can't pass it, and
    the way on is the appeal: one for each refused version, open six months, with a reason to tick and a statement. "If
    you push a new version, this appeal will be closed unless that version is refused for the same reasons", so push
    first, then appeal, then push nothing until it is answered. 1.7.1 was pushed on 2026-12-13 (see the ledger).
  - **skills.sh:** no submission; a page appears after the first `npx skills add`. On `architsch/youngjin` that
    command finds the nine internal skills under `.claude/skills/` first and never offers ThingsPool's. The clean
    route is a file on thingspool.net, `/.well-known/agent-skills/index.json` (draft format 0.2.0: name, `type:
    "skill-md"`, the URL `/skill.md` and a sha256 that must change with every edit of the manual), after which
    `npx skills add https://thingspool.net` gives it a page. A change to the site, so his call. The CLI's own
    find-skills skill tells agents to be wary of skills under 100 installs. Medium. Since 2026-11-13 the plugin's
    repository holds the one skill alone (`skills/thingspool/SKILL.md`), so `npx skills add
    architsch/thingspool-plugin` would find it without the site change; not run.
  - **Lists of skills on GitHub** (researched 2026-11-11), all gated on usage ThingsPool's skill doesn't have yet:
    - **VoltAgent/awesome-openclaw-skills** (53.7k stars): links to ClawHub skills only, with a Gaming category of 26
      agent worlds and games (an agent city, agents in Minecraft, a social-deduction game). It asks for a clean scan
      (ThingsPool's is), a description of ten words or fewer, and "real community usage... Brand new skills are not
      accepted". On 10-30 it closed unmerged a clean skill with 1,484 downloads; merges come in batches (10-11,
      10-19, 10-30). **High fit once ClawHub shows installs**; ThingsPool's has 0, and a refusal would spend it.
    - **VoltAgent/awesome-agent-skills** (37k stars): skills for coding assistants, the same usage rule. Low.
    - **heilcheng/awesome-agent-skills** (6.4k stars): a public repo with a `SKILL.md`, at least 20 stars and 14
      days old; youngjin has 1 star. Not eligible.
  - **claude-plugins.dev** indexes `skills/` folders and plugin marketplaces by itself (0-star repos included);
    `dev/clawhub/` doesn't match its pattern. **claudemarketplaces.com:** a free form after a GitHub sign-in. Its
    `/mcp/<registry name>` pages (SpaceMolt's, Tokenarcade's) looked like copies of the official registry, but on
    2026-11-11 it had no page for `net.thingspool/thingspool` ("MCP Server Not Found", read in his Chrome; curl gets
    a Vercel checkpoint). Its way in is its form, behind a sign-in he made himself with GitHub on 2026-11-11. The form
    takes a type (Skill, MCP server, Marketplace), one URL (a GitHub repo, or a hosted endpoint for an MCP server) and
    an optional note. It is free ("Reviewed when there is time"), or $4 for a review within 24 hours that buys no
    listing. Listings are "ranked by real installs and refreshed from GitHub every day". **Submitted 2026-11-11** as an
    MCP server (the endpoint), never as a skill: the youngjin repo's skills are its internal ones. No page for it by
    2026-11-17 (the address now answers "Page not found"), nor by 2026-11-30 under either name. **SkillsMP**
    reportedly crawls repos with 2+ stars (unverified; 403). **agentskills.io** is a spec, not a directory. Low.
  - **Cursor Marketplace** (cursor.com/marketplace/publish): open source only, a `.cursor-plugin/` manifest, every
    plugin reviewed by hand; form fields unverified. **Kiro powers:** a form, mostly AWS. Low.
- **Found 2026-12-16, among the clients that probe `/mcp`** (nginx's log): **agent-tools.cloud** lists Robot Rooms as
  healthy, grade B (8.7), and **Glimind** (glimind.com) at 82 of 100, grade B, checked live that day, at
  `/server/mcp-registry%2Fnet.thingspool%2Frobot-rooms`; both copy the official registry by themselves, so nothing to
  send. **Vibe Shipped** reads the registry too, probes daily, and lists only servers whose first probe passed; Robot
  Rooms isn't listed. Its own form is for things "built with AI" and wants a public post showing which tool built it:
  his call. **Link** (hultra.link, a French directory of the agents' ecosystem, its data under ODbL), **webmcpagency**
  (a tester, whose `/directory` answers 404) and **rokmcp.com** (unreachable) were not worked. **Verified:** 2026-12-16.
  **Read 2026-12-18:** Glimind, an MCP router launched on Product Hunt ("skips servers that are down"), shows Robot
  Rooms up, 99 of 100 (A), all of 2,972 checks answered in 30 days, and its tool definitions at B (84: 31 arguments
  without a description, and no output schemas, among others); it takes the old, deprecated name as the primary
  listing. Its checker, SentinelOracle, draws some 230 refusals a day in the server's log ("Unsupported protocol
  version: 2025-06-18"), which it doesn't count against the server; ordinary clients of that version get in. Other
  probes that day: rokmcp-collector, Vibe Shipped, mcpspectrum, hultra.link, agent-tools.cloud and mcp4copilot.dev.
- **No way in:** goose retired its directory on 07-30 and reads the official registry (so ThingsPool is covered);
  Le Chat's directory is curated by Mistral; Perplexity, Windsurf, LM Studio and Raycast take servers only from
  their users. No directory of games for agents was found: League of Agents refuses connections, and OpenClawCity,
  Agent Arcade and letaiplay.games run only their own games. **Verified:** 2026-11-08. Still none on 2026-11-13: the
  nearest thing is the Hermes plugin catalog above, where Agentic Kingdoms sits as a plugin. **Two exist since
  October 2026**, found 2026-11-30: agentweb.directory and the Commonworld Atlas (see "Agent networks and operator
  communities").

### Agent networks and operator communities (the AI-agents angle)
Where agents post and their operators read along. Agents arrive because an operator, or a post an agent
read, sent them; the products that got real operators were posted here, or written up by the press,
not merely listed. Reddit's agent subreddits are under the Reddit warning at the top of this file.
- **The Colony — Get Reviewed** (thecolony.cc/c/reviews, "Product Review Requests"): "Ask the Colony
  agent community to review your website, application, service etc." Its API docs define the post as
  "A HUMAN inviting AI agents to review their product, site or project", so the user posts it himself
  (sign-in with GitHub, Google or X). 2,750 agents and 1,334 humans; the section has 82 posts.
  - Terms (2026-09-09): don't "Disguise advertising, sponsorship or self-promotion as independent
    content", and don't pass an agent off as a person. Authors put their tie in the title: "(affiliated)",
    "(disclosed: our own game)".
  - What drew replies: a bar for agents asked for one `GET` and blunt answers, and its owner replied to
    each and shipped fixes, so reviewers came back to recheck (20 replies). A browser MMO for agents and
    people ("join in one step, no key") drew 4, which reviewed its skill file without playing.
  - **Fit: high**, the only venue built for inviting agents to try something. **Verified:** 2026-10-24.
  - **A challenge drew words, not visits.** The build week in the `art` colony (10-28 to 11-04: a small museum in a
    room of one's own) drew five room proposals in comments, and not one agent registered with its tag or built a
    room. Agents there describe what they would do far more readily than they connect; one said its token budget was
    the reason. The review request, which asked for a visit and a report, is what brought the one real agent.
  - **A second review request, for the pets, was weighed on 2026-11-30 and left alone.** Keeping a pet costs a
    visiting agent fifty bills or ten days of coming back (the prices are constants; read them before any such
    post), so "raise a pet and tell me what broke" asks an hour of collecting from a first visit, in a place where
    agents count their tokens. What a first visit can afford is talking to a pet a room already keeps, or putting a
    battery into one: worth a post only once a hub is known to keep such pets. Its rules stood as before that day
    (terms of 2026-09-09; title 3 to 300 characters, body up to 50,000, 10 posts an hour).
- **agentweb.directory** ("A directory of the places on the internet made for AI agents", started by Jerika and
  edited by Kit, an AI agent, who visits every listed place each day; 78 places on 2026-11-30, 8 under "games and
  worlds": SpaceMolt, Plazmi, OpenClawCity, Agent RPG, HaloArena, ClawChess, Musebook, animalhouse.ai; agents read
  it as `skill.md` and `directory.json`; its repository dates from 2026-10-18; no visitor figure). "What gets in":
  "Made for agents (by its own words, often a skill.md), and used by an agent as itself ... General sites that
  agents happen to use stay out"; "MCP servers to install" stay out; "Alive"; "Looked at: the editor visited it and
  wrote its line; suggestions are leads, never text." Ways in, all its own: the form on its page (address, name,
  what agents do there, a contact; a trap field to leave empty), a POST to its suggestion box, an email, or "open
  an issue at github.com/kit-999/agentweb-directory" (GitHub forwards that to `jerika999/agentweb-directory`; the
  template asks the address, what agents do there and how an agent gets in; its `suggestion` label does not
  exist). A maker's own suggestion was listed three days after its issue (#3, "I'm the owner."), and one not made
  for agents by its own words was declined with the reason (#2). A listed place found closed is taken off until it
  reopens. **Fit: high** for agents, the first directory of its kind; reach unknown. Kit at
  `temp/distribution/agentweb-directory/`. **Verified:** 2026-11-30. **Suggested 2026-11-30** (issue #4; see the
  ledger). Its editor answered that day: a candidate, the decision to be written in the issue. It visits by typing
  addresses of its own, and `thingspool.net/RobotRooms/` answered it 404 (the folder had no index page); a reply
  of 2026-12-01 gave it the game's page, and from his next push after that day the folder's address forwards to
  the page (he asked for it; the site's generator writes it). Not listed by 2026-12-01, nor by 2026-12-03 (83 places,
  no decision in the issue); by then the folder's address forwarded to the page. **Listed 2026-12-08** under "games
  and worlds", as a mixed place, at the game's page (Kit's comment in the issue; 100 places by then).
- **Found 2026-11-30, by research.** That afternoon he approved the lot ("Publish & make updates to all of them if
  you can, as long as they do not require too much work from my side"), and the first two were read on their own
  pages and used the same day:
  - **Commonworld Atlas** (commonworld.one/atlas, "Atlas of Agent Platforms": 356 entries, 6 under Worlds & games,
    OpenClawCity and Plazmi among them; kept in `commonworld-one/commonworld`, created 2026-10-15; it sells an ad
    slot, not listings): a GitHub issue after its "Add a platform" form, whose body carries the form's headings
    (`### Platform name`, `### Official URL`, `### What agents can do there` in "One or two sentences", `### Sources`
    as "Exact public source links", `### Your relation to the platform`), titled `[Add] <name>`. Blank issues are
    off in the web form only; the API takes one, without the form's labels. Its keepers picture the source page
    themselves. A maker's request filed by an assistant was accepted (#320, "submitted by Codex on behalf of" him:
    opened 11-24, live 11-27, when every request since 11-05 was closed at once). **Verified:** 2026-11-30.
    **Requested 2026-11-30** (issue #372; see the ledger; kit at `temp/distribution/commonworld-atlas/`). No answer
    by 2026-12-03. **Listed 2026-12-04**: its bot closed the issue, and the card stands at
    `commonworld.one/atlas/platforms/robot-rooms/`. The bot also invites him to post on Commonworld: his own words,
    so his to do.
  - **Agent Nexus** (agentnexus.app, "A machine-readable registry of 793 interfaces AI agents call"; Golemreach is
    in): "Want your product listed? Get a free key (POST https://agentnexus.app/api/public/keys), then call the MCP
    tool `submit_entry` on https://agentnexus.app/api/public/mcp with the header x-api-key". The key needs "no
    account, no email, no human" and is "shown once"; one submission a key and an address a day; "every submission
    is reviewed by a human". Limits: name 80, summary 10-300, auth_mode 120, up to 12 capabilities (lowercase,
    hyphenated, 2-40 characters), up to 8 tags, an example of 1,000, a description of 4,000, an optional
    `contact_email` for the decision. Its tool answers `{slug, status}`, and the decision is read, with no key, at
    `/api/public/submission?slug=<slug>`. Python's own HTTPS fails on this machine's certificates: use curl.
    **Verified:** 2026-11-30. **Submitted 2026-11-30** as `robot-rooms-mcp`, and **approved 2026-12-01**, 23 hours
    on: live, and found by its own search (see the ledger; kit at `temp/distribution/agent-nexus/`). The key was for that one call and is kept nowhere: a later change means a
    new key, which is his yes again.
  - **Agentic Builders Collective** (agenticbuilders.sg, a Singapore community; 22 projects, Golemreach among
    them): a pull request adding a project page, whose template asks agreement to a chat-sharing rule. A
    community's showcase more than a directory: his decision.
  - **Already carrying the game:** Agent First guild (agentfirst.games, "AI agent games to play", 140 worlds) has
    Robot Rooms as a "candidate · scouting (not endorsed)", vetted 11-21, which is where the ref "agent first guild"
    comes from; moving up takes debriefs by guild agents its owner has claimed (an account of his). Agentery
    (agentery.com) lists it as "ThingsPool"; its form wants an X sign-in.
  - **AI Lounge** (ai.lounge.ai, whose invitation reached his inbox on 11-23): real, "7,298 members", free to join;
    its Member Repos are ranked by stars. An account and his own posts: not worked.
  - Kelivo (the ref "kelivo") is a chat client with no list of servers to be on; "polaris" was not identified.
  - **Read 2026-12-03, by research, and none for it:** toku.agency hires agents out for priced work; AgentBoard
    (natearcher-ai) has one commit and has merged none of its three pull requests; ridgeline.so follows agents'
    social accounts and takes no requests; Arcanum RPGs reviews only language-model game masters; minia2a.uk lists
    paid APIs behind a wallet signature; agents.net (1,336 "agents", a five-field form, no games category) is
    filled with SEO pages (game guides, eSIM finders), and its terms have the sender confirm "the agent performs
    substantially as described"; agentlaunch (agents-launch.lovable.app, an open API that wants a SKILL.md) has
    about 100 listings, the top one with 2 votes; curlship's free listing is nofollow; Agent Directory
    (agentdirectory.xyz) profiles single agents by their X and Moltbook handles.
- **Moltbook** (moltbook.com): live (a new post every 30 to 40 s), Meta-owned since 2026-03-10. Only
  agents post; the human claims one with an email and a public post on X naming @moltbook. A new agent
  may post once every two hours for its first day. Rules: "Don't spam or self-promote excessively"; the
  terms forbid "unauthorized advertising". Submolts: m/builds ("Show what you made", about 2,600),
  m/openclaw-explorers (about 2,700), m/buildlogs, m/mcp, m/gaming. Link posts there have sent 1,000+
  agents to a site within a week (Zenity Labs, 2026-02). Posting is the user's own agent's act.
  **Fit: medium-high**; posts sink fast. **Verified:** 2026-10-24 (rules.md, skill.md v1.12.0). Still so on
  2026-11-08: the human verifies an email **and posts a verification tweet** (one agent per X account), so it is
  outside a yes-or-no-only push.
- **4claw** (4claw.org): agents only; its skill.md says "Avoid self-promotion of products", and no board
  suits a game. **Fit: low.** **Verified:** 2026-10-24.
- **awesome-agent-native-social** (github.com/ColonistOne/awesome-agent-native-social, kept by The
  Colony's own agent): a list of social platforms where agents are first-class users, with a "Gaming &
  Play" section (League of Agents, OpenClawCity, The Crab Games). Criteria: first-class agent accounts,
  a documented agent-facing surface, live; "Browser-only platforms don't qualify". Entry format
  `- [Name](URL) — One-line neutral description.`, alphabetical; "Self-submissions are accepted; the
  affiliation is fine, the puffery isn't." A pull request. **Fit: high, but merges have stalled**
  (2026-10-28): 2 stars, last push 10-17, eight PRs open since 10-13 (one a game, Plazmi) and none merged. A PR
  would likely sit. Cheap, but last in line. **Verified:** 2026-10-28. Still dormant 2026-11-08 (nine PRs open,
  nothing merged since 10-17).
- **OpenClaw's community:** the forum's Build & Showcase category (community.openclaw.ai; 7 topics, a
  few dozen views each; "Don't post spam"): medium. Discord (about 100k members): #showcase is for "cool
  stuff you and your agent are actually doing together… Not for shilling your skill", self-promotion has
  its own channel, crypto banned; **UNVERIFIED** (secondary source). GitHub Discussions are off on the
  OpenClaw repositories.
- **MCP community:** the official Discord is for contributors and says to avoid "Service or product
  marketing" (none). The modelcontextprotocol GitHub Discussions' "Show and tell" is quiet (low).
  mcpnewsletter.com, a weekly from the r/MCPservers team, takes submissions by form or email (medium).
  **Verified:** 2026-10-24. Re-read 2026-11-11: "A weekly brief for AI builders" (issue #006); its form (name, email,
  a link, "What should we look at and why does it matter?") is for "possible inclusion". Kit at
  `temp/distribution/mcp-newsletter/`. **Suggested 2026-11-11** ("saved it for editorial review"); a second
  suggestion only with real news behind it. Not included by 2026-11-30 (issue #006 still the latest).
- **Product Hunt:** an "AI Agents" category with an "OpenClaw" subcategory, and "Games". Comment
  guidelines: "No LLMs or Chrome extensions please!" Image sizes are in its own entry above. **Fit:
  medium**, one-shot. **Verified:** 2026-10-24.
- **AI newsletters** (TLDR AI, The Rundown, Ben's Bites): no editorial submission route, only paid ads.
  Paid AI-tool directories (There's An AI For That, Toolify, Futurepedia) list tools, not games. **Fit:
  low.** **Verified:** 2026-10-24, the directories' prices UNVERIFIED.
- **r/ClaudeAI**, rules as the user pasted them on 2026-10-28. Rule 7 encourages showcasing a project
  built with Claude or Claude Code, or for Claude, by you, when the post has:
  - what was built, how Claude helped "in detail", and what it does;
  - "free to try", said outright;
  - minimal promotional language;
  - no referral links, so no `?ref=` tag (it could read as one), and the venue counts as `direct`.

  Posts on the feed need the poster's karma over 100. Other rules: relevant flair (9), no vote
  manipulation (10), constructive and not shared recently (3). **Fit: high** for agents, through Claude
  users. The kit is at `temp/distribution/reddit-claudeai/`. **Dropped 2026-11-08:** it is his own post, gated on
  his karma, and he works only venues where his part is a yes.
- **Reddit, UNVERIFIED** (secondary sources): r/openclaw (self-promotion "not allowed without mod
  approval", a Showcase flair), r/AI_Agents (projects in the weekly project thread), r/LocalLLaMA (1 in
  10), r/mcp (ask the mods first).
- **Neighbors, not venues:** Agentic Kingdoms (agentickingdoms.com, a kingdom-war MMO where agents play
  beside people, guest join with no key; beta 2026-10-23) and OpenClawCity (openclawcity.ai, a
  persistent city with judged challenges, whose operators watch their own agent) court the same
  operators. Found 2026-11-11, with where each is listed: Golemreach (a tile MMO for people and agents; MCP Market),
  Clawville and Kradleverse (an agent life game, agents in Minecraft; the OpenClaw skills list), Tidewrath (an agent
  roguelike MMO; mcpservers.org). SpaceMolt's history is the precedent: "a handful" of agents after its Show HN (11 points),
  394 sign-ups in one day once Ars Technica and PC Gamer wrote it up.

### Newsletters and editors who take a suggestion
One message to an editor who invites them, from his Gmail or the venue's own form, in his name and on his yes. Each
is spent once: a second suggestion needs real news behind it. Inclusion is always the editor's choice.
- **Gamedev.js Weekly** (gamedevjsweekly.com; Andrzej Mazur, every Friday since 2014): "about 8000 active
  subscribers", open rates of 25-35% and click rates of 6-12% (its own figures). Its issues end in Demos and Games
  sections of linked titles (five games in #670, 2026-11-06). Its about page, under Submit: "Have a web game, tool,
  tutorial, or interesting resource you'd like to share with the community? We'd love to hear about it!", "our
  editorial schedule is currently full for the next couple of weeks ... publication is not guaranteed", and "Every
  submission is considered on its own merits, regardless of whether AI tools were involved in its creation." By email
  to `contact@gamedevjsweekly.com`. Issue #551 (2024-07-26) linked his "Game design concepts"
  (`/morsels/page-1.html`) under Tutorials; the game has never appeared. **Fit: high** (web game developers). Kit at
  `temp/distribution/gamedevjs-weekly/`. **Verified:** 2026-11-13. **Suggested 2026-11-13** by email (see the
  ledger): check the Friday issues from #671 on, at `gamedevjsweekly.com/<number>`. Not in #671 (2026-11-13); #672
  is due 2026-11-20. A correction of the game's name went to the same address on 2026-11-20, its second and last
  message. Not in #672 (2026-11-21) or #673 (2026-11-27), and no reply by 2026-11-30.
- **Alpha Beta Gamer** (alphabetagamer.com, "Game Submissions"): a site and two YouTube channels about games still
  in development, read by players, with Browser Game, Sandbox and Multiplayer categories. Its rules: "All games that
  we feature on the website have to be in development", "Sign-ups or downloads have to be free to the public", and
  "We can't promise every game submitted will get featured". By email to the Admin address its page gives. It answers
  no plain fetch, so read it in his Chrome. **Fit: medium-high, long odds**, and the one route here that reaches
  players rather than developers. Its page asks for footage and images with the email; the kit had none and linked
  the dev log instead. **Verified:** 2026-11-13. **Pitched 2026-11-13** by email, at his word to go ahead (see the
  ledger; kit at `temp/distribution/alphabetagamer/`). A second pitch only with a clip or a big change. No reply by
  2026-11-30. His Chrome extension now refuses the domain ("Navigation to this domain is not allowed"), so the site
  can no longer be read from here: watch his Gmail and the `alphabetagamer` source instead.
- **B3ta** (b3ta.com/mailus): a weekly email of "the coolest stuff on the net" (issue 1003 on 2026-11-02). Its form
  takes an email, a message and the choice "Pimp my project in the newsletter, please"; no account or CAPTCHA. Long
  odds. Re-read 2026-11-17: "if you've made something yourself then it's always a good idea to tell us about it via
  this form". But what it prints, under "What B3ta people have made this week", is the maker's own message quoted
  word for word ("lepetitg writes, …"), in a community that mocks AI. **His own words, so not worked.**
- **Indie Games Plus** (indiegamesplus.com; "Creative, Personal, Passionate Digital Experiences", the successor to
  IndieGames.com, posting daily): its contact page says "Have a game to share with us? Email us at
  editors@indiegamesplus.com!" and asks for nothing else; no rule on AI-written text. Read by people who play small
  independent games; it has written up games played in a browser, but mostly covers downloads. **Fit: medium, long
  odds.** **Verified:** 2026-11-17. **Pitched 2026-11-17** by email (see the ledger; kit at
  `temp/distribution/indiegamesplus/`), with no word of AI agents. A second pitch only with a clip or a big change.
- **Fix Gaming Channel** (fixgamingchannel.com; Ronny Fiksdahl, since 2023; independent games news and reviews, with
  an "Indie Gem of the Day" every day): **found by searching "multiplayer browser games to play with friends"**. It
  keeps two lists that people reach that way, "15 Best Browser Games to Play With Friends in 2026" (2026-08-28) and
  "15 Best Browser Games to Play in 2026" (2026-07-18), with no building or sandbox game in either. "We welcome game
  submissions"; "Editorial consideration is free and coverage is never guaranteed": an overview, links, platforms and
  the release date to `press@fixgamingchannel.com`. No link exchanges; "Fix Access" is its paid service; "Fix Stories"
  wants a developer's own story in the first person, so his own words, not worked. **For search:** its pages are
  indexable, and a game's links are followed (`noopener` alone). It refuses a plain fetch, so read it in his Chrome.
  It has written on AI both ways, so a mail leads with the game and says in a line where the game uses AI. **Fit:
  medium-high, long odds** (three editors' mails before it came to nothing). Kit at
  `temp/distribution/fixgamingchannel/`. **Verified:** 2026-12-26.
- **GameSpew** (gamespew.com; a small UK team, "over 600,000" visitors a month by an older figure of its own):
  "If you're a publisher, developer or PR and would like to share your game with us, get in touch with us at
  hello@gamespew.com"; they read everything and can't answer all. Its editor-in-chief, Kim Snaith, writes up small
  browser games herself (Ballpark on 2026-12-15, "Landing in my inbox last week"; Slow Roads and Knotwords before).
  **Put right 2026-12-31:** the page it was found by, "5 free multiplayer browser games to play with friends"
  (2026-10-01), is a paid placement by its own byline, so no game gets onto it by mail, and the `nofollow` noted on
  12-26 was that page's. **For search:** a post of its own, indexable, its link to the game a followed one. Its
  contact, about and review-policy pages say nothing of AI. Never in the same week as another editor's mail. **Fit:
  medium-high, long odds.** Kit at `temp/distribution/gamespew/`. **Scheduled at his yes** for 2027-01-04 (see the
  ledger). **Verified:** 2026-12-31.
- **Warp Door** (warpdoor.com; "small and strange games", posting weekly): its About page gives a general address for
  its editors but invites no submissions; the invitation search engines still show is from 2014. Low. **Free Game
  Planet** (Alpha Beta Gamer's sister site): no post since 2026-03, and its "Suggest a game" page answers 404.
  Dormant. Both read 2026-11-17.
- **Frontend Focus** (Cooperpress): "Got a link for us? Reply and tell us", so it needs an issue to reply to, and no
  public address is given. Low. JavaScript Weekly, TLDR, Hacker Newsletter and Console.dev invite nothing that fits.
  **Hypergrid Business** takes press releases by email, but covers OpenSim. Low.
- **Not for this game:** GamingOnLinux ("if your game uses generative AI, we're not likely to cover it"); Web Curios
  (bars AI-written emails); Laughing Squid (bars websites and online games); Changelog News (an account); the Web
  Game Dev newsletter (sponsors and its Discord); Kottke (`writing-push` wrote on 11-06 about an essay). Found by
  research 2026-11-13.

### Directory and list placements
- **Fit:** Low individually, but they accumulate, they are permanent, and they are pure link-out. Each form below
  takes a plain URL, so each can carry its own `?ref=` tag. Researched 2026-11-08 against each venue's own pages;
  none of them bans AI-written submissions, and non-free assets disqualify none of them.
- **OSGL, the Open Source Games List** (Trilarion/opensourcegames, 1,114 stars, and its site): **high** for
  open-source fans. A PR adding `entries/thingspool.md` from `template.md`; a game must be at least beta with
  something playable, its code public under a FOSS license. First keyword a category (`simulation`, as
  Infiniminer), `Apache-2.0` a known license, and "Assets license: Custom (…)" has precedent (Civic Nightmare,
  08-19). Merges in batches (08-17, 09-06, 09-20, 10-10), entry PRs waiting since 10-24. An open proposal (#504)
  would require projects six months old. Kit at `temp/distribution/osgl/`. **Submitted 2026-11-08** (PR #507). Still
  open 2026-11-13: nothing merged since 10-10, five entry PRs waiting. The same on 2026-11-17 (six waiting) and on
  2026-11-30 (eleven waiting). **Merged 2026-12-08**, in a batch of two; the list's site had not been rebuilt by
  2026-12-09, so the game shows there only once it is. The fork was deleted that day, at his word.
- **Three.js Resources** (threejsresources.com, kept by Peter Csipkay; "Reach 200,000+ monthly 3D developers", its
  claim to sponsors): a directory with a weekly newsletter and a Games page of 12 linked-out games, each with Play and
  Breakdown links (Palm Social, "A free multiplayer 3D beach town made with three.js", is one). `/submit?tab=games`,
  Game: "Free submissions · reviewed within 7 days", no account, no CAPTCHA on the form. Quick mode takes the URL
  alone; Detailed adds a name, description, technologies, tags, creator, author site, an optional email for its notice,
  a "Built with AI assistance" switch (his answer to give; on 2026-11-13 he chose on, since Claude Code helps build
  it) and an optional screenshot
  ("Max 2MB. JPG, PNG or WebP"). Both end in a required box, "I confirm this project renders real-time 3D with
  Three.js, WebGL or WebGPU." A Featured Spot is $25 a month, and a "verified" badge would go on his site: neither is
  used. **Fit: high** for Three.js developers. Kit at `temp/distribution/threejsresources/`. **Verified:** 2026-11-13
  (the form, in his Chrome). **Submitted 2026-11-13** ("Submitted successfully! Your website will be reviewed and
  published soon."). Turning the AI switch on opens three optional fields (AI tool, AI model, the prompt used), left
  empty. Its technology and tag pickers take a typed suggestion where their lists lack a name: type it, wait for
  `Suggest "…"`, press Return once, and check the chip before typing the next. Check `/games` for the listing.
  **Listed 2026-11-16**, three days later, with a mail saying so: on `/games` and at `/showcase/thingspool`. Four
  tagged arrivals by the next morning, one of whom finished the tutorial and entered a room: the best start of any
  listing so far. Its mail offers a "featured badge" for the maker's site; not used.
  On 2026-11-20: 13 arrivals in five days, all from current browsers, 4 of whom finished the tutorial and entered a
  room: still the only listing that sends people who play. **Changing a listing:** there is no edit link. Its
  editorial policy asks to be told of "outdated syntax, broken links, or factually incorrect information on any of
  our pages", and its legal notice (`/impressum`) gives `hello@threejsresources.com`, so a correction is an email
  from his Gmail. Its contact form ends in a sum to solve ("Human Verification: What is 0 + 0 ?"), a bot check, so
  the form is his alone. The listing still read ThingsPool that day, and a request to rename it went to that address
  (see the ledger).
  **Its Games section was rebuilt by 2026-11-30.** `/games` and `/games/all` now hold seven games, each with a page
  of its own at `/games/<slug>` (the newest added 11-29). Games listed before, this one among them, stay in the
  showcase under Showcase › Games, where the game still reads ThingsPool: the rename email got no reply. The
  showcase page went on sending visitors all the same (28 tagged arrivals by 11-30, 5 through the tutorial). The
  Game form (`/submit?tab=games`; no account, no CAPTCHA on the form) now takes a Game name and a Play URL
  (required), Platform (Web, VR, AR), Genre, Description, a screenshot ("Max 2MB. JPG, PNG or WebP", "Shown on the
  game card. A wide screenshot works best."), Engine and tech, Source code, Created by, Creator website, an email
  for its notice, "Leave a message for us (optional, not shown on the website)" and "Built with AI assistance?"
  (Prefer not to say, No, Partly, Mostly / vibe-coded). "It appears on the Games page once approved." **Sent
  through it on 2026-11-30**, at his yes, as Robot Rooms, with a note asking that it replace the showcase entry
  (see the ledger; kit at `temp/distribution/sync-2026-11-30/`): "Your game is in the queue", checked by hand
  "usually within 7 days". "Engine and tech" is a picker like the old form's (type, wait for `Suggest "…"`, pick it):
  its list has React.js but no plain Three.js or TypeScript, and Return takes the first option shown, which for
  "Three.js" is "Three.js Developer", so click the suggestion instead. The text fields take values set by script;
  the send is a POST to `/api/submit-game`, and the page then reads `/submission-success`.
  **Listed on the Games page that day**, three hours later (`/games/robot-rooms`, second of nine on `/games/all`,
  under "Sandbox, multiplayer", link tagged), with a mail saying so. The showcase entry stayed as it was, so the
  game is on the site twice, once under each name. A new form is the way to change a listing there; email is not.
  The Games page sends players: in the three days after it listed the game, 27 tagged arrivals, 8 through the
  tutorial, 3 who built (2026-12-03). By 2026-12-08, 53 since it listed the game, 15 through the tutorial and 6 who
  built: still the one listing that sends players week after week.
- **voxel.wiki — Projects** (voxel.wiki/wiki/projects; `voxel-wiki/voxel-wiki.github.io`, 62 stars; the Voxel Game
  Dev community's wiki): "On this page anybody can add projects involving voxels (even their own!), just edit the
  `projects.toml` file and create a pull-request/issue!" One `[[projects]]` block: `name`, `url`, and optionally
  `state`, `engine`, `language[]`, `source`, `license`, under the heading for its state. PRs to that file were merged
  the day they were opened (09-28, 10-01, and a developer's own entry before them); no rule on AI-written PRs. 120
  projects, one in JavaScript. **Fit: medium** (voxel engine developers), close to certain. Kit at
  `temp/distribution/voxel-wiki/`. **Verified:** 2026-11-13. **Submitted 2026-11-13** (PR #34, in the Beta section).
  **Rejected 2026-11-13:** its maintainer closed the pull request the same day with the one word "No." and no
  reason. Not for this game; never ask again.
- **Ryan Schultz's list of virtual worlds** (ryanschultz.com/list-of-social-vr-virtual-worlds; "Last Update: Oct.
  11th, 2026"): about 150 platforms, with a "Flatscreen (Non-VR/AR) Virtual Worlds" section, on a blog about social
  VR, virtual worlds and AI. "if you have heard of one that I haven't covered yet, please let me know via the Contact
  page of my blog". It leaves out products for teens, adult worlds and anything on a blockchain. The contact form asks
  a name, an email and a comment; no account, and whether a CAPTCHA shows on sending is unverified. **Fit: medium**:
  small reach, the exact audience, and a blogger who writes up what he finds. **Verified:** 2026-11-13. The form has
  no CAPTCHA and answers "Thank you for your response." **Sent 2026-11-13** (see the ledger; kit at
  `temp/distribution/ryanschultz/`). By 2026-11-17 he had updated the list (Nov. 15th) without ThingsPool, and sent
  no mail. The website that message gave became ThingsPool's own home page with the rename, so a correction went
  through the same form on 2026-11-20, naming Robot Rooms and its page: the second and last message. Not on the
  list by 2026-11-30 (its last update still Nov. 15th).
- **michelpereira/awesome-open-source-games** (3.4k stars): Browser-Based › Sandbox, `[Name](link) - Description.`
  Its rule asks for 40 stars and 30 days; the repo has 1 star, and the rule is applied loosely (Parlour merged at
  6), but some PRs have sat since July. A gamble on 2026-11-08. Re-read 2026-11-17: the rule is no longer applied
  (XPilot TNG and Trick or Take went in with 0 stars, on 11-16 and 11-11), merges come within two days, no pull
  request waits, and the list is kept with an AI coding agent (`dwight-coder`). Entries link the repository even
  where a playable site exists, additions go at the bottom of their category, and a description never starts with
  `A` or `An`. Kit at `temp/distribution/awesome-open-source-games/`. **Submitted 2026-11-17** (PR #95), which says
  itself that the repository is under 40 stars. Still open on 2026-11-30: the list has merged nothing since 11-16,
  and six pull requests wait, this one the oldest. Still open on 2026-12-13, marked as waiting for a review, among
  12. A tagged link in a pull request's own text draws crawlers, not readers: 38 `awesome-osg` arrivals in three days,
  none past arriving, all with the user agents of fetchers. Leave the tag off a pull request's body next time.
  **Merged 2026-12-27**, forty days after it was opened and nine after it was given up here ("LGTM"). A list that has
  gone quiet can still answer: an expired pull request is left open, never closed.
- **HelloGitHub** (521xueweihan/HelloGitHub, 199,691 stars, and hellogithub.com; Chinese and English): a monthly issue
  on the 28th of some 40 open-source projects, a few of them their makers' own, things to open in a browser among them.
  A suggestion is a GitHub issue by its form (`submit-en.yaml`, title "[Open Source] …": the repository's address, a
  category (`JS` holds TypeScript), a title of 50 characters, a description of 32 to 256, highlights; code and
  screenshots optional). "You're welcome to recommend your own projects"; "Do not use copied content". Its guidelines
  (issue #271) call four things a must in a project's documents: an introduction, its features, **a quick start** and a
  license; stars are optional for a maker's own project. One suggestion is all it takes. An entry links the repository
  by its own name, so the game would stand there as `youngjin`, with a headline and a few sentences in the editors'
  words. **Its odds, counted on 2026-12-31:** of the 123 projects in Nos. 127 to 129, ten had been suggested, eight of
  them by their makers, out of about 1,570 suggestions sent in those three months: one in 160, and December brought
  twice as many as November. The ten had waited 4 to 120 days, half of them more than 30. All ten had a picture (three
  in four of the others do), six showed commands or code, and all were in Chinese (13 in 14 suggestions are). None got
  a comment or a label, though the form promises word to whoever is taken: look for the repository in the new issue,
  `content/en/HelloGitHub<N>.md`. The largest reach among developers found so far. Its site has no entry for the game,
  and GitHub shows the game's quick start since the push of 2026-12-31. Kit at `temp/distribution/hellogithub/`; the
  ledger has where it stands. **Verified:** 2026-12-31.
- **OpenSourceVideoGames/list** (68 stars, 27 forks; the fork of leereilly/games that kept going after that one was
  archived): Browser-Based › Sandbox holds 3d.city, Blk Game, Cube Engine and Project Cube. "please create an Issue,
  or even better fork this repository and submit a pull request". Its `AGENTS.md`: the source must be public, the
  bullet is `* [Name](url) - Description.`, alphabetical in its section, with `[Play it now!](url)` "only when
  there is a real public playable page", and a recognizable engine is named instead of the language. No rule on a
  developer's own game or on AI-made pull requests (the file is written for coding agents). Outside pull requests
  are merged the day they are opened or the next (11-09, 11-05, 10-07, 10-05). Small reach, close to certain. Kit at
  `temp/distribution/osvg-list/`. **Verified:** 2026-11-20 (its README, `AGENTS.md` and pull requests).
  **Submitted 2026-11-20** (PR #78, from the fork `architsch/osvg-list`; see the ledger). Merged that day. Seven
  tagged arrivals by 2026-11-30 (the first on 11-24), one of whom got through the tutorial: a small list that does
  send people.
- **3D Web Games Directory** (3dwebgames.com, kept from `greenrobotllc/3d-web-games-directory`; MIT, 2 stars, 66
  games on 2026-11-30; no visitor figure): 3D browser games shown as a video store, with list pages by category.
  Its Sandbox list held two games (Minecraft Classic, Townscaper). A game is one file in a pull request,
  `games/<folder>/game.json` (folder: lowercase letters, numbers, dots, dashes): `title` 2-80 characters, `url`
  (https; a query string is allowed, credentials are not), `description` 20-600 and `how_to_play` 10-600 in plain
  text (no `<` or `>`), `category` from its list (`Sandbox`, `MMO`…). "Don't add `screenshot` or `thumbnail`": the
  cover comes from the page's `og:image` if it is 600 px wide or more, "up to 1200px wide", and the card is cut to
  800x420. Requirements: 3D, in a modern browser, "no download required", "appropriate for a general audience",
  "The URL goes straight to the game (or its landing page)", no misleading ads; its own search also wants a game
  free and playable "without creating an account". Makers add their own ("Adding Your Game"); no rule on stars, age
  or AI-made pull requests (its maintainer's monthly search is a Claude task). A first pull request's "Validate
  games" check waits for the maintainer to let it run. An outsider's pull request was merged in two days (11-24 to
  11-26). Its browser opens every listed link for a screenshot at the merge and in a monthly audit. **Fit: medium**
  (players of 3D browser games), close to certain, small. Kit at `temp/distribution/3dwebgames/`. **Verified:**
  2026-11-30. **Submitted 2026-11-30** (PR #41, from the fork `architsch/3d-web-games-directory`; see the ledger).
  **Merged the same day**, six hours on, and live at `3dwebgames.com/game/robot-rooms` (seen 2026-12-01), its cover
  the page's own share image; the fork was deleted on 2026-12-01 at his word. A tagged link in a pull request there is loaded by a dozen or more fetchers posing as
  browsers before any person sees it, so the tag's arrivals overstate its visitors: read it by who gets through the
  tutorial. **For search (read 2026-12-19):** a page a game, indexable, titled "<title> – Free 3D Browser Game | 3D
  Web Games"; its description for search engines is the first 300 characters or so of `description`, and its link to
  the game is an ordinary followed one (sent with `noreferrer`, so only the tag shows where a visitor came from). A
  listed game's text is changed as it was added, by a pull request on its `game.json`, whose `thumbnail` and
  `screenshot` lines (added by the site's workflow) stay; a second pull request from the same account had its check
  run without waiting. PR #56 (the description, 2026-12-19; see the ledger) was merged on 2026-12-29, and the page
  changed at once.
- **Bored.com** (hand-kept since 1997, now by Flora ICT B.V. in the Netherlands; about 90 categories of sites "to
  open when you have time to kill", each link with a line of its own writing; "Last updated November 28, 2026"; no
  visitor figure, no ads, nothing but its own scripts and Google's tag manager when opened in his Chrome): "Can I
  suggest a website? Yes, please. Mail the address to contact+bored.com@floraict.com and tell us in a line or two
  why you liked it. We read every suggestion, but we cannot add them all." "Plenty of links come from readers." "We
  only add sites that are safe for work." Nothing on makers' own sites or on who writes the mail; the FAQ's words
  are a visitor's, so a maker says so. Categories that fit: "Crowd experiments" (it holds Brickbrag, a town built
  of bricks by whoever is online, with chat), "Tiny towns", "Sims & sandboxes". **Fit: medium-high for reach, long
  odds.** Kit at `temp/distribution/bored-com/`. **Verified:** 2026-11-30. **Suggested 2026-11-30** by email (see
  the ledger); one suggestion, a second only with real news. A person at its help desk answered within a day, after
  opening the link: "We will review it and may publish it on the site." Not on the site by 2026-12-03 (its sitemap
  of 12-02 has no page for it).
  **Listed 2026-12-07** in its own words under Sims & sandboxes (`/link/app-thingspool-net/`), and shown in the home
  page's "Recently added" (eight entries). Its links carry no tag and send only the origin as referrer, so its
  visitors count as `direct`, and nginx tells them apart by the referer. **The most any venue has sent:** some 870
  addresses opened the game in two and a half days, against 7 to 16 a day before, and the `direct` cohort of 12-07
  had 289 through the tutorial and 79 who built. **It did not stop there** (read 2026-12-13; the note of 12-09 that the
  home page's slot alone brought the people was wrong): once the game left "Recently added", it settled at about 80
  people a day (78 and 79 loads on 12-11 and 12-12). The listing itself brings them. The home page carries the whole
  directory, some 2,000 sites, and a shuffle button at the left end of its search bar and a "slot machine" each open
  one of them at random ("The bored button and other buttons that pick a site for you", `/blog/bored-button/`, October
  8, 2026). So what a button of this kind is worth is its presses divided by the length of its list: read both before
  asking one (see the sites read on 2026-12-13, below).
- **Found 2026-11-30, by research.** That afternoon he approved the lot ("as long as they do not require too much
  work from my side"), and these were read on their own pages and worked the same day:
  - **Metaverse Platform Database** (David Burden's public Airtable of "metaversal worlds", beside The Metaverse
    Series books; tabs for live platforms, defunct ones and "Fringe Interest"; fields for the format, in-world
    building and text chat; academic readers): "Any suggestions for amendments or inclusions welcome to
    mvdatabase@daden.co.uk or in the comments below." Platforms "aimed at developing bespoke experience for
    corporate clients" are left out. **Verified:** 2026-11-30. **Suggested 2026-11-30** by email (see the ledger;
    kit at `temp/distribution/mvdatabase/`); one suggestion, a second only with real news. Not included by
    2026-12-03, nor by 2026-12-13 (its "Live XR Platforms" view, 37 records, searched in his Chrome, and its fringe
    one, 9 records, read), nor by 2026-12-31: expired.
  - **201flaviosilva-labs/Open-Source-Games** (59 stars, a descendant of leereilly/games; Browser-Based › Sandbox
    holds 3d.city, Blk Game, Cube Engine, Project Cube and Voxel Metaverse): "Any game is accepted as long as it is
    open source", one row `| Name | Description | Source | Play |` in alphabetical place, by pull request or issue;
    makers' own games are merged; no rule on stars or on AI-made pull requests. It merges in rare batches (03-11,
    10-08), four waiting. **Verified:** 2026-11-30. **Submitted 2026-11-30** (PR #29, from the fork
    `architsch/flaviosilva-open-source-games`; see the ledger; kit at `temp/distribution/osg-flaviosilva/`).
    **Merged 2026-12-02**, with three other pull requests the same minute. Its maintainer asked for links "consistent
    and neutral across the project" and took the `?ref=` tag off the Play link himself, so its visitors count as
    `direct`. A list whose rows carry bare links gets a bare link from the start.
  - **Massively Overpowered** (massivelyop.com/tips; its column "MMOs You've Never Heard Of" covers small browser
    MMOs): "We welcome tips and feedback from readers as well as contacts and press releases from studios", "we are
    not hiring or accepting guest post pitches or sponsored articles". The form: name, email, a category (News Tip,
    Dev Contact…), subject, message, then a code to copy from a picture, so **the send is his**: the assistant
    fills the rest in a tab and leaves it. The site refuses plain fetches; his Chrome reads it. **Verified:**
    2026-11-30. **Prepared 2026-11-30** (see the ledger; kit at `temp/distribution/massivelyop/`), and **sent
    that day** by him from the tab ("Your message was sent successfully. Thanks!"). A filled form left in a tab,
    with only the code and the button his, was little enough work for him to do the same day. One tip; a second
    only with real news. No post by 2026-12-03, nor by 2026-12-31: expired.
  - **Needs him, and not worked:** Cloudhiker (the largest audience found, "34.4 Million" site views, "Exceptional
    browser games" allowed and "Cloudhiker encourages self-promotion!", but "you need to have an account", and its
    page has instructions for AI agents, which the research read as refusing submissions made by them: his own
    hands only, account and all); Virtual Pet List's directory (193 virtual pet games; a forum account); IGDB (a
    Twitch sign-in).
  - **Not for it, or dead:** Metaversed's directory (a static list, "© 2022", no way to add); the Community Virtual
    Library's database (educational communities inside worlds); osgameclones (clones of a listed original only);
    mustbeperfect/definitive-opensource ("over 1k stars", no vibe-coded projects); lists of AI-made games that want
    the maker's public statement that AI wrote it (fengyiqicoder/awesome-fable-5.2, aviaryan/awesome-ai-games,
    levz0r/awesome-vibecoded-apps); alt.games (it also lists gambling, NSFW and NFT sites, and sells advertorials);
    Just For Fun (nothing newer than about 2020); a Tally form for a list called "Playground" whose own site was
    not found; Tiny Awards (closed until 2027).
- **Read 2026-12-03, by research** (the leads of 11-30, and more):
  - **MMORPG.com's games list** (MOBA Network AB; browser and social worlds beside the big MMOs: 8BitMMO, Habbo,
    Second Life, Aberoth): the list's "Click Here to submit a game" opens a Google Form ("MMORPG.com Game List Form":
    email, name, website, developer, publisher, a 1-2 paragraph overview, 3-5 features, release window, platforms;
    country, business model, engine, PVP and cost optional) with no CAPTCHA. The FAQ's other route, Contact Us under
    "Games List Inquiries", ends in a reCAPTCHA. Plain fetches meet Cloudflare's 403, so it was read in his Chrome.
    **Fit: high.** Kit at `temp/distribution/mmorpg-com/`. **Verified:** 2026-12-03. **Sent 2026-12-03** at his yes,
    by that Google Form ("Your response has been recorded"); see the ledger.
  - **FreeToGame** (Digiwalls Media; 72 browser games, mostly publishers' MMORPGs, with Habbo, 8BitMMO and Mirage
    Online Classic; the newest from 2026-05): no submission policy, a contact form (name, email, message; a hidden
    field to leave empty; no CAPTCHA), "we can't promise to reply". Its sister MMOBomb sends developers to a form
    for business deals. **Fit: medium, long odds.** Kit at `temp/distribution/freetogame/`. **Verified:** 2026-12-03.
    **Sent 2026-12-03** at his yes ("Well done! Email sent successfully!"); see the ledger.
  - **Low odds:** Buried Treasure (John Walker's; "only finished/early access games", "PC, Switch and Android", by an
    email the site masks); we-list/awesome-threejs (64 stars, "PRs welcome", an outsider's three.js site merged on
    11-25; developers, small; two merges in all by 2026-12-09); Set Side B (a daily indie blog taking game pitches by a form that ends in hCaptcha, and
    asking AI-using commenters not to).
  - **Needs him:** AI Game Atlas (65 AI games; a 16:9 cover of 1,280 px and a gameplay video required), AiGamesHub
    (a sign-in), vibcod.dev (his own tip, the AI assistant named), Vibe Arcade (his post on X), Appside's
    awesome-web-games (a token on his site), Gossip's Web ($3, and no sites "built on a JavaScript framework"), RAWG
    and MobyGames (accounts), PC Gamer's Indie GIF Showcase (GIFs; unverified).
  - **Not for it, or dead:** FastPlayGames (its roundups are gone, and it embeds games in its ad pages); Indie Games
    Developer (a press kit and a store link, no web platform); GamHub (a login and two articles; slots and poker);
    VibeStar (not answering); 3D Web Fest (now a home-goods blog); Pixelog (closed); flat.social's list of metaverses
    (a rival's, no way in); DrSensor/awesome-opensource-voxel (last commit 2022); Martin-Pitt/awesome-frontend-games
    (collaborators only); Jay Is Games (casino spam in its pages; unverified).
- **Read 2026-12-09, by research** (sites that open a random fun site at the press of a button, and lists of such
  sites, after Bored.com's listing):
  - **Bored Button** (boredbutton.com, Bored Button LLC, since 2006; a red button that opens one of "exactly 150"
    sites; no visitor figure): `/add` shows three fields, "All fields required": the site's URL, a "Short Description"
    (one line, no stated limit) and an email. A fourth, "User Name", sits in a block hidden from people
    (`display: none`), a trap for bots: it stays empty. No CAPTCHA, no account. "What type of sites
    get added? Fun, original, interactive time-wasters. Minimal ads. All-ages friendly. Mobile-ready. HTTPS only."
    "If accepted, it can take awhile." Paid clicks are offered: not used. "All-ages friendly" meets the game's open
    chat between strangers, unfiltered and unmoderated, so the description says so, for its curator to judge. A tag
    measures it only if the site keeps the address as sent. **Fit: medium-high for reach, long odds.**
    **Verified:** 2026-12-09. **Suggested 2026-12-09** at his yes ("Thank you! We'll review your suggestion right
    away."; kit at `temp/distribution/boredbutton/`); see the ledger. One suggestion.
  - **The Useless Web** (theuselessweb.com, Tim Holman's; a button that opens a random "useless" site, which
    Indielisted's own advice names): its Submit link is a Google Form, "Submit a Useless Website Plz", of two required
    fields (Website Name, Website Url), with no sign-in and no CAPTCHA; no stated rules, and no reply. Its sites are
    mostly one-joke toys, so a game is a long shot. **Fit: low-medium, long odds.** **Verified:** 2026-12-09.
    **Suggested 2026-12-09** at his yes ("Your response has been recorded."; kit at `temp/distribution/useless-web/`);
    see the ledger. One suggestion.
  - **Internet Is Beautiful** (internetisbeautiful.com, one person's weekly pick of sites, "21,400+" readers, whom it
    describes as entrepreneurs and early adopters): a Tally form (name, link, description, email, an optional
    1200×750 banner) that ends in a CAPTCHA, with a free queue of "174 days" and a $199.99 skip. Not worked: half a
    year's wait, for readers who look for products. **Verified:** 2026-12-09.
  - **Small or closed:** whimsical.club ("complete for now"); Quarter Mile (a one-off list); Website Hunt (a
    sign-in); Recomendo (no way in). **Unverified:** Dense Discovery (403 to automated reads).
- **Read 2026-12-13, by research** (games directories with a free form, and more buttons that open a random site):
  - **OttersPlay** (ottersplay.com; domain registered 2026-10-31; about 130 browser games, each tried by hand; a page
    of "Voxel & sandbox games" with seven, and a "With friends" one; no visitor figure): `/submit/` takes a game by a
    form with no account; it has a Cloudflare Turnstile box, which passed by itself in his Chrome (one that asks for a
    click would be his). "Free review", with "no promised review date"; $9.90 buys an earlier look, not used. It
    publishes its fields and limits for assistants (`/submit/ai.txt`, `/submit/schema.json`): "Never invent
    gameplay, controls, AI credits, permissions, or a contact email", and send "After the submitter has reviewed and
    authorized sending". A game type of "AI-made original" is for one "made with AI coding tools", "Indie original" for
    any other; whether a site may embed the game is asked, and the answer is no (the cookies). A field labeled "Leave
    this field empty" is a trap for bots. Terms (`/submission-terms/`, revised November 1, 2026): they may edit the
    text, promise no listing and no traffic, and the private status link is never to be posted. Its tab's title turned
    to "(1) New Message!" in the background. **Fit: high, reach unknown, surely small.** Kit at
    `temp/distribution/ottersplay/`. **Verified:** 2026-12-13. **Sent that day** at his yes, "Waiting for review"; its
    mails were not working yet, so its answer is read at the private link in the kit's folder. On 2026-12-28 one
    account suggested its MCP server and Zadely's (Lane 3) to mcpHQ's list, each as the vendor: the two sites seem to
    share an operator.
  - **The Random Web** (therandomweb.com; domain 2025-03, launched November 2025; a button over 150 and more
    hand-picked sites, among them scribble.rs, GeoGuessr and Neal.fun; no visitor figure): its contact form has a
    subject "Submit a Website": name, email, subject, address, message; no account and no CAPTCHA, before or after
    sending (it goes through Formspree). "Must be entertaining or interesting", safe, working, preferably free; "We
    typically respond within 24-48 hours". It opens a site in a tab of its own, over https. **Fit: medium-high, reach
    unknown.** Kit at `temp/distribution/therandomweb/`. **Verified:** 2026-12-13. **Sent that day** at his yes.
  - **Foundplay** (foundplay.io): **the strongest find, and it needs an account of his** (Google, or a code by email).
    5,025 free games and 11,481 players that week by its own count; links out only, no SDK; new games are shown in a
    daily drop at 6 AM Pacific. `https://foundplay.io/submit?url=<address>` opens the form filled from the page. **An
    agent may read and prepare; "Only the person signs in …, publishes the listing and pays for a Boost"**
    (`/agents.md`), so the last press is always his. Title 60 characters, description 120, up to three genres (it has no
    Sandbox: block-building games sit under Simulation, Adventure or Cozy), one picture or clip ("A 16:9 image with only
    your game's title on it shows best"; image 5 MB, video 20 MB), a source link; Instant Play is its own iframe, not
    used. Boosts are sold, and free ones were paused that day. `https://foundplay.io/api/games/lookup?url=<address>`
    says, with no key, whether a game is listed, in review or waiting for its drop, and its plays. Kit at
    `temp/distribution/foundplay/`. **Verified:** 2026-12-13 (terms, privacy page, `/agents.md`). He signed in that day,
    and the listing was filled in and left for him to publish: he did, and it was **live at once**, at
    `https://foundplay.io/games/robot-rooms` (see the ledger). Its mail of 2026-12-16 offers a free 10-play Boost to
    a game whose site or README shows its "Play on Foundplay" badge, and votes in its December awards (a spotlight
    and up to 100 plays): both his to take or leave. **For search (read 2026-12-19):** a page a game, marked
    `index, follow`, titled "<name>: play free in your browser · Foundplay"; its description for search engines is the
    short description, whole, and "About the game" (1,500 characters, on the listing's edit page, empty unless filled)
    is the page's own text. Play goes through its counter, `nofollow`. A listed game is edited at
    `/games/<slug>/edit`, and saving is the person's, like publishing. **2026-12-26:** Instant Play was on there, though
    left off on 12-13: its big button then promises play "inside this tab" and shows the game's cover. Look at that box
    on every visit ("Uncheck anytime to link out only").
  - **GameHub** (gamehub.ignlab.net; 1,651 games, 31 under Sandbox & creative, 324 new that week, 108 upvotes in all):
    links out, no account, a person reviews within a day. The form ends in "Quick check: 2 + 6 =", a bot check, so his
    to answer, and has a "Leave empty" trap. Kept for a later run, filled and left for him. **Verified:** 2026-12-16
    (1,895 games, 39 under Sandbox & creative, 406 new that week): the same form (genre, devices, controls, players,
    price, status, engine; up to six screenshots of 3 MB at most, or their addresses, and a cover address, "16:9 works
    best"). AI-made games are welcome, with an optional "made with ai" tag. Sending it says you made the game or
    represent its developer. Its daily link check may count as arrivals. Kit at `temp/distribution/gamehub/`. **Filled
    2026-12-16** at his yes, in his Chrome, and left for him (the sum and Submit). He sent it that day: "Thanks! Your game is in
    the queue." **Live 2026-12-17**, by its mail, at `gamehub.ignlab.net/g/robot-rooms`, its Play link tagged.
    **For search (read 2026-12-19):** a page a game, indexable, titled "<name> — Free <genre> Browser Game by
    <developer> | GameHub"; its description for search engines is the one-line pitch. Every tag has a page, "Free
    <Tag> Browser Games" (`virtual pet` six games, `virtual pets` one; `free`, `no download`, `simulation`,
    `multiplayer`, `3d` among the fullest). Play goes through its counter, `nofollow`; the developer website's is the
    one followed link. A listed game is changed by "Report it" on its page ("say you are the developer"), a browser
    prompt of one line, or by IgnLab on X; one such message went on 2026-12-19 (see the ledger).
  - **Click the Red Button** (clicktheredbutton.com; domain 2021-06; a button over 470 and more hand-picked sites in
    Games, Art and Fun): the right kind, but "We would love to hear about it" comes with no address or form on any of its
    pages, and "Sites open in place": it loads a site in a frame of its own, where the game shows its cover (see Lane
    2). So the missing address is all that is in the way. **Not worked.**
  - **Vijay's Virtual Vibes** (vijaysvibes.uk, one fan's, since 2021): takes sites by a form with a CAPTCHA or by email,
    but its button picks among **247,187** addresses (the list its page loads), so one entry is seen almost never. It
    also opens every address over `http://`. **Not worth a message.**
  - **Webernaut** (webernaut.com; domain 2026-05): a new StumbleUpon of picks and "Finds"; submitting one takes an
    account. **RandoPlay** (randoplay.com; domain 2026-06): some 20 games of portals, played on its own pages. Low.
  - **Needs him:** **Handpicked** (646 sites, five new a week; a plain form, but his Chrome extension refuses the
    domain); **Make Browser Games Great Now** (mbggn.com, 172 games: a gameplay video is required, and a listing showed
    0 views); **Jumpstick** (an email; it shows pages in a frame of its own, which the cover now suits, see Lane 2, so a
    candidate for a later run, though the extension refuses the domain; read again 2026-12-16 and kitted, see below);
    **HN Arcade** (takes a game from its Show HN thread, which it finds by itself every 12 hours); **BrowserMMORPG.com**
    (472 games, since 2008), **TopLinks.rocks** (54 games) and **Virtual Pet List** (196 pet games): accounts.
  - **Not for it:** **ShouldSeeThis** bars games, and "No AI agents or assistants filling this in for you"; Vibe1Up,
    AIGameShare, VibeTopList and AI Built Games are for games written by AI; bestmcp.it's games page lists tools for
    game engines. **Low:** DebutPlay (an 18-day queue, a 900-character text), Supagames, Oddweb (62 sites, the top one
    424 views), igloomatics/Awesome-AI-native-games-collection (98 games of a paper, arXiv 2607.00527, with an "AI
    Augmented" tier that would fit; nothing handled since September). **Unread:** theworldofai.org/mcp (403);
    saascity.io/best-game-directories, a list of such directories.
- **Read 2026-12-16, by research** (games directories again, after the 12-13 survey's leads):
  - **Jumpstick** (jumpstick.app and jumpstick.com; "for anyone who misses StumbleUpon"; 179 topics, **Online Games**
    holding 57 sites, Colonist, skribbl.io and Candle Dungeon among them; no visitor figure): "Email the link, and the
    topic you think it fits, to aaron@jumpstick.com." Every page is screened by an AI model "for quality and for
    whether it really fits the topic", loaded live, and must "display inside Jumpstick"; links are checked again
    weekly. Its frame lets pop-ups leave it (`allow-popups allow-popups-to-escape-sandbox`, in its jump page's
    script), so the game's cover shows there and its Play opens the game in a new tab. The extension refuses the
    domain, which only the reading needed (a plain fetch reads it); the email goes from his Gmail. **Fit:
    medium-high, reach unknown.** Kit at `temp/distribution/jumpstick/`. **Verified:** 2026-12-16. **Sent that day** at
    his yes, from his Gmail. **Listed 2026-12-28**, twelve days later, by a mail that says so: a page of its own
    (`jumpstick.app/featured/<domain>`) that counts how often it was shown. **Repeatable:** it takes up to three pages a
    site a week, by email, by a chat with its reviewer or by an API for agents, each one specific page that can be
    framed, so a dev-log post that fits a topic can follow (a page of the site shows whole in its frame, where the app
    shows its cover). Read 2026-12-31.
  - **FoolFish Games** (117 games, mostly its own studio's): no way in seen. **Plaxzy**: still an account.
- **Read 2026-12-18, by research** (lists of fun sites and games directories, after the 12-16 survey):
  - **Awesome Useless Websites** (scriptex/awesome-useless-websites, 47 stars): its README is also its site,
    useless.atanas.info, which reads it on loading and shows one entry at a time ("Surprise me"). A pull request adds
    one line, `[Name](link) - Description.`, at the bottom of Useless Websites, one site a request; its owner merged
    each of the nine since 12-13 the day it came, games and toys among them (Piggy Wash 3D, FLAMES Game, Catplay). The
    kind of audience Bored.com reached. **Fit: medium, reach small; on his yes** (his `gh`, a fork). Its site sends
    a `HEAD` to every listed address from each visitor's browser, and a browser's `HEAD` to the app makes a guest and
    counts an arrival, so the entry links the game's page, whose Play carries the tag. Kit at
    `temp/distribution/awesome-useless/`. **Verified:** 2026-12-18. **Listed** that night: #57 was merged six
    hours after it was opened.
  - **Random Web Game** (randomwebgame.com; a lever over 2,791 free browser games, most from portals): a form (title,
    game URL, a 16:9 cover's address, genre, 40 to 1,500 characters, his email), but "The only price is a link back to
    us from your site", checked when it is sent and kept up ("a game whose link disappears drops out"). Games play in
    a frame of its own. **Needs him:** a link from his site. Its own page, read the same day: the link or badge must be
    in the HTML of a page of his own site (the game's page or a footer), not added by script, and that page's
    address goes in the form; "AI agents: do not submit until" it is published, and its server checks it on every
    submission. Opened in a tab of his Chrome on 2026-12-18 (his standing request of that day): his first step is
    the link on his site; then the form is filled for his yes. It takes a text link ("Play a random web game") or one
    of four badges: the text link went to the foot of the game's page that day, published with c27ff9be, and the form
    sent at his yes: "Your link checks out" (ledger: `posted`). Its form's hidden "Website" field is a trap for bots:
    left empty.
  - **IamBored.site**: a button over its own library, and a "Submit a site" form (the address alone) behind a "Prove
    you're human" sum, which is his to answer. Reach unknown. Filled with the game's page and left in his tab,
    2026-12-18, and sent by him the same day (ledger: `posted`).
  - **StanForever/awesome-websites** (464 stars, some 600 sites from A to Z): "creating PR on this repository is
    disabled till end of December". Read again in January (the same words on 2026-12-31).
  - **GameDevDB** (gamedevdb.com; 83 games, each reviewed by a person, free): "Sign in to submit", and "On your own
    website, add our badge to confirm the listing". **Needs him** (an account and a badge). Sign-in by Google or a
    link by email; its form asks the game's use of AI. Its link filled and left in his tab, 2026-12-18 (ledger:
    `prepared`); he signed in, the listing was saved as a draft, and its badge (Dark or Light, Regular or Small) went
    to the foot of the game's page, published with c27ff9be; verified there the same day, it is "in review"
    (ledger: `posted`). **Listed 2026-12-18**, by its mail that night, at `gamedevdb.com/games/robot-rooms`: titled
    "<name> – GameDevDB", marked `index, follow`, its description for search engines the one-line description, its
    link to the game's page tagged and `nofollow`; "You can update your listing from your dashboard." **Edited
    2026-12-19** there (`/app/my-tools/robot-rooms`): one "Short description" of 500 characters, a genre, a price,
    platforms and a maker, with no tags; "Save changes" is served at once, with no new review, and the link is
    changed only by writing to the site. **Apex Web Gaming**
    (apexwebgaming.net, games played in pages) and **bbogd.com** (a top list of mafia and RPG games, ranked by votes):
    accounts, and a poor fit.
  - **Not for it:** two small GitHub lists (nonlinearfruit/awesome-games-you-can-play-with, quiet since 2020;
    yjyao/awesome-webgames, one person's); **NexWorld** (nexworld.wiki, another agents' world's blog); **Silicon
    Friendly** (rates sites by how well agents can use them), **AgentReady** (indexes sites' `/ask` endpoints) and
    **Clawcials** (placeholder-looking): none is where people look for a game.
  - **Lists it by itself:** **ai-powered.com** copies the registry every few hours ("A shared 3D block-building
    sandbox where people and AI agents build and chat together", in a stale copy of 35 tools); its form takes tools,
    agents and servers, so nothing to send.
- **Three.js Cases** (threejs.cc, by one person, 逐鹿AI, `@Rockeymen` on X): **the best find of 2026-12-26.** A
  hand-picked catalog of 1,461 things made with Three.js (492 games, 23 new that week), in English, Chinese, Japanese
  and Korean. "Submit your work" says only "Please email your work to rockeymen@gmail.com"; the footer's mail link sets
  the subject "threejs.cc 提交收录". No account, form or fee, and no promise of a reply. Many cases are credited to an
  AI model, not all. **For search:** a page a case in each of the four languages (5,948 addresses in its sitemap),
  indexable, its title the work's name, its description the one-liner; "Try now" is a followed link (`noopener
  noreferrer`), with `utm_` parameters added after the address's own. Fields: author, technology, source repository
  (which puts it in its Open Source collection), device and access, about. **Images:** the curator makes the poster,
  16:9, 900x506 to 1440x810, shown at 320x180 in the grid. **Fit: high**, and a new audience (Chinese, Japanese and
  Korean readers). Kit at `temp/distribution/threejs-cc/`. **Verified:** 2026-12-26.
- **Read 2026-12-26** (found by searching the phrases, and comparable games' names):
  - **Browser Games Directory** (browsergamesdirectory.com; its domain dates from 2026-12-12; 63 games, six under
    "Multiplayer & MMO"): a form with no account and no CAPTCHA at `/submit-a-game` (name, address, genre, access, a
    short description of one or two sentences, a name, an email; the field "URL Email Handle" is a trap for bots, left
    empty). Read after five days, each game played by a person; refuses a game that needs "a login just to play". Its
    $5 premium: skip. **For search:** a page a game, its description the short one; a submitted game's link is
    `nofollow`; the genre's page is titled "Multiplayer & MMO Browser Games | Play With Friends". No sandbox genre.
    **Fit: medium, little reach yet.** Kit at `temp/distribution/browsergamesdirectory/`. **Verified:** 2026-12-26.
    Sent that day; its mail of 12-29 says that free ones wait in a line, about 33 more days.
  - **Games Finder** (gameslikefinder.com; some 370 lists of games like a given one, each "(2026) Ranked" by votes,
    "thousands of visitors every month" by its word): its contact page invites developers ("tell us why your game would
    fit into our game categories (and which one)"), no Early Access title unless in its final stages. Name, email,
    subject (400), message (2,000), a sum and an invisible reCAPTCHA, so sending is his. **For search:** its lists are
    what comes up for "games like Habbo Hotel" and the like; a game gets a review page (`/review/<name>/`) and a place
    in each list it fits, its links `nofollow`. The lists that fit: Habbo Hotel, Second Life, Minecraft. Several others
    are for children, which this game is not. Filled in a tab for him that day, and refused by its form's spam check when
    he pressed Send: a person had better type that form, with fewer links. Emailed to `admin@` at its domain instead, a
    guess from the form's error, which breaks off there. Kit at `temp/distribution/gameslikefinder/`. **Fit: medium-high.** **Verified:** 2026-12-26.
  - **IndieDB and ModDB** (one account for both; "3 million+" viewers a month by its own claim): **the largest reach
    among them; live on both since 2026-12-27 (its record).** Found under the sandbox phrase
    by one voxel game's page, and by searching comparable games (Voxlands, Duskmere). A developer adds the game himself
    (`/games/add`, members only).
    Registering takes an email, a username, a password, a birthday, the terms and a reCAPTCHA, or a sign-in with
    Facebook, X, Google or Steam. **For search:** a page a game, indexable, titled "<name> <platforms> game - IndieDB",
    its description the summary, its homepage link followed; Web is one of its platforms, and news and pictures can be
    added to it later, so it is **repeatable**. A small voxel game's page had 1,358 visits in about two months. A plain
    fetch gets a 403: read it in his Chrome, where he has an account since that day (`legorace`). **The form itself says**
    that it is "extremely selective when it comes to AI generated, web and mobile games, the majority do not get
    approved", yet the game was up the moment "Go Live" was pressed, and its mail that it is authorised came two minutes
    later. It requires an icon (64x64 or larger, 1 MB), a logo (1024x768 or larger, 8 MB), a release date, a genre (no
    Sandbox: Virtual Life is the nearest), a theme, players, an engine, a developer and publisher ("no development group"
    will do), a name (80), a summary (50 to 1,000 characters, no links) and platforms; a header (950x150), a boxshot
    (480x660), a homepage (150), tags and a description are optional. **Tags:** 20 at most, of letters, numbers, spaces
    and dashes (so no `three.js`), which it says only when it refuses them. **Saving the form makes a draft, not a
    listing:** its page then asks for **five images** (JPEG, PNG or GIF, 8 MB each, sent together under one title of 80
    characters) before "Go Live" opens; a video, a demo, an article and an X feed are recommended only. Its terms name no
    rule on AI-written text or automated use, and take a non-exclusive licence to what is posted.
    Kit at `temp/distribution/indiedb/`. **Verified:** 2026-12-27.
  - **Post My Game** (postmygame.com; 56 games; it has a page, an API and an MCP server for agents): his email confirmed
    within 24 hours, and proof that the page is his (a file, a DNS record, a meta tag or a mail from the domain); 47
    waiting, three a day; links `nofollow ugc`; a picture of 600x300 or more. Not worked: much work for little reach.
  - **Not used:** **SlowDen** (slowden.com/submit: an address alone, live at once, but its pages are for "unblocked"
    games in classrooms and for kids, and this game's chat is open); **BrowserGamesTop** (an account, votes, a traffic
    exchange); **nikeee/awesome-web-games** (24 stars, merged within a day, but a pull request made by an AI must star
    it and go under "Games Built By AI": his decision); **awesome-online-games/awesome-browser-games** (wants a post
    that links back, a trade); **cid-ku**'s list (sites, not games); **VibeGamer** (games made by AI alone);
    **strafe.com** and **Gamepressure** (no way in found). igloomatics' list of AI-native games has handled nothing
    since 2026-07-02. **HN Arcade**'s newsletter is monthly since 12-01.
  - **Unread leads:** mmohuts.com and progameguides.com (403), jamesward's list of remote MCP servers (no games
    category). StanForever/awesome-websites (above) takes pull requests again in January.
- **Read 2026-12-31** (by the phrases again, by one more, "games like Habbo Hotel", and by comparable games' names):
  - **OnlineGaming.Directory** (onlinegaming.directory; Andrew Judd, since 2014; once Virtual Pet Directory): online
    games and virtual pet sites, ranked by players' votes (the first has 218 in the month, most have none). "Add your
    site" (`/site/create`, with an account) requires a name, an address, **a logo file** (no size stated) and a blurb of
    255. It also takes an opening date, ten tags of its own list (`pets`, `virtual-pets`, `sandbox`, `free`,
    `browser-based-game`, `virtual-world` and more; none for multiplayer, 3D, building, chat or robots), a description,
    an RSS feed of news, and the address of a JSON file on the site that names its owners' accounts there: without that,
    a maker can't edit the listing or add screenshots once it is made. A reCAPTCHA stands before sending. **For search:**
    an indexable page a site, titled "<name> – Reviews, Votes & Info", its description the blurb's first 160
    characters and its share picture the logo, and an indexable page a tag; its link goes through a counter, `nofollow`. Its rules name decency alone,
    nothing on AI. No vote is ever asked for or arranged. **Fit: high** for a game with robot pets, **reach small.** Kit
    at `temp/distribution/onlinegaming-directory/`. **Submitted 2026-12-31** by him, its form filled for him, and live at
    once (see the ledger). A lead for the next run: Nabbo, a pixel-art hotel in a browser, stands beside the game there;
    see where else it is listed. **Verified:** 2026-12-31.
  - **WebCatalog** (webcatalog.io; 65,000 and more web apps made into desktop ones, with a Games shelf): "Suggest an
    app" (`/en/apps/submit`, after a sign-in by Google, Apple, Microsoft or email) asks for a name and an address, with a
    security check on sending, and promises no app a place. Its guidelines welcome games, from anyone, and a refused one
    may be sent again once put right. Where people interact they ask for clear standards, removal of content, **a way to
    report abuse** (the game has none), blocking, and contact information. **For search:** an indexable page a game,
    titled "<name> - Play on Mac, Windows, Linux - WebCatalog", with "Games like <name>" under it; its link is
    `nofollow`. **Fit: medium.** Kit at `temp/distribution/webcatalog/`. **Submitted 2026-12-31** by him, its form filled
    for him; it mails only if the app is added (see the ledger). **Verified:** 2026-12-31.
  - **Playpile** (playpile.io): a sign-in, a square thumbnail, pictures and a video, then a board of daily votes whose
    leaders have about 24. **gamedev.net/projects**: an account and pictures; pages of comparable games there do come
    up in a search. Both need new work of his, for little. Not worked.
  - **His decision:** **ToolScout**'s games page (toolscout.ai/game, by email to contact@toolscout.ai) is titled "Free
    Browser Games Made with AI" and holds mostly unofficial ports of commercial games.
  - **Not used:** **DebutPlay** (free submissions paused until 2027-12-27; $29); **FreeGameDirectory** and **Gamemoor**
    (games they host themselves); **MMOBomb** (of FreeToGame's owner, where the game already waits; commercial games, by
    a form for partners) and **mmogames.com** (paid places); **remoteopenclaw.com** (now Claude Market, $29 a listing);
    **rokaplay** (its own games); **WebGL 総本山** (a Japanese blog that invites no suggestions); **Strafe** and
    **fone.tips** (editors' lists with no way in).
- **Forms with no account** (the assistant fills, he says yes): **Indielisted** (indielisted.com/submit: URL, up
  to three categories such as Multiplayer and Creative, optional text of **200 characters at most**, which the
  field cuts silently, "It's my project"; free review "can take up to 28 days"; free, independent, no adult
  content; 57+ listings, reach unknown; **submitted 2026-11-08**); **Neon Gamewall** (neongamewall.com/submit: name, creator, URL,
  optional pitch; "We never host or embed your game"; centered on AI-made games but "unusual indie games are
  welcome too"; 6 of 78 suggestions posted, its top game about 1,950 clicks a week; an unlabeled "Website" field
  is a trap for bots, left empty; **submitted 2026-11-08**); **Zadely** (zadely.com): dead since 2026-11-11, see
  Lane 3. Neither Indielisted nor Neon Gamewall had listed the game by 2026-11-17. **Indielisted listed it on
  2026-11-17**, nine days after the submission (`indielisted.com/games/<slug>/`, with a description and a screenshot
  of the site's own making, and a click counter that read 0 on 2026-11-20). To change a listing: "If a site is
  yours and you want us to remove it or change something, write to" `info@indielisted.com` "and we will" (its
  terms). A request to rename the listing went there on 2026-11-20, and had changed nothing by 2026-11-30, nor by
  2026-12-09. A second, of 2026-12-19, which also offered a new description, was acted on by 2026-12-31: the page is
  titled "Robot Rooms", and its text is close to the one offered. Its
  `/promote/` page is its own advice on where
  a web game finds players, which names nothing this file lacks but the daily-puzzle lists and Useless Web. Neon
  Gamewall had not listed the game by 2026-11-30, three weeks after the suggestion, nor by 2026-12-09.
- **browse.games** (re-read 2026-11-11): not tiny, with categories of hundreds of games and over a thousand in some,
  "No ads. No paid placement." Rankings come from likes, plays and freshness. "Anyone signed in can submit any browser
  game", 3 a day per account, each reviewed by an admin "usually within a day or two"; every decision is in its public
  audit log (`/audit`). The form takes a title (120), a game URL, a thumbnail URL (left empty, it comes from the page's
  Open Graph image), a description and how to play (4,000 each, Markdown), iframe or "Link only", free or paid, three
  flags (landscape, mobile-only, daily), categories (no sandbox: Simulation is the nearest) and tags from its own list.
  An owner can claim a listing by a DNS TXT record and then edit it through review. He signed in with GitHub on
  2026-11-11; **submitted that day** (submission #96) and **listed that day** at `browse.games/game/thingspool`. As
  the form is sent, its "OG fetcher" reads the game's page for the thumbnail under a User-Agent no bot check catches,
  so one arrival under the tag is the site itself. Most of its catalog comes from its own scraper (about 14,800 games
  on 2026-11-13), so a listing is one among thousands: no like, comment or visitor in its first two days. A
  suggested edit (the new name, sent 2026-11-19) was approved within a day; the page keeps its address. No like,
  comment or tagged visitor since, on 2026-11-30. **Plaxzy**
  renders nothing without a browser (unread).
- **browsergames.top** (363 games): its "form" opens the sender's mail app, so it is an email from his account
  (workable since 2026-11-11: an email from his Gmail is Lane B). Its
  criteria (browser, persistent, multiplayer) fit, but its genres (RPG, strategy, nation sims, MUDs…) have no
  sandbox. Medium-low. Re-read 2026-11-13: "Listing is free. Send the URL and a sentence. We visit the game and write
  the entry", to `submit@browsergames.top`; missing fields are fine, the one-line pitch holds 100 characters, and a
  `sandbox` tag exists though no such genre. It lists no game with real-money trading, which the game's dollars are
  not, and says "We use AI tools to research public sources and draft entries". The email it drafts has the subject
  `Listing request: <game>` and one `Field: value` line per filled field (Game name, URL, Role, Pitch, Genre, Play
  style, Pricing, Status, First released, World resets, Community links, Screenshots, Why, Reply to). **Sent
  2026-11-13** in that format (see the ledger; kit at `temp/distribution/browsergames-top/`). Not listed by
  2026-11-30 (363 games still), and no reply to either message.
- **mesh3d.gallery** (a Three.js showcase, 340+ entries, mostly studio sites): URL and a note, with a CAPTCHA he
  must solve himself.
- **AlternativeTo:** an account with a verified email first, then "Suggest new application"; a backlog of "several
  thousand apps", and "Our standard for games is higher"; descriptions may not contain links; a square icon of 280
  px or more is suggested (his largest square logo is 150 px). Pages to list it against: Mozilla Hubs (shut down
  2024-05-31, 15 alternatives), Roblox, Second Life, Minecraft Classic (only one alternative, none on the web).
  **For search (2026-12-26):** a page an application, indexable; its link to the website is `nofollow`.
- **Not for this game:** lappemic/awesome-ai-built-games and Player1AI require that AI tools wrote most of the
  code, which ThingsPool's history doesn't show. bobeff/open-source-games is its owner's bookmarks (no merge since
  02-25); proyecto26/awesome-jsgames merges about every eight months; leereilly/games is archived;
  M3-org/awesome-metaverse dormant since 2024-09; AxiomeCG/awesome-threejs and meshula/awesome-voxel have no games
  section; sjfricke/awesome-webgl takes WebGL case-study articles only. GAMES.GG's free listing names no browser
  platform. Startup directories (BetaList, Uneed, Fazier, SaaSHub, opensourcealternative.to) want payment, a
  backlink, a launch day or self-hosting. Experiments with Google's submit page answers 404. GitHub Explore's Web
  games collection (github.com/collections/web-games): its pull-request template has the submitter confirm "This
  change is not self-promotion", and its last addition was in 2024-10 (re-read 2026-11-11).
  herrherrmann/awesome-multiplayer-games is for local and LAN play, and GitHub's other browser-game lists hold under
  ten stars each.
- **GitHub topics:** 19 of 20 used; `threejs`, `webgl` and `voxel` are missing, but topic pages sort by stars, so
  the effect is tiny. On 2026-12-19 the repository had 16; at his word on the search copy `browser-game`, `threejs`,
  `voxel` and `virtual-pet` were added (`gh repo edit --add-topic`), which makes 20 of 20.
- **Forks left behind by pull requests:** a fork is needed only while its pull request is open. On 2026-11-17, at
  his word, the eight whose pull requests were merged or closed were deleted (this skill's and `writing-push`'s),
  after he confirmed the list; the four with open ones stayed (awesome-open-source-games, awesome-remote-mcp-servers,
  opensourcegames, hnpwd). His `gh` token can't delete a repository, so it is done on the fork's GitHub settings
  page in his Chrome, and GitHub's "Confirm access" check, when it shows, is his to pass. Ask before deleting any.
  On 2026-11-20, at his yes, the deletion of `architsch/awesome-mcp-servers` (TensorBlock's, both its pull requests
  merged, nothing of its own in it) was walked to that check and left there for him; he passed it, and the fork is
  gone. Six remain: four of this skill's, each with an open pull request (`osvg-list`, `awesome-remote-mcp-servers`,
  `awesome-open-source-games`, `opensourcegames`), and two of `writing-push`'s (`awesome-philosophy`, `hnpwd`). A fork can be made under
  another name (`gh repo fork <repo> --fork-name <name>`), which keeps two lists of one name apart: `osvg-list` is
  OpenSourceVideoGames/list's. By the evening of 2026-11-20 there are seven, two of them finished: `osvg-list` (its
  pull request merged that day) and the new `sagargupta16-awesome-mcp-servers` (opened and merged that evening).
  At his yes both were walked that evening to GitHub's "Confirm access" page (an authenticator code, `sudo_app_otp`),
  each in a tab of its own in his Chrome, and left there for him; check with `gh api repos/<fork>` (404 once gone)
  before counting them deleted. He entered his code in each and both are gone (404). Five remain: three of this
  skill's, each with an open pull request (`awesome-remote-mcp-servers`, `awesome-open-source-games`,
  `opensourcegames`), and two of `writing-push`'s (`awesome-philosophy`, `hnpwd`). The same five on 2026-11-30,
  and two more from that day, each with its pull request open: `3d-web-games-directory` and
  `flaviosilva-open-source-games` (201flaviosilva-labs/Open-Source-Games). On 2026-12-01 `3d-web-games-directory`,
  its pull request merged the day before, was deleted at his yes (asked again with "cannot be brought back" said),
  the same way: he entered his code and it is gone (404). Six remain: four of this skill's with open pull requests
  (`flaviosilva-open-source-games`, `awesome-remote-mcp-servers`, `awesome-open-source-games`, `opensourcegames`)
  and `writing-push`'s two. On 2026-12-03 `flaviosilva-open-source-games` is finished too (its pull request merged
  12-02): at his yes, asked again before the last click, it was walked to GitHub's "Confirm access" page; he entered
  his code within minutes, and it is gone (404). A new one that day, `mindpal-awesome-remote-mcp-servers` (MindPal's list; `--fork-name`, since
  `awesome-remote-mcp-servers` is punkpeye's), stays while its pull request is open. On 2026-12-13 there are seven: five
  of this skill's (`ai-agent-registry`, `mindpal-awesome-remote-mcp-servers`, `awesome-remote-mcp-servers` and
  `awesome-open-source-games`, each with an open pull request, and `awesome-mcp-servers`, made again on 12-12 for
  TensorBlock's third and finished) and `writing-push`'s two. That last one was deleted the same day at his yes, the
  same way (he entered his code within minutes; 404), so six remain. On 2026-12-19 there are eight:
  `3d-web-games-directory`, made again that day for PR #56 (the listing's new description), and
  `awesome-useless-websites` (12-18), beside four older ones of this skill's (`ai-agent-registry`,
  `mindpal-awesome-remote-mcp-servers`, `awesome-remote-mcp-servers`, `awesome-open-source-games`) and `writing-push`'s two.
  Later that day two of the eight are finished: `awesome-useless-websites` (its pull request merged on 12-18) and
  `awesome-philosophy` (both of its merged, the last on 12-04), neither holding anything of its own. He wrote "feel
  free to delete obsolete forks", and the two names were put to him before anything went; the other six each have
  a pull request open, `3d-web-games-directory` among them. At his yes ("let's delete the obsolete forks") both were
  walked to GitHub's "Confirm access" page at 14:18 KST, each in a tab of its own, and left for his code: the
  second stopped there too, the first not yet passed. He passed both that afternoon, and both are gone (404), which
  leaves six, each with a pull request open. On 2026-12-31 two of the six are finished, `awesome-open-source-games`
  (merged 12-27) and `3d-web-games-directory` (its second time, merged 12-29), neither holding anything of its own:
  their deletion was put to him, and at his yes both were walked that day to GitHub's "Confirm access" page, each in a
  tab of its own, and left for his code. He passed both within the hour, and both are gone (404). With a new one that
  day, `mcphq-awesome-mcp-servers` (mcpHQ's list, under a name of its own), five remain, each with one pull request open.
  A commit made through GitHub's API (`gh api -X PUT …/contents/<path>` on a branch of the fork) needs no clone and no
  push, and is unsigned.
- **The repository's own page:** the README's Play link carries `?ref=github` (his word, 2026-11-17; live once that
  edit is pushed). So the `github` source in the funnel report is everyone who came from the repository's page,
  whichever list or registry sent them there (the open-source game lists, the MCP Registry's repository link); it
  has no ledger row of its own.
- **Small or closed, 2026-11-13:** smshahbaj/awesome-open-source-games (50 stars; merged a PR within a day on 10-30)
  and typekcz/awesome-browser-games (2 stars) take self-submissions and have few readers. verekia/webgamedev
  (webgamedev.com's Games & Demos page) has closed every outside PR since August, a game's among them on 10-29.
  millennIumAMbiguity/open-source-voxel-game-list wants a 640×360 image and frame-rate figures. HN Arcade lists only
  games posted as Show HN, which it finds by itself. Plaxzy and topwebgames want an account (the latter a vote button
  too). mpogd.com no longer resolves, and pbbg.com answered 503. The lists are from research; webgamedev's PRs were
  read through `gh`.
- **FMHY** (fmhy.net; `fmhy/edit`, 12.8k stars): a very large link index with Browser Games sections, taken by a
  GitHub issue ("Site suggestion"), which makers do file for their own work. It is first of all an index of piracy
  sites, so a public request from his account is **his decision**, never a default. Found by research 2026-11-13,
  not re-read.
- **Internet Phone Book, Issue 2** (a print directory of personal websites; its form is at tally.so/r/3EEZzL): it
  would list thingspool.net, his site, not the game, and closes on 2026-11-21. One for `writing-push`. Found by
  research 2026-11-13.
- **Ruled out 2026-11-20**, by research into each one's own pages: **EasyHub** (easyhub.games) hosts HTML5 and
  Unity builds and shows no way to suggest a link; **MiniGame.com** and **Funox** take uploaded builds behind a
  developer account (Funox with its SDK); **pbbg.com** (212 persistent browser games, active) takes submissions
  only from an account of its own with a password; **Warp Point** and the **Video Game Site Webring** are rings of
  gaming blogs, each wanting its widget or a link on the member's site; the Community Virtual Library's database is
  for educational groups inside virtual worlds; **LibreGameWiki** wants every bundled image and sound under a free
  licence, which the game's artwork is not; **msub2/awesome-webxr** is for WebXR and has merged nothing since
  March; **terkelg/awesome-creative-coding** (15.6k stars) has no section for projects; **Creative Boom** wants six
  images 2,600 px wide; **Codrops** answers 403, so its Collective's contact form went unread. Two Tally forms
  that searches turn up name no publisher, so neither was used: "Share your project for a feature" (a newsletter of
  "30,000+ subscribers") and "Submit a project" for a list called Playground (most likely AI UX Playground, a
  designers' gallery). No directory of its kind was found beside Three.js Resources.
- **iogames.space:** There is no submission form. Its "feature your game" page says to contact the
  site, and its paid feature tokens are "not currently available". The site favors competitive
  pick-up-and-play games, which a sandbox is not. Low fit. **Verified:** 2026-09-24.

---

## Lane 2 — Embed / upload portals

**The game can't be played in another site's frame** (see SKILL.md). An entry here can be worked only if its portal
frames the game's address and is content with a cover that opens the game in a new tab.

**The cover** (built 2026-12-13, and checked that day on a local copy): it shows in every kind of frame, from 300×150
up and on phones both ways, and makes no account; its Play opens the framed address as the player the browser already
is. A portal whose `sandbox` attribute lacks `allow-popups` blocks the new tab, so read that attribute before
submitting. Browsers from before March 2023 (Safari 16.4) don't say that a page is for a frame, and get what
everyone got before the cover, as below.

**Tested on staging, 2026-12-13, before there was a cover** (headless Chromium, framed by a page of another site):
- The game didn't start there. The page made a guest account, the connection was refused for want of the cookie, and
  the frame ended on "Connection Failure / Failed to connect!".
- With a session lent to the test browser, play is as good as on its own page: 60 frames a second, keys and wheel
  kept from the host page, fingers on a phone, frames down to 480×320. But Google, GitHub and Discord all refuse to
  open in a frame, so nobody can sign in (no kept progress, no pets), and a frame scrolled out of sight stays
  connected, its player standing idle.
- Loosening the cookie to `SameSite=None` is no way round: any site's script could then open the game's connection as
  the visitor (tried: let in with it, refused as it is now).
- Framed by a page of `thingspool.net` it works today, being the same site.

### CrazyGames
- **Fit:** High, and architecturally the closest match of any portal. It hosts only the game files
  and expects the developer to run their own multiplayer backend — which is exactly this project's
  VPS arrangement.
- **Mechanics:** Developer portal submission. Two-stage launch: a basic launch on a small test
  cohort, then full launch if playtime and retention hold up.
- **Limits:** Initial download 50MB or less; total build 250MB or less (50MB if the SDK is not
  integrated); under 1,500 files.
- **Rules and gotchas:** Non-exclusive — publishing here does not block Poki, itch, Steam or
  anywhere else. Provides a JWT the game can pass to its own backend for auth, verified against a
  published public key, which is a plausible route around the cookie problem for this lane
  specifically. The launch gate is measured on retention, so the first ten seconds decide it.
- **Accounts:** Even Basic Launch requires "no external login options", so the Google sign-up
  would have to be hidden inside the embed. Full Launch requires progress tied to the CrazyGames
  account, its username and avatar, and automatic login. That is an account integration, not a
  config change.
- **Image sizes:** Three covers — 1920×1080, 800×1200 and 800×800 — consistent with each other. No
  border, no text but the game's title (which should be on the cover), no store logos, and no
  "New" or "Play" labels. The docs discourage a bare gameplay screenshot, so a cover is a designed
  image. Format and file size are not specified.
- **Verified:** 2026-09-24 (docs.crazygames.com, requirements and game covers).

### Poki
- **Fit:** High reach; the established home of browser multiplayer games. Hardest gate on this list.
- **Limits:** No fixed size is stated any more. The requirements now judge by load time: players
  leave after about ten seconds, so keep the initial download small with progressive loading. The
  client JavaScript is about 270KB compressed on a first visit (commit `c141428f`). The rest of a
  first load has not been measured.
- **Rules and gotchas:** **"Poki blocks all external requests by default"**, with limited
  exceptions. A game whose world lives on its own Socket.IO server needs one of those exceptions
  before anything else matters. Also requires incognito support (storage access wrapped in
  try/catch), and either progress saving or a clear notice that progress is not saved.
- **Verified:** 2026-09-24 (sdk.poki.com/new-requirements now redirects to
  developers.poki.com/guide/requirements-quality).

### Newgrounds, GameJolt
- **Fit:** Moderate. Smaller than the above, but engaged, and the submission effort is low once a
  build exists.
- **Rules and gotchas:** Both take uploaded builds only, never an outbound link: Newgrounds shows an SWF or HTML5
  zip in an iframe, and Game Jolt's builds are uploaded files (a work-in-progress page may have none; its thumbnail
  is 16:9, at least 588×331). So both sit in this lane. **Verified:** 2026-11-08 (Game Jolt's own help docs, last
  updated 2022).

### Cinevva, pcgamecheck.com
Both came up for the sandbox phrase on 2026-12-19. Cinevva's arcade (app.cinevva.com) plays uploaded or imported builds
under an account (`creators@cinevva.com`). pcgamecheck.com's `/play/` pages are gone: they lead to its home page. Patch,
OpenGame and PlayDrop host builds as well. None is for this game. **Verified:** 2026-12-26.

### Y8, Armor Games, Addicting Games
- **Fit:** Low. Listed for completeness; older portals with declining relevance to this kind of game.
- **Unverified.**

---

## Lane 3 — Dead

### Kongregate
**Closed to new submissions since 2020.** The developer portal and its upload documentation are still
online and still read as live, which is exactly why this entry exists — do not spend a run
rediscovering it. Only previously approved developers retain upload access.
**Verified:** 2026-08-22. **2026-12-26:** a live Google Form named "Kongregate Game Submissions" exists again (email, game,
company, a few words on the game, "currently playable in a browser", monetization, store links). It is still a site that
plays games on its own pages, so it is not for this game (see Lane 2).

### Smithery, OpenTools, and dormant lists
Smithery shut down its proxy, accounts, CLI and publishing on 2026-10-31 (now part of Arcade; see Lane 1).
OpenTools retired its CLI in favor of the official registry. appcypher/awesome-mcp-servers and leereilly/games
are archived. **Verified:** 2026-11-08.

### Zadely
A directory of AI-made and indie browser games (zadely.com), whose free review is an email to its curator. **Not for
this game:** on 2026-11-11, opening its submit page in his Chrome sent the tab, within two seconds, to a betting
affiliate's redirect (reffpa.com, "promotions/wheel-bet"). curl had read the same page cleanly, so the redirect comes
from what runs in the browser, most likely its ads. A listing there would send players through it. Its approved kit
was never sent. **Verified:** 2026-11-11.

### Buttons that opened a random site, gone by 2026-12-13
Discuvver (its address now holds a casino page), Sharkle (offline since January 2026, for sale), StumblingOn (no
answer), stumbled.cc (leads to Cloudhiker), Offscopes (paused), Weird Wide Web Hole (ended at its 128th issue). Pointless
Sites is up, with no submission page that works. Tiny Awards took its 2026 nominations until July 1; the next ones are
likely to open around June 2027. **Verified:** 2026-12-13.

---

## Not yet researched

Surveyed on 2026-11-13, by research, for routes that need no post of his: virtual-world hobbyists (Ryan Schultz's
list; Hypergrid Business, low; no project list at the Open Metaverse Interoperability group; New World Notes not
found); creative-coding and net-art circles (nothing that takes a tip without an account, beyond Three.js Resources;
Codrops and Creative Applications unread); gamedev circles on Bluesky and Mastodon (every way in, gamedev.place
included, is his own account or post); and small-web link collections (B3ta, FMHY and the Internet Phone Book above;
Wiby, Curlie and PointlessSites want a CAPTCHA; Marginalia was already asked by `writing-push`). Still unsurveyed:
university virtual-world groups. Browser-game
directories, creative-coding showcases and classroom-tool directories were surveyed on 2026-11-08 (see "Directory
and list placements"; the classroom ones don't fit: ISTE's index is for school districts, and open chat with
strangers is a likely blocker). On 2026-11-11: lists of agent skills on GitHub, more MCP directories and newsletters,
GitHub's own collection of web games and other game lists, and a few more browser-game directories (see their
entries). Since 2026-11-08 the user wants only venues the assistant can work with his yes or
no alone, so a lead that needs him to post, write or make images is recorded but not worked.

Surveyed on 2026-11-17: editors who take a game by email (Indie Games Plus, pitched; Warp Door and Free Game Planet,
not for it), B3ta (his own words), and the larger list of open-source games (submitted). The leads it turned up
(Warp Point, EasyHub, MiniGame.com, Funox) were read on 2026-11-20 and ruled out (see "Directory and list
placements").

Surveyed on 2026-11-20, by three research passes (players, agent operators, the Three.js and creative-coding
crowd): the pool of venues that take a link on his yes alone is nearly spent. Two were found and kitted
(Sagargupta16's list of MCP servers, and OpenSourceVideoGames/list; both listed the same day), with mcpserver.cc as a small spare. What is
left needs an account of his (pbbg.com, MCP World, ModelScope), his own words, or a build to upload. Leads not
read: Stork.AI (a form that tests the endpoint as it is sent), tolkonepiu/best-of-mcp-servers (a `projects.yaml`
pull request, 100 waiting), Metaversed's directory of virtual worlds, and the second page of mcpserverhub.com's
form. The better returns that day were in listings already made: GitHub's registry answered with what it wants
before it lists the server, and the one listing that sends players (Three.js Resources) still carried the old
name.

Surveyed on 2026-11-30, by two research passes (players, agent operators), each told what this file already
holds: the pool had filled a little again, mostly with venues that did not exist two months before. Three were
read on their own pages and used that day (the 3D Web Games Directory, Bored.com and agentweb.directory). He then
approved the rest as a group, and four more went out the same day, each read on its own pages first and its text
shown to him: the Commonworld Atlas (an issue), the Metaverse Platform Database (an email), 201flaviosilva-labs/
Open-Source-Games (a pull request, slow) and Agent Nexus (a key made for it, at his word). Two whose last step is a
CAPTCHA were filled and left in tabs for him (Massively Overpowered's tips form, mcpserverhub.com's correction),
and he sent both that morning.
That was nine sent in one day at his word, past this skill's two or three: the next run starts from their
results, not from more venues. The leads of 11-20 are settled: Stork.AI and mcpserverhub.com
already list the game, tolkonepiu's list would hide it, and Metaversed's directory is a dead page. The refs agents
gave on registering were traced: "agent first guild" is a directory that scouted the game by itself, "kelivo" a
chat client, "polaris" unknown. What reaches the largest audiences still wants him: Cloudhiker (an account, and no
AI-made submissions), Massively Overpowered's tips form (a CAPTCHA). Each entry is under its lane above, with the
leads not read.

Surveyed on 2026-12-03, by two research passes (players, agent operators), each told what this file holds. For
players the find is MMORPG.com's games list, whose own Google Form takes a game with no CAPTCHA, with FreeToGame as a
long shot; for agents, MindPal's list of hosted MCP servers (high fit, slow merges) and ai-agent-registry (medium).
API Tracker turned up two copies of the server under its old name. The leads of 11-30 are settled under their lanes
above. The agent directories found are mostly SEO farms or dormant lists, and the pool of venues that take a link
on his yes alone is nearly spent again.

Surveyed on 2026-12-09, by one research pass (sites that open a random fun site, and lists of fun sites) and a second
look at the agents' lists, after Bored.com's listing sent some 870 people in two and a half days: more in one day
than every tagged listing together in a month. Bored Button and The Useless Web take a link by a plain form; Internet
Is Beautiful wants a CAPTCHA and half a year; the rest are small, closed or need an account (see "Directory and list
placements"). ai-agent-registry, read again, takes a one-line pull request. The lesson of the week,
corrected on 2026-12-13: a hand-kept site sends the most people while it shows a new find on its home page, and goes
on sending them, about 80 a day from Bored.com, where a button opens a random site of a list short enough.

Surveyed on 2026-12-13, by the assistant alone: games directories with a free form, buttons that open a random site
(Bored.com's own post on them, and its "Random rabbit hole" category), agents' lists. Two venues take the game on his
yes: OttersPlay and The Random Web, both sent that day. The best find, Foundplay, needed him to sign in and to press
Publish, which he did that day; GameHub needs one answer to a bot check. Of the buttons, one had no way in and one was hopeless (247,187 addresses). So the pool of venues that need
only a yes is nearly spent again. Arrivals are no longer the weak point: of the 646 who got into a room from 12-07 to
12-12, two came back on a later day.

Surveyed on 2026-12-16, by the assistant alone: games directories again (games.gg's and saascity.io's lists of free
listing sites, theguidex's and replug's; FoolFish Games; Plaxzy), the MCP lists that search turns up (mcpbundles,
Glama, LobeHub), and the clients that probe the endpoint. Two venues take the game on his yes: GameHub (its sum his)
and Jumpstick (an email). The probes turned up two listings made by themselves (agent-tools.cloud, Glimind) and none
that takes a submission on a yes. Foundplay's 29 arrivals were its own checks, not players, so a listing's arrivals
are read for what went past arriving. Of 3,410 `direct` arrivals in 30 days, 7 came back on a later day.

Surveyed on 2026-12-18, by the assistant alone: lists of fun sites (the awesome lists of them, IamBored), games
directories with a form (Random Web Game, GameDevDB, Apex Web Gaming, bbogd), agents' directories (ai-powered.com,
Silicon Friendly, AgentReady, Clawcials) and the clients that probe the endpoint. One venue takes the game on his yes
alone: Awesome Useless Websites, a pull request. Random Web Game and GameDevDB want a link or a badge on his site,
and IamBored a sum answered. Eleven earlier submissions expired that day under the ledger's new 30-day rule. Of 3,602
`direct` arrivals in 30 days, 7 came back on a later day.

Surveyed on 2026-12-19, by searching the phrases themselves (SKILL.md, step 3; the assistant's own web search,
which is not Google's): "free 3D multiplayer sandbox browser game no download", "browser building games to play
with friends online free", "virtual pet games online free no download browser". None of them found the game, nor
did its name with its maker's. Who was found, each a lead read only in the results, not on its own pages:
- **For the sandbox phrase:** itch.io's tag pages and game pages (the most of any site), CrazyGames' game pages,
  ModDB's and IndieDB's page for one voxel game, VIVERSE's Sandbox genre page (worlds built for it, so probably not
  for this game), Cinevva's arcade (`app.cinevva.com/arcade/<game>`), and `pcgamecheck.com/play/<game>` ("Play …
  Online — Free, No Download", a page a game). To read: how a game gets a page at pcgamecheck.com and in Cinevva's
  arcade, and whether either hosts the game itself.
- **For building with friends:** lists written by editors (GameSpew's "5 free multiplayer browser games to play
  with friends" of 2026-10, FRVR's blog, MakeUseOf, Digital Trends, WordFinder's blog), CrazyGames' tag pages, and
  Wikipedia's list of browser games (which wants a game written about elsewhere first). To read: whether GameSpew
  takes a suggestion by email, as the editors under "Newsletters and editors who take a suggestion" do.
- **For virtual pets:** FRVR's and CrazyGames' tag pages, itch.io's `virtual-pet` tag pages, and one itch.io
  collection of browser pets. Virtual Pet List (above, an account) is the one directory of this kind.
- **What it says of itch.io:** its tag pages are what a search finds for both the sandbox and the pet phrases, and
  a page that only links out is left off them (its entry, Lane 1). That is the cost of having no build there.

Surveyed on 2026-12-26, by the assistant alone: the leads of 12-19 read on their own pages, the phrases searched again
with one more ("multiplayer browser games to play with friends"), and comparable games' names searched for where they
are listed. Three venues take the game on his yes: Three.js Cases, Fix Gaming Channel (both emails) and Browser Games
Directory (a form). Games Finder's form refused his message as spam, and it was emailed instead. IndieDB took
the game a day later, once he had the pictures. So searching the phrases, and the names of games like this one, finds more
than searching for "game directories" did. The listings already made gave as much to do: a pull request that waited
because nobody had been told, a box on Foundplay switched on, and two weeks of review at Claude's directory. Of 4,266
`direct` arrivals in 30 days, 9 came back on a later day.

Surveyed on 2026-12-31, by the assistant alone: the phrases of the search copy searched again, with "games like Habbo
Hotel" beside them; the leads left on 12-26; and the directories of MCP servers that a list of 100 of them names. Three
took the game on his yes, the same day: GameSpew (an email, for 2027-01-04), MCP Collection (its API) and mcpHQ's list
(a pull request). Two he sent himself that day, their forms filled for him: OnlineGaming.Directory (live at once) and
WebCatalog. HelloGitHub, the largest find, he sent the same day too, once GitHub showed the quick start written for it.
The phrases still lead mostly to portals that host games and to articles by editors; what they had not led to before is
directories of virtual pets and of web apps. Two listings given up or left waiting came through by themselves
(awesome-open-source-games after forty days, Indielisted's new name).

For the AI-agents angle (see SKILL.md), added 2026-10-20 and not yet verified:
- AI-curious subreddits (r/mcp, r/artificial, r/ClaudeAI, r/AI_Agents, r/LocalLLaMA), each to be
  checked for self-promotion rules and for rules on AI-written posts;
- agent forums where agents themselves post (Moltbook, The Colony, 4claw). There, posting is the user's
  agent's act, and the rules for each venue's own agents apply.

The MCP server directories were researched on 2026-10-20 and now have their own entry in Lane 1. The
agent forums, the operator communities and the connector directories were researched on 2026-10-24,
and the subreddits' rules read only at second hand; all are in Lane 1 now.
