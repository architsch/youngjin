---
name: vps-maintenance
description: Audit and maintain the VPS that hosts the live and staging servers — OS patch level, pending reboots, disk and log growth, TLS certificate expiry, SSH and fail2ban posture, Node.js/PM2 runtime drift, and service health, plus the low frame rates players' pages report — reporting findings by severity and applying only the non-disruptive fixes. Use when asked to check on the server, run VPS maintenance, look at disk space or certificates, verify the machine is patched and secure, investigate whether the VPS itself explains a deployment problem, or find where the game runs too slowly for its players.
---

# VPS Maintenance

One machine runs **both** the live server and the staging server, plus Nginx and the self-hosted
GitHub Actions runner. That is the single most important fact about this skill: there is no
maintenance window here that does not touch production. Anything that restarts a service, changes an
installed package, or boots the machine takes `app.thingspool.net` down with it for as long as it
lasts.

So the work is split by blast radius, and the split is enforced by the tool rather than by
intention.

Paths and commands here are from `robot-rooms/`, the game's project folder (`cd robot-rooms` first),
except those of `public/`, `.claude/`, `.github/`, the root `CLAUDE.md` and `README.md` and the license
files, which are at the repository's root.

**This repository is public.** The server's address, its provider and the ways into it are in
`dev/private/`, gitignored and on this machine alone: read `dev/private/vps.md` before Step 1, and
write nothing of it in a committed file, a commit message or anything else that is published.

## The tool

```
node dev/scripts/vps/maintenance.js audit   [--refresh]
node dev/scripts/vps/maintenance.js reclaim [--dry-run|--apply]
node dev/scripts/vps/maintenance.js upgrade [--dry-run|--apply]
```

Every verb prints JSON. `audit` gathers everything in **one SSH round trip** from a fixed command
set, none of which writes; `--refresh` additionally updates the apt package index, which is why it
is opt-in. `reclaim` and `upgrade` do nothing without `--apply` — a flagless invocation is a
dry run, not an accident waiting to happen.

**Do not reach for a bare `ssh` to answer a question this script already answers.** The
script's command set is fixed and reviewable; an ad-hoc root shell on this machine is neither, and
it is a root shell on production. Use SSH directly only for the investigation a finding sends you
on — reading a specific log, checking one config file — never as the general way to look around, and
only as `ssh -F dev/private/ssh_config vps …`, which asks the user first: never through
`dev/scripts/vps/ssh.js`, which is for the dev scripts' own fixed commands.

## Step 1 — Audit

```
node dev/scripts/vps/maintenance.js audit
```

It exits non-zero when there is a critical finding, so a caller that only reads the status code
does not mistake a broken machine for a healthy one.

Read `findings` first — each carries what is wrong, why it matters, and the action that addresses
it — then go to the raw sections for the numbers behind any finding you intend to act on. The
sections are worth knowing individually:

| Section | What it settles |
|---|---|
| `os` | Patch backlog, pending reboot, services still running a library an update replaced (`replacedLibraries`), and whether `unattended-upgrades` is *actually* running |
| `disk` | Root and `/boot` usage, journal size, PM2 log backlog, apt cache, `rc`-state packages |
| `certs` / `certTimer` | Let's Encrypt expiry per domain, and whether a renewal timer exists at all |
| `security` | sshd's effective config, and where it differs from `dev/private/sshd.conf`, the copy it is judged by, fail2ban jails, failed SSH logins, listening ports |
| `runtime` | Node.js version against `.nvmrc`, duplicate interpreters, the Actions runner's frozen `PATH`, PM2 per-process status/restarts/memory |
| `services` | nginx, ssh, fail2ban, pm2-root — active *and* enabled |
| `nginxConfig` | Whether each config on the machine still matches its copy in `dev/config/`; the main config (`nginx.conf`) holds the map that keeps `/mcp/<key>` addresses, agents' keys among them, out of the access log, so a `differs` there may mean keys are being logged |
| `ipRegions` | Age and size of the database by which the servers tell what country and city a visit comes from (`null` when missing). `update-ip-regions.yml` fetches a new edition every month |
| `health` | Public `/health` for live and staging, including the commit each is serving |

A finding on `ipRegions` is mended by running its workflow again (`gh workflow run update-ip-regions.yml`), once its
last run's log has said why it failed: it restarts nothing. Never copy a file to the machine by hand. The file (about
125 MB) counts toward the disk alone: no server loads it, since either would pass its PM2 memory ceiling with it.

Three of the other sections mislead if read naively, and the audit is built around exactly that:

- **`unattended-upgrades` fails silently.** systemd reports the unit active on a machine that has
  not taken a patch in years, because the visible unit is a shutdown hook rather than the upgrade
  run. Never conclude "patching is fine" from a service state. The evidence is the length of the
  upgradable list, `APT::Periodic::Unattended-Upgrade` reading `"1"`, and the `apt-daily-upgrade`
  timer having a next run time — all three of which the audit reports.
- **PM2 restart counts are cumulative since the process was created**, and a deploy, a promote or a
  rollback creates it anew (`pm2 delete`, then `pm2 start`), so a count runs from the last of those
  and holds only the restart workflows' runs and PM2's own restarts. The finding is reported as
  `info`. What makes a restart count interesting is a *rise that no run of a restart workflow
  explains*, or a non-zero `unstableRestarts`, which means the process died again within seconds of
  coming up — a crash loop, and always critical.
- **A certificate with fewer than 30 days left is already a failure.** Certbot renews at 30 days,
  so a smaller number means at least one renewal attempt has already failed — usually because port
  80 was blocked or Nginx was down during the challenge. Do not wait for it to approach zero.

The audit only reports a **pending reboot**; it will never perform one. See Boundaries.

## Step 2 — Act on what is safe

```
node dev/scripts/vps/maintenance.js reclaim --dry-run   # what it would free
node dev/scripts/vps/maintenance.js reclaim --apply     # free it
```

`reclaim` is confined to things that regrow on their own and that nothing depends on: vacuuming the
journal to its intended ceiling, dropping the apt package cache, compressing already-rotated PM2
logs, and purging config files belonging to packages that were removed long ago. **It restarts
nothing and changes no installed package**, which is what makes it the one mutation appropriate to
run without a human weighing it first.

Run the dry run and quote the numbers before applying. If it would free trivially little, say so
and skip it — a maintenance report whose only content is "cleaned 4MB" is noise.

## Step 3 — Package upgrades, deliberately

```
node dev/scripts/vps/maintenance.js upgrade --dry-run
```

**Read the plan before applying it.** Expect installs and zero removals; a removal in that list is a
reason to stop and ask, not a step to approve. The apply path uses the config-preserving dpkg
options, because without them an upgrade may replace a customised config file — and for
`sshd_config` or either Nginx config that is how routine maintenance becomes an outage, or a leak of
agents' keys into the access log.

The verb is `upgrade`, never `full-upgrade`. Plain upgrade never installs a *new* package, so a new
kernel is held back and reported rather than pulled in. That is intended: pulling in a kernel
commits the machine to a reboot, and reboots here are a human decision.

Applying an upgrade needs the user's approval every time. Ask for it with the dry-run plan in hand,
not before.

## Step 4 — Frame rates players saw

The machine can be healthy while the game runs badly on people's devices, and nothing on the server
shows that but what their pages tell it. A page reports when its frame rate stays too low through a
whole window, never while a room loads, for a while after it appears, after the page comes back into
view, or across a pause in frames
([docs/graphics/frame_rate.md](../../../robot-rooms/docs/graphics/frame_rate.md#low-frame-rate-reports)),
so a report is a game running slowly, not one loading:

```
node dev/scripts/playtest/serverMonitor.js frames --app live
node dev/scripts/playtest/serverMonitor.js frames --app staging
```

Read `groups` (by build, then device), `rooms` and `days`, and look for what points at the game:

- **Several users slow in one room**: its content costs too much to draw. Name the room, with its
  `drawCalls` and `triangles` against other rooms'.
- **A build with more reports, or lower frame rates, than the one before it**, on the same devices: a
  regression it brought.
- **One kind of device slow everywhere.** `busyMs` near a whole frame means the page's own work holds
  frames back (the CPU side of the game); far under it, with the resolution at its lowest, the GPU
  side.

Set aside what says nothing of the game, and say how much of it there was rather than dropping it:

- `setAside.automated`, pages a script drives (playtests, the e2e suite), and
  `setAside.softwareRenderer`, browsers drawing without a GPU: report the real users among the
  latter as having lost their GPU, which is theirs to fix (`chrome://gpu`).
- One user's reports alone, unplugged (`charging: false`, a low `batteryPercent`) or with `busyMs`
  far under a frame: power saving or heat on their device, not the game. The maker's own devices
  report too, as `admin`.

A finding here is a lead to a room or a build, not a fix. Report it with its evidence, and leave the
change to a session that works on the game.

## Step 5 — The actions the workflows are built from

Every workflow in `.github/workflows` is put together from ready-made actions (`actions/checkout`,
`actions/setup-node` and others), each named at a major version, and those fall behind as packages
do. Nothing fails when they do: a run only says so, in a notice at its end. The runner on this
machine is the other half, since a newer action can ask for a newer runner; it updates itself, and
each run's log says what it is at.

```
gh run list --limit 15
gh run view <run id> --log | grep -E "##\[warning\]|Current runner version"
grep -n "uses:" ../.github/workflows/*.yml
gh api repos/actions/checkout/releases/latest --jq .tag_name    # and so for each action named
```

Read the latest run of each workflow, and compare every `uses:` line with its action's latest
release. Where one is a major version or more behind:

- **Read before changing.** The release notes of each major in between say what it changed in what
  the action does or asks for: a runner version, an input, a default.
- **Change the `uses:` lines alone**, in the working tree, for the user's commit.
  `ping-search-engines.yml` leans on its checkout being sparse and without file contents, and on its
  later `git fetch` of an earlier commit: both still have to work.
- **No workflow can be tried from here.** A push tries the site's publish, the staging deploy and the
  e2e run; a promotion, a rollback and a restart are the user's alone to start. The report says which
  changed workflow the next push proves, and which only its own next run.

## Boundaries

- **Never reboot the machine, and never propose doing so as part of an automated run.** The script
  has no reboot verb. A pending reboot is reported and left pending. When one is genuinely needed,
  hand the user
  [docs/devOps/vps/maintenance.md](../../../robot-rooms/docs/devOps/vps/maintenance.md#applying-a-kernel-update),
  which covers the parts that are easy to lose: `pm2 save` first, because the boot unit resurrects
  the *saved* process list rather than what is currently running, and confirming a fallback kernel
  is still installed.
- **Never restart nginx, ssh, or a PM2 app to "see if that fixes it."** Both servers are behind
  those processes. A restart is a considered act with the user's approval, taken because a finding
  called for it.
- **Never edit files on the VPS by hand.** Nginx config is deployed from this repository
  (`npm run nginx:update`); application code arrives through the deployment workflow. A hand-edit
  on the box is overwritten by the next deployment and lost without trace. No workflow ships the
  Nginx config, which is why `nginxConfig` compares it — but that command reloads production Nginx,
  so a `differs` finding is reported for the user to run, never run here.
- **The Node.js upgrade procedure is not this skill's to run.** If the audit reports a version
  mismatch, report it and point at
  [the documented procedure](../../../robot-rooms/docs/devOps/vps/maintenance.md#how-to-upgrade-the-nodejs-version)
  — the ordering there (VPS first, push second) exists because getting it backwards fails the
  deployment and silently skips the e2e suite along with it.
- Log *reading* for application errors belongs to `serverMonitor.js` and the `staging-playtest`
  skill, which already classify this server's background noise. Do not re-derive that here. The
  frame rates of Step 4 are the exception, read through the same script.

## Reporting

Lead with severity, and separate the machine's condition from what you changed:

1. **Critical** — anything in `findings` at that level, each with the evidence from its section.
2. **Needs a human decision** — pending reboot, package upgrades, a Node.js mismatch. State what it
   is, what it would cost, and the documented procedure. Do not perform them.
3. **Applied** — what `reclaim` actually did, with before/after numbers.
4. **Healthy** — the checks that passed, briefly. Certificate days remaining, service states, both
   `/health` results and the commit each server reports, since a live and staging on different
   commits is a fact worth surfacing even when nothing is wrong.
5. **Frame rates** — what Step 4 found: each pattern that points at the game, with its room, build,
   devices and GPUs, then what was set aside and why. Say plainly when no page reported.
6. **Workflow actions** — what Step 5 found: each action that was behind, what changed in the working
   tree, and what proves each changed workflow. Say plainly when none was behind.

Quote `checkedAt` and note that `audit` did not refresh the package index unless `--refresh` was
passed — an upgradable list read from a stale index is a stale list.
