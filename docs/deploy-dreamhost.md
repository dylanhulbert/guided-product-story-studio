# Running Leveler Ops on DreamHost

Leveler Ops renders pages on a server, so it needs a host that can keep a Node.js
process running. On DreamHost that means a **VPS, Managed VPS or Dedicated server**.
Shared hosting cannot run it.

The app has no database and needs no secrets today: every plan is saved in the
visitor's browser. The server only renders pages and serves files.

**Deployment target: `https://go.levelerops.com`** (replaces `app.levelerops.com`).

Checked on 2026-12-31: `go.levelerops.com` resolves to the DreamHost VPS
(`208.113.219.68`), plain HTTP redirects to HTTPS, and HTTPS already has a working
certificate — but the page it serves is still DreamHost's "Node.js Platform Ready"
sample app, not Leveler Ops. The only remaining step is replacing that sample process
with the build. `app.levelerops.com` no longer resolves.

**Fastest path:** a ready-to-run build is published to Lovable's Files as
`leveler-ops-dreamhost-v2.zip`. Unzip it and upload the `output` folder it contains —
that name has no leading dot, so your computer never hides it — then skip straight to
step 3.

## 1. Build

Skip this step if you downloaded `leveler-ops-dreamhost-v2.zip` — it already contains
the finished `output/` folder.

Use Node.js 22 or 24. On your own computer (or on the server), from the project folder:

```sh
bun install          # npm install should also work; bun is what the project is tested with
bun run build:node
```

This writes a self-contained folder, `.output/` (about 3 MB). It includes everything
the server needs; `node_modules` and the source are not required at runtime.

Rename it to `output/` before uploading. A name starting with a dot is hidden by
Finder and File Explorer, which makes the folder look like it is missing.

Check it locally before uploading:

```sh
PORT=8080 node .output/server/index.mjs   # then open http://localhost:8080
```

Build outside Lovable. Inside the Lovable editor the build is pinned to Lovable's own
hosting and ignores the Node setting.

## 2. Upload

Copy the `output/` folder to the server, for example to `~/levelerops/output`:

```sh
rsync -az --delete output/ USER@SERVER:levelerops/output/
```

## 3. Run it — VPS created with the Node.js option (PM2 + nginx)

The VPS previously checked for `app.levelerops.com` has Node.js, PM2 and nginx
preinstalled. If reusing that VPS, configure `go.levelerops.com` to proxy to the
Leveler Ops process and replace the sample process below.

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
     pm2 start output/server/index.mjs --name levelerops
   pm2 save
   pm2 status
   ```

   Keep `HOST=0.0.0.0` so nginx can reach the process. Use the port from step 1 in place
   of `3000` if the sample used a different one.

3. Add a free Let's Encrypt certificate for `go.levelerops.com` in the DreamHost panel
   and make sure the new address serves HTTPS. The previous address had no HTTPS
   when checked; the new address needs its own certificate.

4. Open `https://go.levelerops.com` and check that pages, styles and the icon load.
   DreamHost notes that static files can misbehave behind its proxy; here the app serves
   its own files through the same port, so check this once after setup.

## 3 (alternative). Run it — unmanaged VPS without the Node.js option

DreamHost's "How To Run Node.js on a VPS" guide covers this stack: Node 24, systemd
or PM2, NGINX and Let's Encrypt. Use the same service file as below (as a system
unit, with `HOST=127.0.0.1`), and proxy the site to it:

```nginx
server {
  server_name go.levelerops.com;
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

Then `certbot --nginx -d go.levelerops.com`.

On Managed VPS or Dedicated servers you cannot bind the app to ports 80 or 443 directly;
add a **Proxy Server** in the DreamHost panel that forwards `go.levelerops.com` to your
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
ExecStart=/home/USER/.nvm/versions/node/v24.X.Y/bin/node output/server/index.mjs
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

For the new address, add or update the `go` DNS record at DreamHost to point to the
VPS running Leveler Ops, and configure that hostname on the server. Verify
`https://go.levelerops.com` after deploying and adding the certificate.

Previously completed for `app.levelerops.com`: the domain's nameservers are DreamHost's, the IPv4 address points at the VPS, and the
two records that pointed at Lovable — the **AAAA `app` → `2a07:8240::201`** and the
**TXT `lovable_verify=…`** — have been deleted at DreamHost's DNS settings.

Still to do: remove `app.levelerops.com` from this project's **Settings → Domains** so
Lovable stops trying to serve it. Until that happens the domain stays in a "setting up"
state here and Lovable keeps looking for its own records.

## 6. Updating

Pull the latest code from Git, run `bun run build:node`, upload `output/` again, and
`pm2 restart levelerops`.

## Notes

- The app does not compress responses itself. On an unmanaged VPS turn on gzip in
  NGINX as shown above.
- If shared data and sign-in are added later with Lovable Cloud, that backend runs at
  Lovable and the server here would need its keys as environment variables.
