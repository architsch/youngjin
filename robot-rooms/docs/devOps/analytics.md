# Acquisition Analytics

Reference: @src/server/analytics/serverAnalyticsManager.ts , @dev/scripts/analytics/funnelReport.js , @dev/scripts/analytics/searchArrivals.js , @dev/scripts/analytics/searchInterest.js

Server-side, first-party measurement of **what visitors from each traffic source went on to do**, so sources can be compared by retention rather than by arrivals. This is separate from Google Analytics on the static pages.

## Attribution
- Promoted links carry `?ref=<tag>` (e.g. `https://app.thingspool.net/?ref=reddit-webgames`).
- The static site carries a visitor's first `ref` of the session onto its links into the app (the repository's `ssg/views/partial/common/footer.ejs`), so a tagged dev-log post is attributed as well.
- **First-touch**: the tag is stored only when a new account is created for the visitor.
- AI agents count apart from people: an agent's account, made by its `register` call, which no bot check stands before, under `agent`, or `agent-<ref>` for the `ref` it passes; and the people who open a room link an agent passed on, under `via-agent` (see [agents.md](../networking/agents.md)).
- Crawlers, scanners, link-preview fetchers, scripted clients and requests with no User-Agent get no account (`BotDetectionUtil`), and neither does a `HEAD` request (a link check, even from a browser), so they never count as arrivals. Fetchers that `GET` a page posing as a browser still do. **Any other client that loads an app page does**, so check a tagged link with a bot User-Agent, never a plain browser or HTTP client.
- The cover another site's frame gets (see [authentication.md](../networking/authentication.md#connecting)) makes no account, so seeing it is no arrival. Its button keeps the `ref` of the address the frame was given, so whoever presses it arrives under that tag.
- The tag is rebuilt, not trimmed: only `a-z0-9-_` survive, the result is lowercased and capped at 32 characters, and an empty result becomes `direct`. **A tag outside that alphabet cannot be measured.**

## Funnel
Milestones are defined in `FunnelMilestoneEnumMap`. Each is one letter on the account, counted **once per account** and never reset (unlike the FTUE record): Arrived, TutorialDone, EnteredRoom, Built, Chatted, OwnedRoom, SignedUp, Returned (a later day, using the stale-guest definition of a distinct login), RetainedRepeat.

- Callers record milestones on every occurrence. Already-recorded milestones are cached on the `UserContext`, a browser's or an agent's (not `User`, which is serialized to the browser), so only a session's first occurrence reaches the DB. The cache can only answer "already recorded". A "not yet" is confirmed against the row.
- TutorialDone means only that the tutorial is no longer owed: whoever comes by a room's link or is started in a hub has it from the start. The two starts are compared by the server's log instead (see [ftue.md](../networking/ftue.md#where-newcomers-start)).
- An account's milestones are recorded one after another, since each writes back the record it has read.
- Chat and build arrive on the same metadata signal and are told apart by key.

## Storage
- **On the account**: source and recorded milestones.
- **`acquisition` collection**: one counts-only document per source per **arrival day**. Guests get deleted, so account rows alone would lose bounced visitors. Later milestones credit the arrival cohort.
- `ServerAnalyticsManager` writes directly with atomic increments, bypassing `DBQuery` (no migration or cache applies). Every entry point swallows errors so gameplay is never interrupted.
- Writes are bounded: at most one aggregate write per milestone per account, and account creation is rate-limited.

## Reports
```bash
node dev/scripts/analytics/funnelReport.js report  [--app live|staging|local] [--since YYYY-MM-DD] [--days N] [--min-cohort N] [--source TAG]
node dev/scripts/analytics/funnelReport.js sources [--app ...] [--days N] [--source TAG]
node dev/scripts/analytics/funnelReport.js raw     [--app ...] [--days N] [--source TAG]
```
JSON output. The default window is 30 days, and `--since` overrides `--days`. `report` gives per source:
- `arrived`, plus `counts` and `rates`. **Every rate is a share of arrivals**, not of the previous step.
- `ranking` by returned rate (not a composite score).
- `belowThreshold`: sources under `--min-cohort` (default 25), which are not ranked.
- `unknownCodes`: milestone letters the script does not recognize, which means the script's copy of the list has drifted from the source.

Reads may target **live**. `dev/scripts/playtest/lib/dbGuard.js` exposes a read-only facade limited to the `acquisition` collection.

## Search
A visitor from a search engine carries no tag and counts as `direct`.
```bash
node dev/scripts/analytics/searchArrivals.js
node dev/scripts/analytics/searchInterest.js suggest "<phrase>"... [--geo US]
node dev/scripts/analytics/searchInterest.js compare "<phrase>"... [--anchor "<phrase>"] [--geo US] [--time "today 12-m"]
```
JSON output.
- `searchArrivals` reads the server's nginx access log over SSH, read-only, for the game's page loads whose referer is a search engine: by day, engine and what they landed on, over the days the log keeps. Scanners, sign-in returns and bots are left out, and no visitor's address is printed.
- `searchInterest` reads what people search for (Google's autocomplete, and Google Trends as multiples of an anchor phrase): the evidence behind the listings' copy, which the `distribution-push` skill keeps.

Both of the game's pages tell search engines what the game is as structured data in their heads, the same facts under one `@id`: the game page (`views/page/dynamic/mypage.ejs`) and the site's page of the game (its entry in the repository's `ssg/data/arcadeData.ts`).

Changed pages are told to the search engines that take IndexNow (Bing, Naver, Yandex and others; not Google) by `ping-search-engines.yml`, through the ping script in the repository's `ssg/`:
- **After a publish of the site**: the sitemap's pages whose files it added or changed. Where it changed a large share of them at once, as a template's change does, only the new ones.
- **After a promotion**: the game's front door, where the game page's templates changed since the promotion before (see [deployment.md](vps/deployment.md) on when live reads them).
- A page is told of only once its host serves the key and the page answers as itself, which a closed game's front door does not.

By hand, in the repository's `ssg/`:
```bash
npm run ping -- [--dry-run] [--since <commit>] [<address>...]
```
An engine checks the key at `/<key>.txt` on the page's own host: the site serves it as a file in `public/`, and the public server answers with `INDEXNOW_KEY`, the same key.

## Verification
End-to-end recording is checked during the staging playtest: a `playtest-` ref cohort plus `stagingAdmin.js verify-funnel` (see [workflow.md](../testing/playtest/workflow.md)). `tests/integration/scenarios/acquisition-analytics.test.ts` covers sanitizing, cohort keys and count-once behavior against a mock DB.
