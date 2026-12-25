import { describe, expect, it } from "vitest";
import { FakeEditor } from "./fake-editor";
import { FakeScreen } from "./fake-screen";
import { FakeAttachedTerminal } from "./fake-terminals";
import { exitLine, newShellLine, TerminalBuffer } from "./terminal-buffer.svelte";

const size = { columns: 80, rows: 24 };

function setup(replay = "$ ", running = true) {
  const attached = new FakeAttachedTerminal(
    "t-0000abcd",
    { id: "t-0000abcd", title: "bash", cwd: "/w", running, exitCode: running ? undefined : 3 },
    replay,
  );
  const screen = new FakeScreen();
  const editor = new FakeEditor();
  const content = new TerminalBuffer(attached, screen, editor.keys, size);
  return { attached, screen, editor, content };
}

describe("TerminalBuffer", () => {
  it("writes the replay and later output to the screen", () => {
    const { attached, screen, content } = setup("$ ");
    attached.emitOutput("ls\r\n");
    expect(screen.written).toBe("$ ls\r\n");
    expect(content.id).toBe("t-0000abcd");
    expect(content.running).toBe(true);
  });

  it("resets the screen and writes the replay on re-attach", () => {
    const { attached, screen } = setup("old");
    attached.emitOutput(" more");
    attached.emitReattached("fresh replay");
    expect(screen.resets).toBe(1);
    expect(screen.written).toBe("fresh replay");
  });

  it("says the shell is new when the server re-attaches with none of the output already shown", () => {
    const { attached, screen } = setup("$ ");
    attached.emitReattached("");
    expect(screen.written).toBe(newShellLine);
    attached.emitOutput("~ $ ");
    expect(screen.written).toBe(newShellLine + "~ $ ");
  });

  it("does not call a shell new that had shown nothing yet", () => {
    const { attached, screen } = setup("");
    attached.emitReattached("");
    expect(screen.written).toBe("");
  });

  it("writes a muted exit line and keeps the exit code", () => {
    const { attached, screen, content } = setup("");
    attached.emitExit(2);
    expect(screen.written).toBe("\r\n\x1b[90m[process exited with code 2]\x1b[0m\r\n");
    expect(content.running).toBe(false);
    expect(content.exitCode).toBe(2);
  });

  it("shows the exit line of a terminal that had already exited", () => {
    const { screen, content } = setup("bye", false);
    expect(screen.written).toBe("bye" + exitLine(3));
    expect(content.running).toBe(false);
  });

  it("sends a new size to the server only when it changes", () => {
    const { attached, screen, content } = setup();
    screen.fittedSize = { columns: 80, rows: 24 };
    content.fit();
    screen.fittedSize = { columns: 40, rows: 30 };
    content.fit();
    content.fit();
    screen.fittedSize = undefined;
    content.fit();
    expect(attached.resizes).toEqual([{ columns: 40, rows: 30 }]);
  });

  it("closes the terminal and disposes the screen when killed", () => {
    const { attached, screen, content } = setup();
    content.kill();
    expect(attached.closed).toBe(true);
    expect(screen.disposed).toBe(true);
    expect(attached.listenerCount).toBe(0);
  });

  it("offers typed data to the kernel before the server", () => {
    const { attached, screen, editor } = setup();
    screen.type("x");
    editor.takesTypedText = true;
    screen.type("b");
    expect(editor.offeredText).toEqual(["x", "b"]);
    expect(attached.writes).toEqual(["x"]);
  });

  it("drops what the screen answers while it replays", () => {
    const attached = new FakeAttachedTerminal(
      "t-1",
      { id: "t-1", title: "", cwd: "/", running: true },
      "\x1b[c",
    );
    const screen = new FakeScreen();
    let finishReplay = () => {};
    screen.write = (data, written) => {
      screen.written += data;
      if (written) finishReplay = written;
    };
    const editor = new FakeEditor();
    new TerminalBuffer(attached, screen, editor.keys, size);
    screen.type("\x1b[?1;2c");
    finishReplay();
    screen.type("a");
    expect(attached.writes).toEqual(["a"]);
  });

  it("sends the bytes of a button key and refuses a key without bytes", () => {
    const { attached, content } = setup();
    expect(content.receiveKey("C-c")).toBe(true);
    expect(content.receiveKey("<up>")).toBe(true);
    expect(content.receiveKey("ESC")).toBe(true);
    expect(content.receiveKey("M-b")).toBe(true);
    expect(content.receiveKey("TAB")).toBe(true);
    expect(content.receiveKey("s-a")).toBe(false);
    expect(content.receiveKey("C-S-a")).toBe(false);
    expect(attached.writes).toEqual(["\x03", "\x1b[A", "\x1b", "\x1bb", "\t"]);
  });

  it("sends the cursor keys of application cursor mode when the program asked for it", () => {
    const { attached, screen, content } = setup();
    screen.applicationCursorKeys = true;
    content.receiveKey("<up>");
    content.receiveKey("<home>");
    content.receiveKey("C-<left>");
    expect(attached.writes).toEqual(["\x1bOA", "\x1bOH", "\x1b[1;5D"]);
  });
});
