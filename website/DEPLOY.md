# Deploy the poetry website

The archive contains the Node server, the poetry feed, and the original writing editor. The Windows Word add-in is a separate download.

## Download from GitHub

On the server, sign in to GitHub CLI with an account that has access to the private repository, then run:

```sh
mkdir -p line-and-letter
cd line-and-letter
gh release download poetry-web-v1.0.0 --repo theevoker/line-and-letter --pattern line-and-letter-website.tar.gz
tar -xzf line-and-letter-website.tar.gz
```

You can also download the archive from the repository's **Releases** page and transfer it to the server.

## Run

Install Node.js 24 or later. No npm dependencies are required. For a local test, run `npm start` and open `http://localhost:3000`.

For a public deployment, set your HTTPS domain as `PUBLIC_ORIGIN` and forward requests from your HTTPS reverse proxy to `127.0.0.1:3000`. Set `DATA_DIR` to a persistent directory writable by the app's service account. Run the app as that account under your server's service manager.

```sh
PUBLIC_ORIGIN=https://poetry.example.com DATA_DIR=/var/lib/line-and-letter npm start
```

The app uses `PUBLIC_ORIGIN` to validate submissions and set secure session cookies. The feed is public to anyone who can reach the site, and an account is required to publish. The first version uses username and password accounts. It has no email verification, password recovery, or moderation dashboard.

SQLite stores accounts, sessions, and poems in `DATA_DIR`. Keep that directory across updates and back it up using SQLite's backup mechanism or while the app is stopped. Do not serve that directory through your reverse proxy.

To build the archive from the repository root, run `node website/build.cjs` followed by `node website/package.cjs`.
