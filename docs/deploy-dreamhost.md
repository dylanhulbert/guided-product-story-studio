# Running Leveler Ops on DreamHost

Leveler Ops renders pages on a server, so it needs a host that can keep a Node.js
process running. On DreamHost that means a **VPS, Managed VPS or Dedicated server**.
Shared hosting cannot run it.

The app has no database and needs no secrets today: every plan is saved in the
visitor's browser. The server only renders pages and serves files.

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

## 3. Run it — Managed VPS or Dedicated (DreamHost panel)

1. Create a shell (SSH) user in the panel and log in.
2. Install Node.js with nvm, following DreamHost's "Installing a custom version of NVM
   and Node.js" article, then `nvm install 24`.
3. Keep the app running across crashes and reboots with a systemd user unit, as in
   DreamHost's "Using linger with Node.js" article:

   ```sh
   loginctl enable-linger
   mkdir -p ~/.config/systemd/user
   ```

   `~/.config/systemd/user/levelerops.service`:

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
   systemctl --user enable --now levelerops
   systemctl --user status levelerops
   ```

4. In the panel, add `app.levelerops.com` as a site on this server, add a free
   Let's Encrypt certificate, then set up a **Proxy Server** (Servers & Usage) that
   forwards `app.levelerops.com` to port `8080`. DreamHost only forwards to ports
   8000–65535 bound to all hosts, which is why `HOST=0.0.0.0` is set above.
5. Open `https://app.levelerops.com` and check that pages, styles and the icon load.
   DreamHost notes that static files can misbehave behind its proxy; here the app
   serves its own files through the same port, so check this once after setup.

## 3 (alternative). Run it — unmanaged VPS with root access

DreamHost's "How To Run Node.js on a VPS" guide covers this stack: Node 24, systemd
or PM2, NGINX and Let's Encrypt. Use the same service file as above (as a system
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

## 4. Point the address at DreamHost

`app.levelerops.com` currently has records pointing at Lovable. Once the site works
on DreamHost, replace that A record with the DreamHost server's address (adding the
site in the DreamHost panel does this when DreamHost manages the DNS) and remove the
Lovable ownership TXT record. Remove the domain from the Lovable project's Domains
settings so the two do not compete.

## 5. Updating

Pull the latest code from Git, run `bun run build:node`, upload `.output/` again, and
`systemctl --user restart levelerops`.

## Notes

- The app does not compress responses itself. On an unmanaged VPS turn on gzip in
  NGINX as shown above.
- If shared data and sign-in are added later with Lovable Cloud, that backend runs at
  Lovable and the server here would need its keys as environment variables.
