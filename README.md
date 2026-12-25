# pwamacs

An Emacs-like editor for the phone, served as a PWA. It will open files and
terminals on the machine it runs on, and take a Lisp config with a diagram
view. All of it sits behind a passkey login.

The editor parts are being built. What exists now is the base: the server
with its passkey login, an installable page, and one websocket.

## How it works

- **Server**: a Node process that serves the page, the passkey login under
  `/api/auth`, and one websocket at `/ws`.
- **Login**: a passkey per device. The first one is added with a one-time code
  that `pwamacs enroll` prints on the machine. A login is a cookie.
- **Websocket**: open only to a logged in browser from the configured origin.
  Messages are JSON with a `type`. The server hands each one to the feature
  that handles its type and drops the ones it does not know. For now the only
  feature answers `ping` with `pong`.
- **Page**: a Svelte app with a service worker. It installs to the home screen,
  opens offline, and offers a reload when a new version is ready.

## Layout

| Path                   | What                                                    |
| ---------------------- | ------------------------------------------------------- |
| `src/shared/`          | Types both sides use: the websocket protocol            |
| `src/server/http/`     | HTTP, passkey login, the websocket and its feature list |
| `src/server/features/` | The features the websocket hands messages to            |
| `src/web/`             | The Svelte page                                         |
| `e2e/`                 | Playwright walks, phone and desktop                     |
| `nix/`                 | The nix package                                         |

## Run

Development runs in the repo's container.

```
docker compose up -d
docker compose exec app pnpm install
docker compose exec app pnpm build
docker compose exec app pnpm start            # http://localhost:7492
docker compose exec app node dist/server/main.js enroll   # prints a one-time code for /enroll
```

`pnpm dev:server` and `pnpm dev:web` run the server and the vite dev server on
port 5193, which passes `/api` and `/ws` on to the server.

Settings, all environment variables: `PWAMACS_HOME` (default
`~/.local/share/pwamacs`), `PWAMACS_LISTEN` (default `127.0.0.1:7492`),
`PWAMACS_ORIGIN` (the address the browser uses; the passkey is bound to its
host). Give `PWAMACS_HOME` as an absolute path. A relative one is resolved
against the directory `serve` or `enroll` is started in, so the two can end up
with different homes and the server never sees the code.

### Nix package

`nix/package.nix` builds the page and the server into one command, to run
pwamacs on a Linux machine outside the container. It is built with nixpkgs
25.11:

```
nix-build -E 'with import <nixpkgs> {}; callPackage ./nix/package.nix {}'
result/bin/pwamacs serve
result/bin/pwamacs enroll   # prints a one-time code and the address to enter it at
```

Both read the settings above. Run `enroll` as the account the server runs as and
with the server's settings, so the code lands where the server looks and the
address is the one the browser uses.

After a change to `pnpm-lock.yaml`, set `hash` in `nix/package.nix` to `""`,
build, and copy in the hash the error prints.

## Gate

```
docker compose exec app pnpm check
```
