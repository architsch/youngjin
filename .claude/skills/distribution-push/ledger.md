# Distribution Ledger

The record of every place Robot Rooms has been submitted or posted, and what came of it. This page is its index:
one line a submission, saying where it stands now. Each line's record, in [`ledger/`](ledger/), holds everything
learned of it, dated, oldest first. The kits are in `robot-rooms/temp/distribution/`.

**This is history, not instructions.** A record says what actually happened. Findings are added at its end, dated;
nothing in it is rewritten to match a later understanding, and no line or record is deleted because it records a
failure: a venue that rejected the game, or produced no traffic, is the most useful thing in here. Only a line's
Status, its section and its Now cell change, to say where it stands. An audit of this project's skills should leave
the ledger alone.

Read it before every run. Its first job is preventing the same link being posted to the same community twice, which
is the single most damaging thing this skill can do.

Listings made before 2026-11-18 were made under the name ThingsPool, and some still show it (see
[the rename note](ledger/rename-2026-11-18.md)). On 2026-12-18 the ledger, one table until then, was split into this
index and its records, and `listed` and the expiry rule below were added. On 2026-12-19 the game's copy was rebuilt
for search, and the listings that could take it were changed or asked to (see
[the note of that day](ledger/search-copy-2026-12-19.md)): a listing whose text is older than that is behind.

## How it is kept

- **Sent**: when it went out, not when it was prepared. **Tag**: the `?ref=` slug (`a-z0-9-_`, 32 characters at
  most, since the server drops everything else), the join key with `funnelReport.js`, so it matches exactly. The
  record holds the destination and the post's address too.
- **Status**: `prepared` (a kit he has not sent: it stays so until he confirms it went out, never on the assumption
  that he did) · `posted` (sent, waiting on the venue) · `listed` (live there) · `removed` · `rejected` ·
  `expired`.
- **Expired**: a posted line with no listing and no word from its venue 30 days after it was sent, or after the
  venue's last word, or after the wait the venue itself states, where that is longer. It moves to Closed and is no
  longer checked, and the effort goes to new venues. It opens again only if the venue writes to him or lists the
  game after all (for a tagged link, arrivals nothing else explains).
- **Now**: the latest finding, dated, in a line; the rest is in the record.
- **A new submission** gets a line here and a record, named by its tag, or its kit's folder where it has no tag.

## Open: checked at the venue every run

| Sent | Venue | Tag | Status | Now | Expires |
|---|---|---|---|---|---|
| 2026-11-08 | [awesome-remote-mcp-servers (Gaming)](ledger/awesome-remote-mcp.md) | — | posted | 12-31: #4166 open, `endpoint-ok`; no answer to the comment of 12-26 | 2027-01-12 |
| 2026-12-03 | [MindPal's Awesome Hosted MCP Servers (Gaming & Entertainment)](ledger/mindpal-hosted-mcp.md) | — | posted | 12-31: #542 open, mergeable; no merge since 11-23 | 2027-01-02 |
| 2026-12-03 | [MMORPG.com Games List (its Google Form)](ledger/mmorpg-com.md) | `mmorpg-com` | posted | 12-31: not listed; no mail; no arrival | 2027-01-02 |
| 2026-12-03 | [FreeToGame (contact form)](ledger/freetogame.md) | `freetogame` | posted | 12-31: not listed; no reply; no arrival | 2027-01-02 |
| 2026-12-09 | [Bored Button](ledger/boredbutton.md) | `boredbutton` | posted | 12-31: no mail; no arrival | 2027-01-08 |
| 2026-12-09 | [The Useless Web](ledger/useless-web.md) | `useless-web` | posted | 12-31: no mail; no arrival | 2027-01-08 |
| 2026-12-09 | [ai-agent-registry (Agent Communication Protocols › MCP)](ledger/ai-agent-registry.md) | — | posted | 12-31: #616 open, mergeable; no merge since 12-04 | 2027-01-08 |
| 2026-12-13 | [OttersPlay](ledger/ottersplay.md) | `ottersplay` | posted | 12-31: "Waiting for review"; no arrival; it seems to share its operator with Zadely | 2027-01-12 |
| 2026-12-13 | [The Random Web](ledger/therandomweb.md) | `therandomweb` | posted | 12-31: no mail; no arrival | 2027-01-12 |
| 2026-12-18 | [IamBored.site](ledger/iambored.md) | `iambored` | posted | 12-31: no mail; no arrival | 2027-01-17 |
| 2026-12-18 | [Random Web Game](ledger/randomwebgame.md) | `randomwebgame` | posted | 12-31: not live yet; no mail | 2027-01-17 |
| 2026-12-26 | [Three.js Cases](ledger/threejs-cc.md) | `threejs-cc` | posted | 12-31: not listed; no reply; three arrivals just after the mail, one of whom played | 2027-01-25 |
| 2026-12-26 | [Fix Gaming Channel](ledger/fixgamingchannel.md) | `fixgamingchannel` | posted | 12-31: no post; no mail; no arrival | 2027-01-25 |
| 2026-12-26 | [Browser Games Directory](ledger/browsergamesdirectory.md) | `browsergamesdirectory` | posted | 12-31: in its free line, about 33 days from its mail of 12-29 | 2027-01-31 |
| 2026-12-26 | [Games Finder](ledger/gameslikefinder.md) | `gameslikefinder` | posted | 12-31: no review page; no reply and no bounce | 2027-01-25 |
| 2026-12-31 | [MCP Collection](ledger/mcpcollection.md) | `mcpcollection` | posted | 12-31: accepted for review (id 2683), "usually within 48 hours" | 2027-01-30 |
| 2026-12-31 | [mcpHQ (AI, Agents, and Memory)](ledger/mcphq.md) | `mcphq` | posted | 12-31: #2468 open, mergeable; reviewed on Sundays, Wednesdays and Fridays | 2027-01-30 |
| 2026-12-31 | [WebCatalog](ledger/webcatalog.md) | `webcatalog` | posted | 12-31: sent by him; it mails him only if the game is added | 2027-01-30 |
| 2026-12-31 | [HelloGitHub](ledger/hellogithub.md) | `hellogithub` | posted | 12-31: sent by him, #5618, with four pictures; being taken shows only in the monthly issue, the next on 01-28 | 2027-01-30 |
| 2027-01-04 | [GameSpew](ledger/gamespew.md) | `gamespew` | prepared | 12-31: scheduled in his Gmail at his yes, for 01-04 at 18:00 KST; `posted` once it stands under Sent | 2027-02-03 |

## Listed: checked by the funnel report, and at the venue when the game changes what the listing says

| Sent | Venue | Tag | Status | Now |
|---|---|---|---|---|
| 2026-09-02 | [DEAD.ARMY](ledger/dead-army.md) | — | listed | 12-31: "Alive"; its link checked by the venue on 12-30 |
| 2026-10-20 | [MCP Registry (official)](ledger/mcp-registry.md) | — | listed | 12-31: 2.3.0 the latest; the server is 2.3.1, a change of version alone, which can wait |
| 2026-10-20 | [ClawHub](ledger/clawhub.md) | `agent-clawhub` | listed | 12-31: 1.9.3 published at his yes, clean, the latest; 1,602 downloads, 0 installs |
| 2026-10-24 | [The Colony — Get Reviewed](ledger/colony-reviews.md) | `colony` | listed | 12-31: no arrival in 30 days |
| 2026-10-28 | [Claude Connectors Directory](ledger/claude-connectors-directory.md) | — | listed | 12-31: the edit of 12-26 is live (search copy, 34 tools); 13 connected and 2 used a tool in 30 days |
| 2026-10-28 | [The Colony — art (build week)](ledger/colony-buildweek.md) | `colony-buildweek` | listed | 12-31: no arrival in 30 days |
| 2026-11-08 | [TensorBlock awesome-mcp-servers (Gaming)](ledger/tensorblock-mcp.md) | — | listed | 12-31: the entry stands |
| 2026-11-08 | [OSGL (Open Source Games List)](ledger/osgl.md) | `osgl` | listed | 12-31: stands in the list's repository; two arrivals in all (12-21 to 12-23) |
| 2026-11-08 | [Indielisted](ledger/indielisted.md) | `indielisted` | listed | 12-31: renamed to Robot Rooms, with a new description; 7 arrivals in 30 days, none past arriving |
| 2026-11-11 | [mcpservers.org](ledger/mcpservers-org.md) | — | listed | 12-31: still "ThingsPool" and the old sentence, 12 days after "Request update" |
| 2026-11-11 | [browse.games](ledger/browse-games.md) | `browse-games` | listed | 12-31: ten arrivals in 30 days, one of whom played and built |
| 2026-11-13 | [Three.js Resources](ledger/threejsresources.md) | `threejsresources` | listed | 12-31: 50 arrivals in 30 days, 9 through the tutorial, 3 built |
| 2026-11-13 | [AllMCPs](ledger/allmcps.md) | — | listed | 12-31: still "ThingsPool"; 33 tools, 8 views |
| 2026-11-13 | [Claude plugin directory](ledger/claude-plugin-directory.md) | — | listed | 12-31: 1.9.0 live since 12-29, by a person's decision on the appeal; 63 installs; the repository's package is 1.9.3, not pushed, by his rule |
| 2026-11-17 | [awesome-open-source-games (Browser-Based › Sandbox)](ledger/awesome-open-source-games.md) | `awesome-osg` | listed | 12-31: #95 merged on 12-27, nine days after it had expired here; its fork deleted |
| 2026-11-20 | [OpenSourceVideoGames/list (Browser-Based › Sandbox)](ledger/osvg-list.md) | `osvg-list` | listed | 12-31: stands; 22 arrivals in 30 days, one through the tutorial |
| 2026-11-20 | [Sagargupta16/awesome-mcp-servers (Game Development)](ledger/sagargupta16-mcp.md) | — | listed | 12-31: the entry stands |
| 2026-11-30 | [3D Web Games Directory (Sandbox)](ledger/3dwebgames.md) | `3dwebgames` | listed | 12-31: #56 merged on 12-29, the new description live; 59 arrivals in 30 days, 7 through the tutorial, 4 built; its fork deleted |
| 2026-11-30 | [Bored.com](ledger/bored-com.md) | `bored-com` | listed | 12-31: still most of `direct`: 715 in the six days from 12-26, 77 of them into a room |
| 2026-11-30 | [agentweb.directory (games and worlds)](ledger/agentweb-directory.md) | — | listed | 12-31: listed, "seen Dec 30" |
| 2026-11-30 | [Commonworld Atlas (Worlds & games)](ledger/commonworld-atlas.md) | — | listed | 12-31: the card stands |
| 2026-11-30 | [201flaviosilva-labs/Open-Source-Games (Browser-Based › Sandbox)](ledger/osg-flaviosilva.md) | `osg-flaviosilva` | listed | 12-31: stands; one arrival in all (12-02) |
| 2026-11-30 | [Agent Nexus](ledger/agent-nexus.md) | — | listed | 12-31: live; two untrue lines it can't edit |
| 2026-12-03 | [API Tracker (its copy of the registry entry)](ledger/apitracker.md) | — | listed | 12-31: not read (it answered 429); as Robot Rooms on 12-26, with the sentence from before 2.2.2 |
| 2026-12-13 | [Foundplay](ledger/foundplay.md) | `foundplay` | listed | 12-31: 137 arrivals in 30 days; in the last six days the first to play from there (4, one signed up) |
| 2026-12-16 | [GameHub (IgnLab)](ledger/gamehub.md) | `gamehub` | listed | 12-31: live, with the older tags and description; 14 arrivals in 30 days, none past arriving |
| 2026-12-16 | [Jumpstick](ledger/jumpstick.md) | `jumpstick` | listed | 12-31: listed on 12-28 under Online Games; one arrival, who played, built and chatted |
| 2026-12-18 | [GameDevDB](ledger/gamedevdb.md) | `gamedevdb` | listed | 12-31: live; no arrival yet |
| 2026-12-18 | [Awesome Useless Websites](ledger/awesome-useless.md) | `awesome-useless` | listed | 12-31: the line stands |
| 2026-12-27 | [IndieDB and ModDB](ledger/indiedb.md) | `indiedb` | listed | 12-31: 67 visits on IndieDB and 206 on ModDB; one arrival |
| 2026-12-31 | [OnlineGaming.Directory](ledger/onlinegaming-directory.md) | `onlinegaming-directory` | listed | 12-31: sent by him, live at once, with the approved text; it can't be edited from his account |

## Closed: not checked

| Sent | Venue | Tag | Status | Now |
|---|---|---|---|---|
| 2026-08-22 | [Hacker News — Show HN](ledger/hn-show.md) | `hn-show` | prepared | 11-08: dropped, never sent (needs his own post) |
| 2026-10-20 | [mcp.so](ledger/mcp-so.md) | `mcp-so` | expired | 12-18: expired, "Queued for review" for 59 days |
| 2026-10-28 | [r/ClaudeAI](ledger/reddit-claudeai.md) | `reddit-claudeai` | prepared | 11-08: dropped, never sent (needs his own post) |
| 2026-11-08 | [GitHub MCP Registry (github.com/mcp)](ledger/github-mcp-discussion.md) | — | rejected | 11-13: closed; the way in is an email (the 11-17 row) |
| 2026-11-08 | [Neon Gamewall](ledger/neongamewall.md) | `neongamewall` | expired | 12-18: expired, not on the wall in 40 days |
| 2026-11-11 | [MCP Newsletter](ledger/mcp-newsletter.md) | — | expired | 12-18: expired, nothing in 37 days |
| 2026-11-11 | [Zadely](ledger/zadely.md) | `zadely` | prepared | 11-11: dropped, never sent (its form redirects to a betting site) |
| 2026-11-11 | [claudemarketplaces.com](ledger/claudemarketplaces.md) | — | expired | 12-18: expired, "Page not found" after 37 days |
| 2026-11-13 | [voxel.wiki — Projects](ledger/voxel-wiki.md) | `voxel-wiki` | rejected | 11-13: closed with "No." |
| 2026-11-13 | [Gamedev.js Weekly](ledger/gamedevjs-weekly.md) | `gamedevjs-weekly` | expired | 12-18: expired, in none of five issues |
| 2026-11-13 | [Ryan Schultz's list of virtual worlds](ledger/ryanschultz.md) | `ryanschultz` | expired | 12-18: expired, the list unchanged since Nov. 15th |
| 2026-11-13 | [Alpha Beta Gamer](ledger/alphabetagamer.md) | `alphabetagamer` | expired | 12-18: expired, no post or reply in 35 days |
| 2026-11-13 | [browsergames.top](ledger/browsergames-top.md) | `browsergames-top` | expired | 12-18: expired, not listed in 35 days |
| 2026-11-17 | [GitHub MCP Registry (github.com/mcp), by email](ledger/github-mcp-email.md) | — | expired | 12-18: expired, no answer since 11-20 |
| 2026-11-17 | [Indie Games Plus](ledger/indiegamesplus.md) | `indiegamesplus` | expired | 12-18: expired, no post or reply in 31 days |
| 2026-11-30 | [Metaverse Platform Database (David Burden)](ledger/mvdatabase.md) | `mvdatabase` | expired | 12-31: expired, not included in 31 days |
| 2026-11-30 | [Massively Overpowered — Tips](ledger/massivelyop.md) | `massivelyop` | expired | 12-31: expired, no post or reply in 31 days |
| 2026-11-30 | [mcpserverhub.com](ledger/mcpserverhub.md) | — | expired | 12-31: expired, not put right in 31 days |

## Prior history, outside this ledger

Before this skill existed, promotion happened by hand: dev-log posts pasted to LinkedIn, Facebook, X
and Medium as each feature was finished. Those are not itemised here — no record of the individual
posts was kept — but the outcome is known and is recorded in `reference/venues.md` under that
venue: reach was poor, because the audience on those feeds is not looking for a game to play.

That is the baseline any push from here is measured against.
