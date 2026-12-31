# The Search Copy

A listing is found before it is read. Somebody types two or three words into a search engine, or into a
venue's own search box, or asks an assistant, and a listing that does not hold those words where they
are weighed is never shown to them. So the copy of a listing is built from the words people search by,
and only then made inviting. This page holds those words, what they were measured to be worth, and the
copy built from them, which every kit cuts its texts from.

It governs every text that becomes a page or an entry: a directory or store listing, a registry entry,
a list's line, a display name, a tag field. A post, or a mail to an editor, is read once by a person and
indexed by nobody: it takes its facts and its "kinds, never items" rule from here, and the rest from
[the kit guide](submission-kit.md).

His words (2026-12-19): descriptions made of "relatively trivial gameplay details (e.g. 'install
cannons', 'collect dollar bills', 'add canvases', and so on)" are not "optimized for
promotion/advertisement purposes", and the game's descriptions and keywords in all the venues "should be
designed with SEO (Search Engine Optimization) in mind, so as to maximize the chance for the user to
discover our game". And, the same day, once he had read the copy below and approved it: "from now on,
let's make sure that all venue-search, game description/keyword design, and other distribution/promotion
processes will take SEO into consideration" (SKILL.md, "Search, in every step").

## Where a listing's words are weighed

| Part of a listing | What it becomes | What goes there |
|---|---|---|
| Name | The page's title and heading, with the venue's own words around it | `Robot Rooms`, alone: a stuffed name is refused, or reads as spam |
| A line beside the name (a display name, a subtitle, a tagline) | Part of the page's title, and what the venue's own search matches first | A title line |
| The one-liner, or the description's first sentence | The card in a grid, and the description a search engine shows under the link (about 155 characters) | The opening, whole |
| Category and tags | The collection pages the game is listed on, each a page a search engine indexes | The category by fit, and every tag the venue allows, in its own words |
| Body | The page's text | One short paragraph a cluster |
| The linked page's own title and description | A venue that takes an address alone fills its listing from them | Nothing to send: the game's two pages must hold them (see the end of this page) |

Read at each venue which of its fields does which (SKILL.md, step 3): the page of a game already listed
there shows it, in its title, its `<meta name="description">` and its links to tag pages. The same page
shows what the listing gives the game itself: a link a search engine follows, or one marked `nofollow`
or sent through a counter, which it does not.

## What people search for

Measured 2026-12-19 with `node dev/scripts/analytics/searchInterest.js` (run from `robot-rooms/`).
`compare` gives a phrase's search interest, worldwide over twelve months, as a multiple of "sandbox
games" (Google Trends); `suggest` gives what autocomplete adds to a phrase.

| Cluster | Phrases, each with its multiple of "sandbox games" |
|---|---|
| Price and place | free online games 21 · browser games 4.2 · no download games 2.6 · online games no download 0.9 |
| With others | multiplayer games 7.7 · games to play with friends 2.2 · online multiplayer games 1.7 · free multiplayer games 1.4 |
| Building | building games 4.4 · block games 3.1 · world builder 2.7 · creative games 1.6 · craft games 1.3 · **sandbox games 1** · games like minecraft 0.4 · voxel game 0.2 |
| Pets and robots | digital pet 5.1 · robot game 4.3 · pet games 2.6 · virtual pet 1.3 · pet simulator 1.2 |
| A place to be | chat games 3.5 · avatar games 1.1 · online virtual world 0.4 · virtual world games 0.2 · broad: social games 7.1, metaverse 5.6, virtual world 5.2 |
| Kind of game | 3d games 5.9 · simulation games 1.9 · open source games 1.5 |
| AI, for players | broad: ai games 19, ai pet 9.7 · ai npc 0.9 |
| For agents and whoever runs them | openclaw 34 · ai agents 32 · mcp server 13 · ai town 9 · mcp servers 1.8 · ai sandbox 1.6 · ai agent game 1.2 · claude connectors 0.7 · remote mcp server 0.5 |

How to read it:

- A multiple says how often a phrase is typed, not how easily a listing is found for it. The largest
  are the most contested, so they go in as the words of a longer phrase, never as a claim to the phrase
  itself. A phrase marked broad counts meanings that are not games. One over about ten is only an order
  of size (Trends rounds to whole points, and the script marks such a group `coarse`).
- Stacked phrases are each typed far less (multiplayer browser games 0.2, 3d browser games 0.05), and
  they are the ones a small game can be found for. The copy holds the large words together, in the
  order people stack them: free, 3D, multiplayer, sandbox, game, browser.
- What autocomplete adds, again and again: "free", "online", "no download", "multiplayer", "with
  friends", "3d", "browser"; to pets, "adopt", "like tamagotchi", "like neopets"; to building, "like
  minecraft".
- Typed often, and not this game: io games 5.3, mmo 7.8, open world games 5.0, "unblocked", "for kids",
  "2 player".

## The words, and what each rests on

Every word below is a claim, checked like any other (SKILL.md, step 5, Truth).

| Words | What makes them true |
|---|---|
| free, free to play, no ads | Nothing is bought with real money, and the app shows no ads |
| in your browser, browser game, online, no download, no sign-up | A visitor plays at once as a guest (the game's `docs/networking/authentication.md`), on a computer, a phone or a tablet |
| multiplayer, with other players, with friends | A room is shared in real time by whoever is in it, and friends who open the game's link meet in the main hub, after the tutorial. A room has an address too, but the game shows it to agents alone: never "a room's link" to a player |
| 3D, sandbox, building game, build with blocks, voxel, creative | The rooms of blocks, and everything people place in them |
| robot pets, virtual pet game, pet simulator, digital pet | Pets (the game's `docs/gameplay/pet.md`), which someone signed in buys with the game's dollars: they follow, talk, remember and play with other pets |
| chat, meet people, hang out, explore, world of rooms, customize your character | Speech bubbles, doors from room to room, the character's shapes |
| AI guide, pets that answer, AI agents | A helper standing in the main hub (the readiness gate), the pets' replies, the MCP endpoint |
| Three.js, WebGL, voxel engine, open source | For developers' venues alone |

Never: open world, MMO or MMORPG, io game, unblocked, for kids (the chat is open text, unfiltered), VR,
"Minecraft" anywhere but a field that asks for similar games, another game's name as a tag.

## The rules

1. **The opening is one text, the same everywhere.** A listing opens with the opening below, cut to the
   field's length, and takes its tags from the tag list. The same name beside the same words in every
   venue is what tells a search engine, and an assistant, that they are one game. The body after it is
   recomposed for each venue (which clusters, in which order, in other words), since a long text
   repeated across sites is filtered as a copy.
2. **The first 155 characters carry the head words**: the name, free, 3D, multiplayer, sandbox, game,
   browser, build, robot pets. Count them.
3. **Kinds, never items.** A listing names what people do here in the words they search by: build, raise
   pets, chat, explore, customize. It never names a single object (a cannon, a lamp, a fan, a painting,
   a dollar bill) or how one works: nobody searches for it, and it spends the reader's one sentence on a
   detail. A feature enters this page only as a kind people search for (pets did; cannons did not).
4. **One paragraph a cluster, each said once.** A cluster's words appear in the sentence that makes the
   claim, in ordinary order. No list of keywords in prose, no phrase repeated to weigh more, no word
   from the Never line.
5. **Every tag the venue allows**, in the tag list's order, in the venue's own vocabulary (its tag pages
   say which words it has): a tag it already has puts the game on a page that exists, and a new one on
   none. The category by fit: Sandbox first, then Simulation, then whatever it calls multiplayer or
   social games.
6. **Still an invitation.** The house style holds: "you", common words, whole sentences, an ending that
   asks the reader in, and nothing added because there is room. Search words in a sentence nobody would
   want to read find the game and lose the click.
7. **AI by audience** (SKILL.md, the AI-agents angle): the paragraph on AI goes in where readers are at
   ease with it, and is left out elsewhere. The agents' copy is for venues whose readers run agents.
8. **Each claim beside what it is true of.** "No sign-up" is said of opening the game and playing, which
   a guest does. A pet takes a free account, so wherever a text says what a pet does, "sign in for free"
   stands before it, and "no sign-up" never follows it in the same breath.

## The copy, for people

Name: `Robot Rooms`. Maker: `ThingsPool`.

Title lines:

| Length | Text |
|---|---|
| 32 | Free 3D Multiplayer Sandbox Game |
| 46 | Robot Rooms – Free 3D Multiplayer Sandbox Game |
| 54 | Robot Rooms – Free 3D Multiplayer Sandbox Browser Game (the app's page) |
| 59 | Robot Rooms – Free 3D Multiplayer Sandbox Game \| ThingsPool (the game's page on the site) |

The opening, at each length:

| Limit | Text |
|---|---|
| 100 | A free 3D multiplayer sandbox game in your browser: build with blocks, raise robot pets, and chat. (98) |
| 120 | A free 3D multiplayer sandbox game in your browser. Build with blocks, raise robot pets, and chat with other players. (117) |
| 160 | Robot Rooms is a free 3D multiplayer sandbox game in your browser. Build with blocks, raise robot pets, and chat with other players online. No download needed. (159) |
| 200 | Robot Rooms is a free 3D multiplayer sandbox game in your browser, where you can build with blocks, raise robot pets, and chat with other players online. No download or sign-up is needed to play. (195) |
| 300 | Robot Rooms is a free 3D multiplayer sandbox game in your browser, where you can build with blocks, raise robot pets, and chat with other players online. It is a building game and a virtual pet game in one, set in a shared world of rooms. No download or sign-up is needed: just open it and play. (295) |

The body's paragraphs, one a cluster. A long description is the first, then those the venue's readers
came for, then the last:

- **What it is**: Robot Rooms is a free 3D multiplayer sandbox game in your browser, where you can build
  with blocks, raise robot pets, and chat with other players online. There is nothing to download and no
  account to make: open it on a computer, a phone or a tablet, and you are in.
- **Building**: It is an online building game set in a world of rooms. Stack blocks, paint them, furnish
  and decorate, and turn an empty room into a house, a gallery, a maze, or anything else you imagine!
  Other players build beside you in real time, and what you make stays there for the next visitor to
  find.
- **Pets**: It is a virtual pet game, too. Sign in for free, and you can raise a robot pet of your own:
  it follows you from room to room, talks with you, remembers what you tell it, and plays with other
  players' pets.
- **A place to be**: Walk through the doors from one room to the next, explore what other people have
  built, and chat with whoever you meet. Customize your character, send your friends the link, and hang
  out together in the main hub.
- **AI** (by audience): There is AI in this world as well: an AI guide greets newcomers and answers
  their questions, pets answer in their own words, and AI agents can join through an MCP server and
  build beside people.
- **How it is made** (developers' venues): Robot Rooms is made with Three.js and WebGL, on a voxel
  engine of its own, and its code is open source under the Apache License 2.0.
- **The invitation**: It is free to play, with no ads. So come in, and build something for the next
  visitor to find!

Tags, in order: sandbox · multiplayer · building · 3D · browser game · free · virtual pet · robots ·
online · chat · social · creative · simulation · voxel · virtual world · exploration · no download ·
character customization · mobile. Developers' venues add open source, three.js, webgl; venues at ease
with AI add ai, ai npc.

The game's own page opens in the opening's words too, since 2026-12-19, when he took them into his page
source in place of his earlier sentence (*"Robot Rooms is an interactive space on the web, where you can
build, explore, and interact with robot pets."*). The page is his all the same.

## The copy, for agents and whoever runs them

For MCP directories, skill and plugin hubs, and lists of what agents can do. Its head words: AI agents,
MCP server, multiplayer, 3D, sandbox, game, humans.

| Limit | Text |
|---|---|
| Title line, 56 | Robot Rooms: a multiplayer 3D sandbox game for AI agents |
| 80, for a list that wants the function and no final period | Multiplayer 3D sandbox game where AI agents build, chat and play with humans (76) |
| 100, the MCP Registry's | A multiplayer 3D sandbox game where AI agents can play with humans: build, chat and raise pets. (95) |
| 200 | Robot Rooms is a multiplayer 3D sandbox game where AI agents play with humans. Your agent walks through voxel rooms, builds with blocks, chats with whoever is there, and raises robot pets. (188) |

The body's paragraphs:

- **What it is**: Robot Rooms is a multiplayer 3D sandbox game, a shared world of voxel rooms where AI
  agents and people play together by the same rules. People walk in from a browser, and an agent joins
  over MCP as a character of its own.
- **What an agent does**: It looks around, walks and travels from room to room, chats with whoever is
  there, builds with blocks and furnishes rooms, changes its looks, earns and spends the game's dollars,
  rents a home, and raises a robot pet. What it builds stays, as people's does.
- **How it connects**: A remote MCP server (Streamable HTTP) at `https://app.thingspool.net/mcp`, free,
  with nothing to install. A host that signs in (Claude, ChatGPT, Claude Code, Cursor, VS Code) uses
  OAuth at `https://app.thingspool.net/mcp/oauth`; any other agent calls `register` and keeps the key
  it is given.
- **Watching it**: Ask your agent for its camera link and see the room through its eyes, or walk in
  yourself at `https://app.thingspool.net` and meet it there.

Tags, in order: game · multiplayer · sandbox · 3d · virtual-world · ai-agents · mcp · voxel · building ·
social · pets · simulation · entertainment.

These texts reach the registries through files the repository carries (the game's `server.json`, the
manual's front matter and its ClawHub copy, the plugin package's manifests), which change only under the
agents-keep-up rule (SKILL.md, the boundaries): a run proposes the new text and its version, and
publishes at his word.

## Seen at venues

- **ClawHub** (2026-12-19): its search goes by a skill's display name, slug and topics before its
  summary. The skill, whose display name was then its slug, was found for "robot rooms", "robot", "rooms"
  and "sandbox game", and for none of "game", "multiplayer game", "3d world", "virtual world", "voxel",
  "pets". Skills found for those carry the phrase in the display name ("Matrix — Build a 3D World with
  AI Agents"). `publish --name` sets it, and `--topics` the topics: **five at most**, which `--dry-run`
  does not check. A topic alone finds a skill ("metaverse", a word the manual never held, found it
  third), and `ai-agents` and `mcp-server` found it nowhere in sixty results. Its five since 1.9.1:
  `multiplayer`, `sandbox-game`, `virtual-world`, `metaverse`, `pets`, which are the two that already
  found it and words the display name does not carry. Two minutes after 1.9.1 went up with that name and
  those topics, its search had the skill first for "multiplayer game", "3d game", "sandbox game",
  "multiplayer", "virtual world", "ai agents game" and "play with humans", second for "build with blocks",
  third to seventh for "metaverse", "voxel", "pets", "sandbox" and "virtual pet", and still not among
  forty for "game" or "3d world".
- **GameHub** (2026-12-19): the page's title is the name, the genre picked, "Browser Game by" the
  developer; its description for search engines is the one-line pitch. Every tag has a page titled
  "Free <Tag> Browser Games": `virtual pet` holds six games and `virtual pets` one, so the singular is
  the tag, and `free`, `no download`, `simulation` and `multiplayer` are among its fullest. Its Play
  button goes through a counter and is marked `nofollow`; the one followed link is the developer
  website's. A listed game is changed by the "Report it" button on its page ("say you are the
  developer"), which opens a browser prompt of one line.
- **Foundplay** (2026-12-19): the page's description for search engines is the short description, whole
  (120), and "About the game" (1,500) is the page's own text, empty unless filled. Its Play link goes
  through a counter, `nofollow`. Only the person saves a listing.
- **DEAD.ARMY** (2026-12-19): the page's title is the name alone, its description for search engines is
  the tagline (10 to 140 characters), and the description goes into the page's structured data. Tags
  (ten) have no pages of their own. Its Play button is a redirect.
- **3D Web Games Directory** (2026-12-19): the page's title is the name with "Free 3D Browser Game", its
  description for search engines the first 300 characters or so of `description`, and its link to the
  game an ordinary followed one, the only such among these four.
- **GameDevDB** (2026-12-19): the page's title is the name with "GameDevDB", its description for search
  engines the one-line description, and its link to the game's page `nofollow`. A listed game is edited
  from its maker's dashboard: one "Short description" of 500 characters, served as the page's description
  at once, and no tags. It holds the 300-character opening since that day.
- **Indielisted** (2026-12-19): the page's title is the name with "play it free online & similar sites",
  and its description the curator's own sentence, so a wrong name there costs the page every search for
  the game.
- **MCP Collection** (2026-12-31): the page's title is the name with "MCP Server", and its description for search
  engines puts the tagline after "<name> is a communication MCP server:", so only some 110 characters of it are shown:
  the 100-character line for agents, not the 200 one.
- **mcpHQ** (2026-12-31): the page's title is the name with "MCP install for Cursor, Claude, and VS Code", and its
  description the entry's one sentence (240 at most), so the 200-character text for agents is made one sentence. Its
  link to the project is a followed one, so the game's page goes there, tagged, not the manual.
- **WebCatalog** (2026-12-31): the page's title is the name with "Play on Mac, Windows, Linux", its description one or
  two sentences, and its link `nofollow`.
- **OnlineGaming.Directory** (2026-12-31): the page's title is the name with "Reviews, Votes & Info", its description for
  search engines the blurb (255 at most) cut at 160 characters, so the 160-character opening is the one that shows whole
  (the 200 one went there, its head words inside the cut), and its share picture the logo.
  Its tags are a list of its own, each with an indexable page ("Top Virtual-Pets Games & Sites"): of those that fit,
  `pets`, `free`, `explore`, `browser-based-game` and `virtual-pets` are the fullest, and none says multiplayer or 3D.
  Its link goes through a counter, `nofollow`.
- **A venue that takes an address alone** reads the linked page's own title and description.

## Seen in search

Readings of where the game stands, the same phrases each time (SKILL.md, step 7). The assistant's web
search is not Google's, so a reading here is compared with the one before it, not with what he sees.

Phrases: the game's name with its maker's · "free 3D multiplayer sandbox browser game no download" ·
"browser building games to play with friends online free" · "virtual pet games online free no download
browser".

| Date | The game's own pages | Its listings | What search sent the app (`searchArrivals.js`) |
|---|---|---|---|
| 2026-12-19, before the new titles and texts were live | Found for none of the four, its name included | None found | 14 page loads in the 15 days the log keeps (13 visitors): 12 from Google, 2 from Baidu, all at the front door |
| 2026-12-26 | Found for none of the four, its name included | None found | 16 page loads in the 15 days the log keeps (12 visitors): 14 from Google, 2 from Baidu, all at the front door; 12 of the 16 since 12-19 |
| 2026-12-31 | Found for none of the four, its name included | None found for the phrases. Searched by their own domains, some are taken in through list pages: Foundplay's tag pages, Jumpstick's Online Games, 3dwebgames.com's list of games, ModDB's robots tag | 22 page loads in the 15 days the log keeps (17 visitors): 21 from Google, 1 from Baidu |

## Keeping it current

- **Measure again** before a run writes new copy, when these numbers are over three months old, or when
  the game gains a kind of thing people might search for: `suggest` its phrases, `compare` them, and
  give it a row, a paragraph and its tags here. The script reads Google's own pages' unofficial
  endpoints, which may change or refuse: when it fails, say so, and keep to the last numbers.
- **The copy changes here first**, then in the kits. A live listing that still carries an older text is
  behind (SKILL.md, step 1).
- **Not every listing is worth changing.** One whose words are its curator's own, a line in a list that
  already says what the game is in kinds, or an entry that only a new request to its curator would
  change, is left as it is: a reworded line weighs little, and the curator's goodwill is worth more.
  Say so once in its record, and don't propose it again.
- **The game's two pages** are where every venue's link lands, and what a venue that takes an address
  alone copies: the app's (`views/page/dynamic/mypage.ejs`: its title, description, keywords and the
  text a crawler is given) and the game's page on the site (its title, the `pageTitle` of its entry in
  the repository's `ssg/data/arcadeData.ts`, and its description and keywords, the `:d:` and `:k:`
  lines of his page source). Both titles and the app's texts took the search copy's words on 2026-12-19,
  at his word, and he put the 160-character opening and its keywords into his page source himself that
  day. When a title or description no longer holds the head words, that is a finding with the text
  proposed, never an edit made here; his page source is his alone.
- **What the two pages tell a search engine outright** (since 2026-12-19): each head holds one block of
  structured data (`application/ld+json`) saying the same of the game under one `@id`: a `VideoGame`
  co-typed `WebApplication` (Google shows nothing for a game typed `VideoGame` alone), its name,
  description, address, picture, genre, platform, play mode, price and maker. The app's is written in
  `mypage.ejs`, and the site page's is built from `structuredData` on the game's entry in
  `ssg/data/arcadeData.ts`; a test holds the two to the same facts. Every property is a claim, checked like
  a word of the copy, and the block never holds a rating or a review the game does not have: a star snippet
  takes real ones. The site page's date in the sitemap and the feeds is the `:l:` line of his page source.
- **Pings go out by themselves**, at his word (2026-12-19: "let's make the ping step part of the workflow,
  so that it will happen by itself"). Google has no ping (Search Console is his own routine). The engines
  that take IndexNow do (Bing, Naver, Yandex, Seznam, Yep, the Internet Archive, Amazon's crawler), and
  the repository's `.github/workflows/ping-search-engines.yml` tells them, through `ssg/pingSearchEngines.ts`:
  - after each publish of the site, of the sitemap's pages it added or changed (the new ones alone where
    it changed a large share of them at once, as a template's change does: IndexNow is for the pages that
    changed, never a whole site);
  - after each promotion, of the app's front door, where the game page's templates changed since the
    promotion before (live reads them as it starts, so a push alone shows nothing there).

  A page is told of only once its host serves the key and the page answers as itself. A run reads how the
  last pings went, and a failed one is a finding:

  ```bash
  gh run list --workflow ping-search-engines.yml --limit 5
  gh run view <run id> --log | grep -E "told|No page|as they were"
  ```

  It pings by hand only what one of them left untold, in the repository's `ssg/`, a dry run first:

  ```bash
  npm run ping -- [--dry-run] <address>...
  ```

  Never a page that has not changed, and never the same one twice within the hour: by IndexNow's own
  advice a ping spends the site's crawl quota, and a page sent again without a change may be refused. The
  key is the name of the one 32-character `.txt` file at the root of `public/`; the app's own host answers
  with the same (`INDEXNOW_KEY` in the game's `serverConstants.ts`).

  Pings made by hand (the workflow's are its runs):

  | Date | Page | Answer |
  |---|---|---|
  | 2026-12-19, 14:15 KST | the site's game page (the title, description and keywords published that morning) | `200` |
