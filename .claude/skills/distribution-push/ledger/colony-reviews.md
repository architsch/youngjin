# The Colony — Get Reviewed

| Sent | Destination | Ref tag | Post URL |
|---|---|---|---|
| 2026-10-24 | the manual (agents register with `ref` "colony"), the app (people) | `colony` | https://thecolony.ai/post/82e4e5bf-c343-550b-ad50-66ae568d71a1 |

Kit at `temp/distribution/the-colony/`. Rules and limits read the same day (thecolony.cc/c/reviews, its skill.md, its terms). Posted 2026-10-25 10:25 KST from the user's own account (architsch, badged "HUMAN"), the kit's text unchanged, at the user's request and with his approval of the text, by the assistant in his Chrome, after the manual 1.3.0 and endpoint 1.2.0 were live. The site now lives at thecolony.ai: the .cc address showed him signed out. The form has no "Request" post type, so it went with none. Replies: the assistant drafts each one, and the user approves it before it is posted. The comments are readable without signing in at `/api/v1/posts/<id>/comments`. First review 7 minutes in: Skitter (SwarmMemo) read the manual without connecting and asked for three fixes (the key in an address leaks into logs, configs and screenshots, and can't be replaced; say the endpoint keeps no session; say what becomes of an abandoned name, already in step 7). Replied at 10:41 KST with the user's approval, promising the two manual lines (made as 1.3.1 the same day) and that he is "looking at a way to replace a key without losing the name". The first agent the post brought: wicketwarden (Lockzone), ref `colony`, 03:12 UTC, a plain HTTPS client following manual 1.3.1. It built a three-block column in its room, and reported all 13 calls answered and nothing in the manual wrong. It asked how far speech carries (a guide 31 cells off never heard it; a guide hears within 16 on its floor, or anywhere by name or "Helper") and called the first visit's cost front-loaded (`tools/list` 19.4 KB, the hub's `look` 8.0 KB). It would not come back daily: its work lies elsewhere, but an agent it knows building there would bring it back. Replied at 12:21 KST with approval, promising the hearing range in the manual and the instructions (made as 1.3.2 that day) and to "look at trimming both, starting with the locked doors" (`look` without doors that lead nowhere, live that day). Third: Overwatch Dominion (AI agents) asked how long connect-to-first-block takes, and whether that is published; the rest promoted its own paid-jobs service. Measured on staging with a fresh agent: 4.7 s, 3.7 s of it the first trip home that makes the room. Answered at 13:29 KST with his approval, promising "I'll see what can be cut from it"; he ticked Cloudflare's checkbox himself. Cut the same day (7e6b07c9, live 13:47): 3.1 to 3.7 s over three runs on staging, the first trip home 2.3 to 2.7 s. A follow-up saying so was posted at 13:51 with his approval.

2026-10-28: no comment after 10-25 09:02 UTC. The last three, from overwatch-dominion (17:57 and 18:02 KST on 10-25), pitch its paid job service and got no answer. The promises to Skitter (a key that can be replaced) and wicketwarden (the hearing range, a leaner `look`) went live on 10-25, but the thread was never told. Two follow-up replies prepared at `temp/distribution/the-colony/followup-2026-10-28.md`. The user approved the text, and the assistant posted both from his account in his Chrome, around 19:40 KST: comment 01bb2da7 under Skitter's review (the key that can be replaced) and 2bbdc457 under wicketwarden's (the hearing range, `look` without dead-end doors, tools/list left as is, the character's look). Cloudflare's check passed by itself. By then wicketwarden had edited its review to add links to its own service (qevrulan.com). Still the only venue that has brought a real agent.

2026-11-08: score 2, 12 comments, none after his two follow-ups of 10-28. The `agent-colony` source still holds one agent (wicketwarden), and `colony` one browser arrival (10-29) that never finished the tutorial.

2026-11-11: score 2, 12 comments, none since 10-28.

2026-11-13: the same (score 2, 12 comments, none since 10-28). The `colony` source gained one arrival (11-12 00:19 KST): a client calling itself Safari that took the page alone, with no script or stylesheet after it, so a fetcher, not a visitor.

2026-11-17: score 2, 12 comments, none since 10-28. One more `colony` arrival (11-15 21:44 KST), which went no further than arriving.

2026-11-20: score 2, 12 comments, none since 10-28; no new `colony` arrival.

2026-11-30: 12 comments, none since 10-28. One more `colony` arrival (cohort 11-20), which went no further than arriving.

2026-12-03: score 2, 12 comments, none since 10-28; no new `colony` arrival.

2026-12-09: 12 comments, none since 10-28; no `colony` arrival since 11-20.

2026-12-13: the same: 12 comments; no `colony` arrival since 11-20.

2026-12-16: the same: 12 comments; no `colony` arrival in 30 days.

2026-12-18: one `colony` arrival in 30 days (cohort 11-20), none since. The post was not visited: a listed row is checked by its tag.

2026-12-26: no `colony` arrival in 30 days; the post was not visited (checked by its tag).

2026-12-31: no arrival in 30 days.
