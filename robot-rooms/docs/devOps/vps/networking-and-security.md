# VPS Networking & Security

> VPS Hosting Guide: [Basic Setup](basic-setup.md) · [Deployment](deployment.md) · [Maintenance](maintenance.md) · [Firebase & Google Cloud](../firebase.md)

## Firewall rules for the VPS
Configure these in the provider's panel (`dev/private/vps.md` says where).

### Inbound rules (incoming traffic to the VPS)
| Protocol | Port | Source | Purpose |
|---|---|---|---|
| TCP (SSH) | 22 | your IP (or a small ISP CIDR) | administration |
| TCP (HTTP) | 80 | all | HTTPS redirect, Certbot challenges |
| TCP (HTTPS) | 443 | all | live and staging apps |

Block everything else. The Actions runner connects **outbound**, so restricting SSH does not affect deploys.

**Never open port 22 to all.** When your IP changes, edit the addresses its rule allows.

### Outbound rules (traffic from the VPS to the outside)
| Protocol | Port | Purpose |
|---|---|---|
| TCP | 443 | Firebase and Secret Manager, the Anthropic API (helpers), npm, Certbot, GitHub runner |
| TCP | 80 | package downloads, Certbot |
| UDP / TCP | 53 | DNS |

## Nginx setup for the VPS
From the project root, run `npm run nginx:update`. It copies the Nginx configs in `dev/config/` to the VPS, then tests and reloads Nginx (a reload, not a restart, so live connections survive). **No deployment workflow does this**, so a config change reaches the server only when someone runs it.
- Requests to `/mcp/<key>` stay out of the access log (the `$loggable` map in `nginx_conf.txt`), since an agent's key may be the address's last part: any `access_log` added needs `if=$loggable`.
- Requests to `/socket.io/` that aren't WebSocket handshakes are refused by Nginx (the `$is_refused_by_sockets` map in `nginx_default.txt`): a build without the fix in `SocketsServer`, a rollback's included, crashes on refusing one itself. While it stands, browsers can't fall back to Socket.IO's polling.
- Nginx's per-IP `limit_req` covers `/mcp` too, so raising the app's own agent limit (`RateLimitUtil`) alone gains nothing.

## DNS/SSL setup for the VPS
1. DNS A records: `app.thingspool.net` and `staging.thingspool.net` both point to the server's address.
2. Issue certificates:
```
ssh -F dev/private/ssh_config vps "certbot --nginx -d app.thingspool.net"
ssh -F dev/private/ssh_config vps "certbot --nginx -d staging.thingspool.net"
```
If this fails because the Nginx config references certificates that do not exist yet, create placeholder certificates first and then rerun the commands above:
```
ssh -F dev/private/ssh_config vps "systemctl stop nginx && certbot certonly --standalone -d app.thingspool.net && systemctl start nginx"
ssh -F dev/private/ssh_config vps "systemctl stop nginx && certbot certonly --standalone -d staging.thingspool.net && systemctl start nginx"
```
3. Check renewal with `ssh -F dev/private/ssh_config vps "certbot renew --dry-run -v 2>&1"`. If it hangs, stop it and run `pkill -f certbot`.

## Firebase Admin SDK Credentials setup for the VPS
1. The service account `firebase-adminsdk-fbsvc@thingspool.iam.gserviceaccount.com` must hold only the runtime roles in [firebase.md](../firebase.md#iam-roles).
2. Firebase Console → Project settings → Service accounts → **Generate new private key**. Save the file as `service-account-key.json`.
3. Upload it:
```
scp -F dev/private/ssh_config ./service-account-key.json vps:/root/service-account-key.json
ssh -F dev/private/ssh_config vps "chmod 600 /root/service-account-key.json"
```
