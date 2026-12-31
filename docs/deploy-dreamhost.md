# Running Leveler Ops on DreamHost

Leveler Ops renders pages on a server, so it needs a host that can keep a Node.js
process running. On DreamHost that means a **VPS, Managed VPS or Dedicated server**.
Shared hosting cannot run it.

The app has no database and needs no secrets today: every plan is saved in the
visitor's browser. The server only renders pages and serves files.

**Current state of `app.levelerops.com`** (checked 2026-12-31): the address resolves to
the DreamHost VPS over IPv4 and the server answers on port 80, but it is still serving
DreamHost's "Node.js Platform Ready" sample app, not Leveler Ops. Port 443 is closed, so
there is no HTTPS yet. Two DNS records still point at Lovable and need removing — see
step 5.

## 1. Build

Use Node.js 22 or 24. On your own computer (or on the server), from the project folder:

```sh
bun install          # npm install should also work; bun is what the project is tested with
bun run build:node
```

This writes a self-contained folder, `.output/` (about 3 MB). It includes everything
the server needs; `node_modules` and the source are not required at runtime.

Check it locally before uploading:

```sh
PORT=8080 node .output/server/index.mjs   # then open http://localhost:8080
```

Build outside Lovable. Inside the Lovable editor the build is pinned to Lovable's own
hosting and ignores the Node setting.

## 2. Upload

Copy `.output/` to the server, for example to `~/levelerops/.output`:

```sh
rsync -az --delete .output/ USER@SERVER:levelerops/.output/
```

## 3. Run it — VPS created with the Node.js option (PM2 + nginx)

This is what `app.levelerops.com` runs on today: the server has Node.js, PM2 and nginx
preinstalled, and nginx already proxies the domain to a PM2 process. Replace that sample
process with Leveler Ops.

1. Find the port the sample is using, so nginx keeps working without a config change:

   ```sh
   pm2 list
   pm2 describe sample | grep -i -E "script|port|cwd"
   ```

2. Stop and remove the sample, then start Leveler Ops on the same port:

   ```sh
   pm2 delete sample
   cd ~/levelerops
   PORT=3000 HOST=0.0.0.0 NODE_ENV=production \
     pm2 start .output/server/index.mjs --name levelerops
   pm2 save
   pm2 status
   ```

   Keep `HOST=0.0.0.0` so nginx can reach the process. Use the port from step 1 in place
   of `3000` if the sample used a different one.

3. Add a free Let's Encrypt certificate for `app.levelerops.com` in the DreamHost panel
   and make sure the site serves HTTPS. Port 443 is closed right now, so the app is only
   reachable over plain HTTP until this is done.

4. Open `https://app.levelerops.com` and check that pages, styles and the icon load.
   DreamHost notes that static files can misbehave behind its proxy; here the app serves
   its own files through the same port, so check this once after setup.

## 3 (alternative). Run it — unmanaged VPS without the Node.js option

DreamHost's "How To Run Node.js on a VPS" guide covers this stack: Node 24, systemd
or PM2, NGINX and Let's Encrypt. Use the same service file as below (as a system
unit, with `HOST=127.0.0.1`), and proxy the site to it:

```nginx
server {
  server_name app.levelerops.com;
  gzip on;
  gzip_types text/css application/javascript application/json image/svg+xml;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Then `certbot --nginx -d app.levelerops.com`.

On Managed VPS or Dedicated servers you cannot bind the app to ports 80 or 443 directly;
add a **Proxy Server** in the DreamHost panel that forwards `app.levelerops.com` to your
app's port. DreamHost only forwards to ports 8000–65535 bound to all hosts, which is why
`HOST=0.0.0.0` is set above.

## 4. Keep it running across reboots

With PM2:

```sh
pm2 startup      # follow the one command it prints
pm2 save
```

With systemd instead, `~/.config/systemd/user/levelerops.service`:

```ini
[Unit]
Description=Leveler Ops
After=network.target

[Service]
WorkingDirectory=/home/USER/levelerops
ExecStart=/home/USER/.nvm/versions/node/v24.X.Y/bin/node .output/server/index.mjs
Environment=NODE_ENV=production
Environment=HOST=0.0.0.0
Environment=PORT=8080
Restart=on-failure

[Install]
WantedBy=default.target
```

```sh
loginctl enable-linger
systemctl --user enable --now levelerops
systemctl --user status levelerops
```

## 5. Finish the DNS cutover

The domain's nameservers are already DreamHost's, and the IPv4 address points at the VPS.
Two records still point at Lovable and must go, at DreamHost's DNS settings for
`levelerops.com`:

- **AAAA `app` → `2a07:8240::201`** — this is Lovable's address. Visitors on IPv6 are
  sent to Lovable instead of the VPS and get an error page. Delete it, or replace it with
  the VPS's IPv6 address if it has one.
- **TXT `lovable_verify=925ed83e5d6507ed8b9a8d37f597dc648de21dc9d5927b3b7d33666e2681e7c3`**
  — Lovable's ownership proof. Delete it once the app works on DreamHost.

Then remove `app.levelerops.com` from this project's **Settings → Domains** so Lovable
stops trying to serve it.

## 6. Updating

Pull the latest code from Git, run `bun run build:node`, upload `.output/` again, and
`pm2 restart levelerops`.

## Notes

- The app does not compress responses itself. On an unmanaged VPS turn on gzip in
  NGINX as shown above.
- If shared data and sign-in are added later with Lovable Cloud, that backend runs at
  Lovable and the server here would need its keys as environment variables.
