# pwamacs

An Emacs-like editor for the phone, served as a PWA. It opens the files and
terminals of the machine it runs on. Its commands are functions of a small
Lisp, which a diagram view edits as cards. All of it sits behind a passkey
login.

## The idea

Every command is a Lisp function bound in a keymap. A keyboard presses the
chord. On a phone the same binding is a button with its key printed on it: the
row above the keyboard holds the buttons of the buffer's mode, and a prefix
such as `C-x` opens a sheet of the keys that follow. One buffer fills the
screen. There are no windows to split.

| Buffer   | What                                                         | Opens with                    |
| -------- | ------------------------------------------------------------ | ----------------------------- |
| text     | A file, with syntax highlight and the Emacs editing keys     | `C-x C-f`, saved by `C-x C-s` |
| files    | A folder as a list to tap: marks, copy, move, delete, filter | `C-x d`, `C-x C-j`            |
| terminal | A shell on the machine, which keeps running without the page | `C-x t`                       |
| diagram  | A Lisp file as cards: its definitions, their steps and slots | `C-c C-d` in a Lisp buffer    |
| list     | Buffers, bindings, commands, messages                        | `C-x C-b`, `C-h b`, `C-h c`   |

`M-x` runs a command by name and reads its parameters in the minibuffer, a
sheet with one input and a list of candidates to tap. `C-x b` switches the
buffer, `C-g` quits. A reload brings back the open files, folders and
terminals.

The config is `~/.config/pwamacs/init.lisp` on the machine, loaded at start:

```lisp
(defcommand open-notes ()
  "Open the notes folder."
  :label "Notes" :category "Files"
  (open-directory "~/notes/"))

(global-set-key "C-c n" 'open-notes)
```

`defcommand` types its parameters, as in `((name string "Name: "))`, so the
minibuffer and the diagram both know how to ask for them.

A diagram draws in one of three styles: `flow` cards, `blocks` nested as the
parentheses are, or a `tree` outline. The variable `diagram-style` picks one
for every diagram, as in `(setq diagram-style 'tree)` in the init file. `v` in
a diagram goes to the next style, and `TAB` folds the selected step in the tree.

## How it works

- **Server**: a Node process that serves the page, the passkey login under
  `/api/auth`, the file and command routes under `/api`, and one websocket at
  `/ws` for the terminals. Every route but the login needs the login. A path
  is not confined to a folder: the login is the guard, and the server runs as
  one account of the machine.
- **Login**: a passkey per device. The first one is added with a one-time code
  that `pwamacs enroll` prints on the machine. A login is a cookie.
- **Terminals**: a pty per terminal, kept by the server when the page closes
  and replayed to the page that attaches again.
- **Page**: a Svelte app with a service worker. It installs to the home screen
  and offers a reload when a new version is ready. The Lisp runs in the page.

## Layout

| Path                    | What                                                          |
| ----------------------- | ------------------------------------------------------------- |
| `src/shared/`           | Types both sides use: the routes and the terminal messages    |
| `src/server/http/`      | HTTP, passkey login, the API router, the websocket            |
| `src/server/files/`     | Listing, reading, writing, renaming and deleting files        |
| `src/server/process/`   | Running one command with its arguments, without a shell       |
| `src/server/terminal/`  | The ptys and their replay                                     |
| `src/web/lib/lisp/`     | The Lisp: reader, printer, interpreter, library               |
| `src/web/lib/kernel/`   | The editor: buffers, modes, keymaps, the minibuffer, its Lisp |
| `src/web/lib/screen/`   | The screen: top bar, key row, sheets                          |
| `src/web/lib/text/`     | Text buffers over CodeMirror                                  |
| `src/web/lib/files/`    | Files buffers                                                 |
| `src/web/lib/terminal/` | Terminal buffers over xterm                                   |
| `src/web/lib/diagram/`  | The diagram view of a Lisp buffer                             |
| `src/web/lib/lists/`    | List buffers and the help lists                               |
| `src/web/lib/machine/`  | The page's client of the server                               |
| `src/web/lib/boot/`     | Starts the editor with its features and the config            |
| `e2e/`                  | Playwright walks, phone and desktop                           |
| `nix/`                  | The nix package                                               |

A feature is a folder under `src/web/lib/` whose `index.ts` returns a `Feature`
of `kernel/contract.ts`: it registers a buffer kind, defines its commands as
native Lisp functions and binds them in a `.lisp` file of its own.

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
