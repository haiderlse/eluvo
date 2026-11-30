# Launch through a Cloudflare tunnel from this computer

Date: 30 November 2026. Approved by the owner the same day (three choices, recorded below).

## What and why

The owner said: "dont launch it through github make it through the link and local cloudflare".

So Eluvo's launch address is a Cloudflare link to the site running on the owner's own computer. GitHub stays the
place the code is kept. It stops being the place the public opens.

Until now there were two ways in:

- `haiderlse.github.io/eluvo`, published by GitHub from `main`. It can only serve pages, so Kim is off there.
- A temporary Cloudflare link to this computer, opened on 25 November for one tester. Its address is random and
  changes whenever the tunnel restarts. Cloudflare offers that kind of link for testing only.

## The owner's three choices

1. **Address:** `eluvo.theclarus.org`. A permanent tunnel, set up like the owner's Taskflow and PinkBox tunnels.
2. **Kim:** she stays behind the access code. The rest of the app is open to everyone.
3. **The GitHub site:** switched off once the new address passes the release checks.

## Ways considered

- **A permanent tunnel on a domain the owner already has (chosen).** The address never changes, it starts by itself
  when the computer starts, and it matches how the owner's other projects run. It costs nothing more.
- **Keep the temporary link.** No setup, but the address changes at every restart, so no guide or message can carry
  it for long.
- **A new Eluvo domain.** The best address in the long run. It needs the owner to buy the domain and add it to
  Cloudflare first. The permanent tunnel can take a second name later.

One thing makes the address hard to change after launch: a person's answers are saved in their phone under the
site's address. Someone who starts at one address starts again at another.

## The parts

**The launch copy.** A separate checkout at `.worktrees/launch`, on its own branch `launch`. The public site is
served from there and from nowhere else. Work in the other checkouts cannot reach the public by accident. The copy
keeps its own `server/.env`, its own installed packages, and Kim's small files. Kim's large model files stay where
they are, in `.worktrees/live-ali/live`, and the launch copy points to them.

**The site service.** `eluvo-site.service`, a systemd user service like the owner's `taskflow-tunnel.service`. It runs
`node tools/start.mjs --live --no-open` in the launch copy, on port 8787. It waits for Docker before it starts, and it
starts again by itself after a crash or a restart of the computer.

**The tunnel.** A new Cloudflare tunnel named `eluvo`, with one DNS name, `eluvo.theclarus.org`, made with the
owner's saved login for theclarus.org. Its two files (settings and credentials) live in `~/.config/eluvo/`, apart
from the owner's other tunnels in `~/.cloudflared/`, which are read and never changed. `eluvo-tunnel.service` keeps
it running.

**Settings.** In the launch copy's `server/.env`: `ALLOWED_ORIGINS` names the new address, `TRUST_PROXY` stays
`cloudflare`, the access code stays the same, and `AVATAR_API_TOKEN` gets a fixed value so that a restart no longer
rebuilds Kim's face container.

**Kim.** Unchanged for visitors: without the access code she refuses (tested through the tunnel: 401). She takes one
caller at a time. She answers with the owner's Claude subscription, which may answer for the owner only. Before the
code goes to anyone new, the owner supplies an Anthropic API key and the setting becomes `LLM_BACKEND=anthropic`.

**Releasing.** A push no longer publishes. A release is: run the checks, fast-forward the `launch` branch to `main`
in the launch copy, restart the site service if anything under `server/` or `tools/` changed, then run the release
checks against `https://eluvo.theclarus.org/`.

**The GitHub site.** Switched off with GitHub's own Pages setting after the new address passes. The code stays on
GitHub. It can be switched on again at any time.

**The old temporary link.** It points at the same port, so it keeps working after the move. It is closed when the
owner says the tester has the new address.

## What changes in the code and the docs

- The pages name the GitHub address in their sharing tags (`og:image`, `og:url`, `canonical`). They name the new
  address instead.
- The server's default for `ALLOWED_ORIGINS` is the GitHub address. It becomes the new address.
- The pilot guide, the launch readiness review and the privacy draft name the new address and say who hosts the site.
- A short page in `docs/launch/` says how the hosting works: the two services, where the files are, how to release,
  and how to stop and start.

## What can go wrong

- **This computer is the host.** If it is off or offline, the site is down. People who have opened the app before
  still get the saved copy, because the app works offline.
- **Cloudflare may change the pages on their way out.** Some features of a Cloudflare domain add a script to every
  page or put a login in front of it. The release checks on the new address show this. If it happens, the fix is a
  setting in the owner's Cloudflare dashboard.
- **Kim's large files stay in another checkout.** If `.worktrees/live-ali/live/models` or `data` is moved or
  deleted, Kim stops. The hosting page says so.
- **A wrong DNS name.** Checked before making it: the saved login is for the zone `theclarus.org`, and
  `eluvo.theclarus.org` is not in use.

## How it is checked

- The release checks (`tools/e2e/journey.e2e.mjs`) pass against the new address as an Android phone and as an iPhone.
- Kim's routes answer 401 without the access code, through the new address.
- Both services are stopped and started again, and the address comes back by itself.
- After the GitHub site is switched off, its address answers 404.

## Order of work

1. Make the launch copy and its settings.
2. Move the running site into `eluvo-site.service`.
3. Make the tunnel, the DNS name and `eluvo-tunnel.service`.
4. Check the new address.
5. Change the address in the code and the docs, with tests first. Release it to the launch copy.
6. Switch the GitHub site off.
7. Ask the owner before pushing the commits to GitHub.
