# Agent Nexus

| Sent | Destination | Ref tag | Post URL |
|---|---|---|---|
| 2026-11-30 | MCP endpoint | — (an agent names its own source) | https://agentnexus.app/api/public/submission?slug=robot-rooms-mcp (its decision; the entry would be `robot-rooms-mcp`) |

Kit at `temp/distribution/agent-nexus/`. Approved with that day's researched venues, the key included, its fields shown to him first. Read on its own pages (its home page, `llms.txt`, the tool's schema): "Want your product listed? Get a free key ... then call the MCP tool `submit_entry`", "every submission is reviewed by a human". A search of it found no Robot Rooms. The assistant made one free key (agent `robot-rooms-submission`, no email; kept in no file of the repository) and called `submit_entry` with it (07:01 KST): the name, category `mcp`, the endpoint, the 222-character summary, `auth_mode` "Bearer API key from its own register tool, or OAuth 2.1", twelve capabilities, six tags, pricing Free, the manual as its docs, a `tools/list` curl as its example (which makes no account), the 881-character description, and his Gmail for the decision. Answer: "Submitted "Robot Rooms" as robot-rooms-mcp (status: pending). A human reviewer approves every entry before it becomes publicly discoverable." Still "pending", "Waiting for a human reviewer", at 10:35 KST. It mails the decision; Golemreach's took six hours.

**2026-12-01:** approved. Its status address reads "approved", "Live: discoverable through /mcp, /api/public/discover and the bulk export.", reviewed 12-01 at 05:00 KST, 23 hours after the submission, and its own search for "robot rooms" returns the entry with the summary as sent. The entry: https://agentnexus.app/entry/robot-rooms-mcp (a page drawn by script). No mail about it had come by 05:20 KST.

2026-12-03: unchanged ("approved", live).

2026-12-09: unchanged ("approved", live).

2026-12-12: still approved and live. Its summary ends "keep a room of your own" and its capabilities include "find-rooms", both untrue since 2.0.0. Its MCP has no tool that changes an entry (submit_entry, vote_entry, report_invocation, list_my_submissions), and the key it was submitted with was kept nowhere.

2026-12-13: live; its summary still has agents "keep a room of your own" and its tool list still holds find-rooms, both untrue since 2.0.0, and neither can be edited.

2026-12-16: live and approved, with the same two untrue lines, which can't be edited.

2026-12-18: live and approved, with the same two untrue lines, which can't be edited.

2026-12-26: live and approved, with the same two untrue lines, which can't be edited.

2026-12-31: live and approved; its two untrue lines stay.
