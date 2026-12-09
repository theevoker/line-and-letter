# Deploy the poetry website

The archive contains the Node server, the poetry feed, and the original writing editor. The Windows Word add-in is a separate download.

## Download from GitHub

On the server, sign in to GitHub CLI with an account that has access to the private repository, then run:

```sh
mkdir -p line-and-letter
cd line-and-letter
gh release download poetry-web-v1.2.0 --repo theevoker/line-and-letter --pattern line-and-letter-website.tar.gz
tar -xzf line-and-letter-website.tar.gz
```

You can also download the archive from the repository's **Releases** page and transfer it to the server.

## Run

Install Node.js 24 or later. No npm dependencies are required. For a local test, run `npm start` and open `http://localhost:3000`.

For a public deployment, set your HTTPS domain as `PUBLIC_ORIGIN` and forward requests from your HTTPS reverse proxy to `127.0.0.1:3000`. Set `DATA_DIR` to a persistent directory writable by the app's service account. Run the app as that account under your server's service manager.

```sh
PUBLIC_ORIGIN=https://poetry.example.com DATA_DIR=/var/lib/line-and-letter npm start
```

The app uses `PUBLIC_ORIGIN` to validate submissions and set secure session cookies. The feed is public to anyone who can reach the site, and an account is required to publish. Password accounts require a verified email address. Google sign-in is optional. Email recovery and moderation dashboards are outside this release.

SQLite stores accounts, sessions, and poems in `DATA_DIR`. Keep that directory across updates and back it up using SQLite's backup mechanism or while the app is stopped. Do not serve that directory through your reverse proxy.

To build the archive from the repository root, run `node website/build.cjs` followed by `node website/package.cjs`.

## Google sign-in

In Google Cloud, configure the OAuth consent screen and create an OAuth client
of type **Web application**. Add your site's exact callback URL as an
**Authorized redirect URI**. For the current deployment, use
`https://football.gamebywacht.site/api/auth/google/callback`.

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the app's service
environment and restart the app. Keep the secret out of Git and the browser.
`PUBLIC_ORIGIN` must match the public HTTPS address. If the Google OAuth app
is in testing mode, add the Google accounts allowed to sign in as test users.
The Google button appears when both credentials are configured. Google sign-in
creates its own Line & Letter account. It does not merge with password accounts.

## Email verification

Verify a sending domain with Resend, then create a sending-only API key.
Set `RESEND_API_KEY` and `EMAIL_FROM` in your app environment. Use a From
address at your verified sending domain, such as `verify@mail.example.com`
if you verified `mail.example.com`. Restart the app after saving the settings.

New password accounts enter a verification code sent by email. Users with
existing password accounts choose **Verify an older account**, enter their
existing username and password plus their email, and confirm the code.
Subsequent password sign-ins use the verified email address.

## Keep settings for npm start

By default, `npm start` loads `~/.config/line-and-letter.env` if it exists.
Set permissions to `600` and run from the website directory. Exported environment
variables take precedence. Use `LINE_LETTER_ENV_FILE` to point to another
readable file, or use an existing service's `EnvironmentFile` with
`node server.cjs`.

For the current deployment, the settings file should contain:

```dotenv
PUBLIC_ORIGIN=https://football.gamebywacht.site
DATA_DIR=/var/lib/line-and-letter
HOST=0.0.0.0
PORT=3000
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
RESEND_API_KEY=your-sending-key
EMAIL_FROM=verify@your-verified-sending-domain
```

Check `/api/me` for the running instance's `publicOrigin`,
`googleEnabled`, and `emailEnabled` values. This endpoint never returns credentials.
Compare the responses at the public hostname and `http://127.0.0.1:3000/api/me`
when troubleshooting a proxy or origin mismatch.

## Documents and updates

The Documents page lists drafts saved to the signed-in account in SQLite.
Share creates a read-only link that can be revoked from the document. The link
shows the latest saved text. Publishing creates a separate post in the feed.
Comments and friend requests use the same accounts.

When upgrading from the first release, stop the app, back up `DATA_DIR`, unpack
the new release, and restart with the same `DATA_DIR` and `PUBLIC_ORIGIN`.
The server creates any new tables when it starts.
