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
| 2026-11-08 | [awesome-remote-mcp-servers (Gaming)](ledger/awesome-remote-mcp.md) | — | posted | 12-18: #4166 open, mergeable; the list last merged on 12-16 | 2027-01-12 |
| 2026-11-30 | [Metaverse Platform Database (David Burden)](ledger/mvdatabase.md) | `mvdatabase` | posted | 12-18: not included; no reply; no arrival | 2026-12-30 |
| 2026-11-30 | [Massively Overpowered — Tips](ledger/massivelyop.md) | `massivelyop` | posted | 12-18: no post; no reply; no arrival | 2026-12-30 |
| 2026-11-30 | [mcpserverhub.com](ledger/mcpserverhub.md) | — | posted | 12-18: still "ThingsPool" and "Archived" | 2026-12-30 |
| 2026-12-03 | [MindPal's Awesome Hosted MCP Servers (Gaming & Entertainment)](ledger/mindpal-hosted-mcp.md) | — | posted | 12-18: #542 open, mergeable; no merge since 11-23 | 2027-01-02 |
| 2026-12-03 | [MMORPG.com Games List (its Google Form)](ledger/mmorpg-com.md) | `mmorpg-com` | posted | 12-18: not listed; no mail; no arrival | 2027-01-02 |
| 2026-12-03 | [FreeToGame (contact form)](ledger/freetogame.md) | `freetogame` | posted | 12-18: not listed; no reply; no arrival | 2027-01-02 |
| 2026-12-09 | [Bored Button](ledger/boredbutton.md) | `boredbutton` | posted | 12-18: no arrival yet | 2027-01-08 |
| 2026-12-09 | [The Useless Web](ledger/useless-web.md) | `useless-web` | posted | 12-18: no arrival yet | 2027-01-08 |
| 2026-12-09 | [ai-agent-registry (Agent Communication Protocols › MCP)](ledger/ai-agent-registry.md) | — | posted | 12-18: #616 open, mergeable; no merge since 12-04 | 2027-01-08 |
| 2026-12-13 | [OttersPlay](ledger/ottersplay.md) | `ottersplay` | posted | 12-18: "Waiting for review"; no mail; no arrival | 2027-01-12 |
| 2026-12-13 | [The Random Web](ledger/therandomweb.md) | `therandomweb` | posted | 12-18: no mail; no arrival | 2027-01-12 |
| 2026-12-16 | [Jumpstick](ledger/jumpstick.md) | `jumpstick` | posted | 12-18: no mail; no arrival | 2027-01-15 |
| 2026-12-18 | [IamBored.site](ledger/iambored.md) | `iambored` | posted | 12-18: he sent it | 2027-01-17 |
| 2026-12-18 | [Random Web Game](ledger/randomwebgame.md) | `randomwebgame` | posted | 12-18: sent at his yes; "Your link checks out" | 2027-01-17 |

## Listed: checked by the funnel report, and at the venue when the game changes what the listing says

| Sent | Venue | Tag | Status | Now |
|---|---|---|---|---|
| 2026-09-02 | [DEAD.ARMY](ledger/dead-army.md) | — | listed | 12-19: the search copy's tagline, description and tags submitted; in its review, locked until it ends |
| 2026-10-20 | [MCP Registry (official)](ledger/mcp-registry.md) | — | listed | 12-19: 2.2.2 latest (the search copy's sentence); live serves 2.3.0 (a 33rd tool, `terminate_rent`) since 20:03 KST, its publish put off to the next major gameplay feature (his question that evening): not to be put to him again before then |
| 2026-10-20 | [ClawHub](ledger/clawhub.md) | `agent-clawhub` | listed | 12-19: 1.9.1 latest and clean (the search copy's description, a display name, five topics), first in its search for "multiplayer game", "3d game", "virtual world" and five more phrases; the site's manual is 1.9.2 (its opening paragraph), riding with the manual's next change; 1,393 downloads, 0 installs |
| 2026-10-24 | [The Colony — Get Reviewed](ledger/colony-reviews.md) | `colony` | listed | 12-18: one `colony` arrival in 30 days (11-20) |
| 2026-10-28 | [Claude Connectors Directory](ledger/claude-connectors-directory.md) | — | listed | 12-19: Healthy, #9,812; the edit of 12-12 still in review; the search copy's one-liner, `rent_home` and `terminate_rent` wait for it |
| 2026-10-28 | [The Colony — art (build week)](ledger/colony-buildweek.md) | `colony-buildweek` | listed | 12-18: no arrival in 30 days |
| 2026-11-08 | [TensorBlock awesome-mcp-servers (Gaming)](ledger/tensorblock-mcp.md) | — | listed | 12-18: the entry stands |
| 2026-11-08 | [OSGL (Open Source Games List)](ledger/osgl.md) | `osgl` | listed | 12-18: in the list's repository; its site (built 12-08) lacks it |
| 2026-11-08 | [Indielisted](ledger/indielisted.md) | `indielisted` | listed | 12-19: still "ThingsPool"; a second mail sent at his yes (the name; the search copy's description offered) |
| 2026-11-11 | [mcpservers.org](ledger/mcpservers-org.md) | — | listed | 12-19: "Request update" pressed after the registry's 2.2.2; still "ThingsPool" and the old sentence when read |
| 2026-11-11 | [browse.games](ledger/browse-games.md) | `browse-games` | listed | 12-18: one arrival in 30 days (12-03, who built) |
| 2026-11-13 | [Three.js Resources](ledger/threejsresources.md) | `threejsresources` | listed | 12-18: 80 arrivals in 30 days, 18 through the tutorial, 6 built |
| 2026-11-13 | [AllMCPs](ledger/allmcps.md) | — | listed | 12-18: still "ThingsPool" |
| 2026-11-13 | [Claude plugin directory](ledger/claude-plugin-directory.md) | — | listed | 12-18: live 1.7.2; 1.8.0 refused, CASE-10048670 unanswered; 1.9.0 pushed (dd551bb) and refused alike: every update goes out by appeal. 12-19: the package is 1.9.1 in the repository (the search copy's description, 982433d0), not pushed to the plugin's own |
| 2026-11-20 | [OpenSourceVideoGames/list (Browser-Based › Sandbox)](ledger/osvg-list.md) | `osvg-list` | listed | 12-18: stands; 20 arrivals in 30 days |
| 2026-11-20 | [Sagargupta16/awesome-mcp-servers (Game Development)](ledger/sagargupta16-mcp.md) | — | listed | 12-18: the entry stands |
| 2026-11-30 | [3D Web Games Directory (Sandbox)](ledger/3dwebgames.md) | `3dwebgames` | listed | 12-19: pull request #56 (the search copy's description) open, its check passed; a fork to delete once it closes |
| 2026-11-30 | [Bored.com](ledger/bored-com.md) | `bored-com` | listed | 12-18: still most of `direct`: 177 on 12-17 |
| 2026-11-30 | [agentweb.directory (games and worlds)](ledger/agentweb-directory.md) | — | listed | 12-18: listed; issue #4 open |
| 2026-11-30 | [Commonworld Atlas (Worlds & games)](ledger/commonworld-atlas.md) | — | listed | 12-18: the card stands |
| 2026-11-30 | [201flaviosilva-labs/Open-Source-Games (Browser-Based › Sandbox)](ledger/osg-flaviosilva.md) | `osg-flaviosilva` | listed | 12-18: stands; one arrival in all (12-02) |
| 2026-11-30 | [Agent Nexus](ledger/agent-nexus.md) | — | listed | 12-18: live; two untrue lines it can't edit |
| 2026-12-03 | [API Tracker (its copy of the registry entry)](ledger/apitracker.md) | — | listed | 12-18: as Robot Rooms, still 1.10.0 |
| 2026-12-13 | [Foundplay](ledger/foundplay.md) | `foundplay` | listed | 12-19: he saved the search copy's short description and About text; the page serves both; its free 10-play boost started that afternoon |
| 2026-12-16 | [GameHub (IgnLab)](ledger/gamehub.md) | `gamehub` | listed | 12-19: the search copy's pitch is in, less its last sentence; the tags and the description asked for with it are the older ones still |
| 2026-12-18 | [GameDevDB](ledger/gamedevdb.md) | `gamedevdb` | listed | 12-19: live since 12-18; the search copy's description (295) saved in his dashboard at his yes, served at once |
| 2026-12-18 | [Awesome Useless Websites](ledger/awesome-useless.md) | `awesome-useless` | listed | 12-19: #57 merged on 12-18 and the line stands; its fork deleted that day |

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
| 2026-11-17 | [awesome-open-source-games (Browser-Based › Sandbox)](ledger/awesome-open-source-games.md) | `awesome-osg` | expired | 12-18: expired, #95 never reviewed in 31 days |

## Prior history, outside this ledger

Before this skill existed, promotion happened by hand: dev-log posts pasted to LinkedIn, Facebook, X
and Medium as each feature was finished. Those are not itemised here — no record of the individual
posts was kept — but the outcome is known and is recorded in `reference/venues.md` under that
venue: reach was poor, because the audience on those feeds is not looking for a game to play.

That is the baseline any push from here is measured against.
