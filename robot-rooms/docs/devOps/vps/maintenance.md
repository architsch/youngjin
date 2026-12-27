# VPS Maintenance

> VPS Hosting Guide: [Basic Setup](basic-setup.md) · [Networking & Security](networking-and-security.md) · [Deployment](deployment.md)

## Closing the game while you work
Two debug commands close the game to everyone but admins and open it again, on the server they are typed on, live or staging. As an admin in a multiplayer room there, send `:debug` as a chat line, then type in the panel's command field:
```
shutdown on
shutdown off
```
- Everyone else is sent to a page saying that the game will be back soon, which takes them back at `shutdown off` (see [user_state_management.md](../../networking/user_state_management.md#closing-the-game-for-maintenance)).
- **The game stays closed through restarts, reboots and deploys**, so open it once the work is done. Until then, admins see "Shutdown is on" under the top bar.
- An admin whose browser holds no session signs in at `/api/user/login_google` on that server, since the page offers no way in.
- While staging is closed, the E2E suite fails after a deploy: its guest is turned away as anyone is.

## How to upgrade the Node.js version
`.nvmrc` is the source of truth: CI reads it, and every deploy checks the VPS runtime against it. The VPS is upgraded by hand. **The PM2 daemon launches apps with the `node` it started with**, so installing a new Node.js does nothing until `pm2 update` respawns the daemon.

1. In the repo, update `.nvmrc`, `engines.node` and `@types/node`. Switch your machine over ([below](#switching-your-own-machine-over)) and reinstall the global CLIs ([below](#global-clis-do-not-survive-a-nodejs-switch)).
2. On the VPS (replace `24` with the new major):
```
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y nodejs
node -v && which -a node      # must be the new version, and the only node
pm2 update
pm2 status && pm2 jlist | grep -o '"node_version":"[^"]*"'
```
3. Check the runner's PATH ([below](#the-self-hosted-runner-and-nodejs)).
4. **Push last**: `npm run beforeCommit`, then commit and push. A push made before the VPS upgrade fails the deploy's "Verify runtime Node.js version" step, and e2e is skipped.

### Switching your own machine over
```
nvm install && nvm use && nvm alias default 24 && node -v
```
`nvm alias default` is required, because the pre-commit check runs in new shells. Editors capture the environment at launch, so **fully quit and restart the editor** (reloading the window is not enough).

### Global CLIs do not survive a Node.js switch
nvm keeps a separate global prefix per version, so `firebase` and `pm2` disappear from `PATH` after a switch. `npm run dev` runs under `concurrently -k`, so one missing CLI kills the whole command during startup. Fix:
```
npm install -g firebase-tools pm2
command -v firebase pm2
```
Removing nvm from the VPS strands global packages the same way.

### Keep a single Node.js on the VPS
Only the NodeSource system Node.js may exist, and `which -a node` must list one path. nvm loads from the shell profile, which systemd and the runner never read, so interactive shells and automation silently disagree about the version. To remove nvm: note its global packages, delete its directory and profile lines, open a new shell, reinstall the packages (especially PM2) with the system npm, and run `pm2 update`.

### The self-hosted runner and Node.js
The runner passes the `PATH` stored in its `.path` and `.env` files, captured when `config.sh` ran. Neither file should contain a versioned Node.js directory:
```
cat /root/actions-runner/.path /root/actions-runner/.env
cd /root/actions-runner && ./svc.sh stop && ./svc.sh start   # after editing
```
The runner's bundled Node.js (under `externals`, used for JS actions) updates with the runner and is independent of `.nvmrc`.

## Keeping the OS patched
`unattended-upgrades` applies security updates (see [basic-setup.md](basic-setup.md#5-enable-automatic-security-updates)). **It fails silently**: without the schedule file nothing ever installs, while `systemctl` still reports the service as active (that unit is only a shutdown hook).

### Verifying that automatic updates actually run
Judge by the outcome:
```
apt-get update && apt list --upgradable        # a long list means it is not running
apt-config dump | grep APT::Periodic           # Unattended-Upgrade "1"
systemctl list-timers | grep apt-daily-upgrade # has a next run
```
- `Could not figure out development release` means `distro-info-data` needs installing.
- Only the security pocket is enabled by default, so some non-security packages remain pending.

Manual catch-up (always keep existing configs):
```
apt-get update
apt-get -y -o Dpkg::Options::=--force-confold -o Dpkg::Options::=--force-confdef upgrade
apt-get -y --purge autoremove
```

### Applying a kernel update
**Human-only, never automated.** `/var/run/reboot-required` marks a pending reboot. New kernels need `full-upgrade`, so preview it first and expect zero removals:
```
apt-get -s full-upgrade | grep -E '^(Inst|Remv)'
apt-get -y -o Dpkg::Options::=--force-confold -o Dpkg::Options::=--force-confdef full-upgrade
pm2 save && systemctl is-enabled pm2-root   # PM2 resurrects only the saved list
ls /boot/vmlinuz-* && dpkg --audit          # fallback kernel present, nothing half-installed
```
The provider's panel is only a power switch: no console reaches the boot menu. So the new kernel boots once, and the old one stays the default (entry ids from `grep menuentry /boot/grub/grub.cfg`):
```
sed -i 's/^GRUB_DEFAULT=0$/GRUB_DEFAULT=saved/' /etc/default/grub && update-grub
grub-set-default 'gnulinux-advanced-<uuid>>gnulinux-<old>-generic-advanced-<uuid>'
grub-reboot 'gnulinux-advanced-<uuid>>gnulinux-<new>-generic-advanced-<uuid>'
grub-editenv list                           # saved_entry = old, next_entry = new
systemctl reboot
```
- The reboot takes live and staging down together, so it waits for a moment when nobody is connected: `ss -Htn state established "( sport = :3000 )"` (`:3001` for staging) counts browsers, while AI agents hold no socket. If none comes, [close the game](#closing-the-game-while-you-work) on both first: the pages left waiting still count there, but lose nothing by the reboot.
- If the new kernel doesn't come back, a forced power-off and then a start in that panel boot the old one.

After the reboot:
```
uname -r
pm2 status
systemctl is-active nginx ssh fail2ban pm2-root
curl -s -o /dev/null -w '%{http_code}\n' https://app.thingspool.net/health
sed -i 's/^GRUB_DEFAULT=saved$/GRUB_DEFAULT=0/' /etc/default/grub && update-grub
grub-editenv - unset saved_entry            # the newest kernel is the default again
```
- PM2 numbers the apps from 0 again and appends to the old logs of the same number, so a log reader starts from the last `Listening to port`.

## Upgrading to the next Ubuntu LTS
Free security updates end for 22.04 on 2027-05-31, and for 24.04 on 2029-05-31. The upgrade is done in place, since there is no second server and no console. Each step below leaves a way back that needs only SSH or the panel's power switch. **Human-scheduled**, at a quiet hour with the user present. Two things it relies on:
- `/etc/systemd/network/50-virtio-kernel-names.link` keeps the network card's kernel name `eth0`, and `/etc/network/interfaces` (ifupdown, from universe) configures it. A release upgrade leaves both in place.
- The upgrader switches third-party sources off (NodeSource) and may treat their packages as obsolete.

1. **Patch fully, then back up what the repository doesn't hold.** The upgrader refuses while updates are pending, kernels included: apply those first, as in [Applying a kernel update](#applying-a-kernel-update). The archive holds private keys, so keep it out of the repository.
```
ssh -F dev/private/ssh_config vps 'tar czf - /etc /var/spool/cron /root/service-account-key.json /root/.pm2/dump.pm2 /root/.pm2/module_conf.json /root/actions-runner/.runner /root/actions-runner/.credentials /root/actions-runner/.credentials_rsaparams /root/actions-runner/.env /root/actions-runner/.path' > ~/vps-backup-$(date +%F).tgz
```
2. **Safety nets**, removed in step 5:
   - A rescue unit. Two minutes after boot, if there is no default route, it brings the card up with plain `ip`, whatever its name; if nothing listens on port 22, it starts a spare sshd. Fill in its address and gateway from `/etc/network/interfaces`.
   - Keeping our configs: a package's new default lands beside ours as `.dpkg-dist`.
   - The provider's firewall must let port 1022 through, where the upgrader runs a spare sshd while it works.
```
cat > /usr/local/sbin/upgrade-rescue.sh <<'EOF'
#!/bin/sh
sleep 120
if ! ip route | grep -q '^default'; then
  IF=$(ls /sys/class/net | grep -v '^lo$' | head -1)
  ip link set "$IF" up
  ip addr add <address>/<prefix length> dev "$IF"
  ip route add default via <gateway> onlink
fi
ss -Htln '( sport = :22 )' | grep -q . || { mkdir -p /run/sshd; /usr/sbin/sshd; }
EOF
chmod +x /usr/local/sbin/upgrade-rescue.sh
printf '[Unit]\nDescription=Network and SSH rescue for a release upgrade\n[Service]\nExecStart=/usr/local/sbin/upgrade-rescue.sh\n[Install]\nWantedBy=multi-user.target\n' > /etc/systemd/system/upgrade-rescue.service
systemctl enable upgrade-rescue.service
printf 'Dpkg::Options {"--force-confdef";"--force-confold";};\n' > /etc/apt/apt.conf.d/99-release-upgrade
```
3. **Upgrade**, inside tmux so a dropped SSH session doesn't stop it. Live and staging keep serving, with brief drops while services restart.
```
tmux new -s upgrade
do-release-upgrade -f DistUpgradeViewNonInteractive
```
4. **Before rebooting.** Then boot the new kernel once and reboot when nobody is connected, as in [Applying a kernel update](#applying-a-kernel-update).
```
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -   # NodeSource back on (use .nvmrc's major)
node -v || apt-get install -y nodejs                         # PM2 cannot start without it
nginx -t && sshd -t
find /etc -name '*.dpkg-dist'                                # new defaults beside our configs: merge what matters
```
5. **After the reboot**, put the boot default back as in [Applying a kernel update](#applying-a-kernel-update), then:
```
lsb_release -d && uname -r
systemctl is-active nginx ssh fail2ban pm2-root actions.runner.architsch-youngjin.thingspool
pm2 status && certbot renew --dry-run
systemctl disable upgrade-rescue.service
rm /etc/systemd/system/upgrade-rescue.service /usr/local/sbin/upgrade-rescue.sh /etc/apt/apt.conf.d/99-release-upgrade
```
   Then `node dev/scripts/vps/maintenance.js audit --refresh` from the repository, and a push, which confirms the runner deploys.
- **No SSH after the reboot:** give the rescue unit three minutes, then force the power off and start it again in the provider's panel, which boots the old kernel. If that fails too, the provider's support or an OS reinstall is left, rebuilt with [basic-setup.md](basic-setup.md) and the backup.

## Reclaiming disk space
Log limits from [basic-setup.md](basic-setup.md#10-bound-the-logs) do not clear an existing backlog.
```
journalctl --disk-usage && du -sh /root/.pm2/logs /var/cache/apt
journalctl --vacuum-size=200M
apt-get clean
gzip -f /root/.pm2/logs/*__*.log                          # rotated logs not yet compressed
dpkg -l | awk '/^rc/ {print $2}' | xargs -r dpkg --purge  # leftover configs of removed packages
```
- Delete the logs of PM2 apps that no longer exist by name, after checking `pm2 status`.
- Tools that read log history must read `.log.gz` files as well as `.log`.

## How to clean up unused Linux kernels
A fallback for when automatic kernel cleanup was never enabled, or `/boot` is full and dpkg is broken.
1. `ssh -F dev/private/ssh_config vps`
2. `uname -r`. **Never remove the running kernel.**
3. `dpkg --list | grep linux-image`
4. Purge the other kernels marked `ii` or `iF`: `sudo apt purge <kernels...>`. If dependencies fail, use `sudo dpkg --purge --force-depends <kernels and their modules...>`.
5. `sudo apt autoremove --purge`. If it fails, do steps 6–7 first and then come back.
6. `df -h /boot` to confirm there is free space.
7. Fix broken packages with `sudo dpkg --configure -a` and `sudo apt install -f`. If the first fails, run the second first.
8. `sudo apt update && sudo apt upgrade`
9. `sudo reboot`
