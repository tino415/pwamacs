import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiPath } from "../../../shared/protocol";
import type { MachineClient } from "../machine/client";
import { FakeEditor } from "./fake-editor";
import { FakeScreen } from "./fake-screen";
import { FakeTerminals } from "./fake-terminals";
import { installTerminal } from "./install";
import { directoryCheckDelayMs } from "./shell-directory";
import { terminalContentOf } from "./terminal-buffer.svelte";

async function setup() {
  const editor = new FakeEditor();
  editor.variables.set("default-directory", "/home/user/project");
  const terminals = new FakeTerminals();
  const screens: FakeScreen[] = [];
  const machineCalls: { path: ApiPath; request: unknown }[] = [];
  const machine = {
    call: (path: ApiPath, request: unknown) => {
      machineCalls.push({ path, request });
      return Promise.resolve({ cwd: "/home/user/elsewhere" });
    },
  } as unknown as MachineClient;
  await installTerminal(editor.editor, {
    terminals,
    machine,
    createScreen: () => {
      const screen = new FakeScreen();
      screens.push(screen);
      return screen;
    },
  });
  return { editor, terminals, screens, machineCalls };
}

const summary = (id: string, running = true) => ({ id, title: "bash", cwd: "/srv", running });

afterEach(() => {
  vi.useRealTimers();
});

describe("installTerminal", () => {
  it("defines interactive commands of the Terminal category and loads its Lisp", async () => {
    const { editor } = await setup();
    for (const name of [
      "terminal",
      "terminal-attach",
      "terminal-run",
      "terminal-paste",
      "terminal-clear",
      "terminal-send-ctl-x",
    ]) {
      const native = editor.natives.get(name);
      expect(native?.interactive, name).toBe(true);
      expect(native?.category).toBe("Terminal");
      expect(native?.label).toBeTruthy();
      expect(native?.doc).toBeTruthy();
    }
    expect(editor.natives.get("terminal-send")?.interactive).toBeFalsy();
    expect(editor.loaded[0]?.origin).toBe("terminal.lisp");
    expect(editor.loaded[0]?.source).toContain(":isolated t");
  });

  it("terminal opens a new terminal in default-directory and shows it", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal");
    const opened = terminals.opened[0]!;
    expect(opened.id).toMatch(/^t-[0-9a-f]{8}$/);
    expect(opened.options).toEqual({ cwd: "/home/user/project" });
    expect(editor.current?.name).toBe("*terminal*");
    expect(editor.current?.mode).toBe("terminal-mode");
    expect(editor.current?.directory).toBe("/home/user/project");
    expect(editor.current?.modified).toBe(false);
    expect(terminalContentOf(editor.current)?.id).toBe(opened.id);
  });

  it("terminal-attach offers only the terminals no buffer shows", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal");
    const shownId = terminals.opened[0]!.id;
    terminals.serverTerminals = [summary(shownId), summary("t-other001")];
    editor.minibufferAnswer = "t-other001";
    await editor.run("terminal-attach");
    const candidates = await editor.minibufferRequests[0]!.completion!("");
    expect(candidates.map((candidate) => candidate.value)).toEqual(["t-other001"]);
    expect(terminalContentOf(editor.current)?.id).toBe("t-other001");
    expect(editor.current?.directory).toBe("/srv");
  });

  it("terminal-attach refuses when every terminal is shown", async () => {
    const { editor } = await setup();
    await expect(editor.run("terminal-attach")).rejects.toThrow("Every terminal");
  });

  it("terminal-run types the line and Enter into the most recent running terminal", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal");
    await editor.run("terminal");
    terminals.attached[1]!.emitExit(0);
    const firstBuffer = editor.buffers[1]!;
    await editor.run("terminal-run", "make test");
    expect(editor.current).toBe(firstBuffer);
    expect(terminals.attached[0]!.writes).toEqual(["make test\r"]);
    expect(terminals.attached).toHaveLength(2);
  });

  it("terminal-run opens a terminal when none runs, terminal-send sends no Enter", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal-run", "ls");
    await editor.run("terminal-send", "pwd");
    expect(terminals.attached).toHaveLength(1);
    expect(terminals.attached[0]!.writes).toEqual(["ls\r", "pwd"]);
  });

  it("terminal-paste writes the latest kill, bracketed when asked", async () => {
    const { editor, terminals, screens } = await setup();
    await editor.run("terminal");
    editor.kills = ["echo one\necho two"];
    await editor.run("terminal-paste");
    screens[0]!.bracketedPaste = true;
    await editor.run("terminal-paste");
    expect(terminals.attached[0]!.writes).toEqual([
      "echo one\recho two",
      "\x1b[200~echo one\recho two\x1b[201~",
    ]);
  });

  it("terminal-paste outside a terminal is a user error", async () => {
    const { editor } = await setup();
    editor.kills = ["x"];
    await expect(editor.run("terminal-paste")).rejects.toThrow("Not in a terminal buffer");
  });

  it("terminal-clear clears the screen, terminal-send-ctl-x sends C-x", async () => {
    const { editor, terminals, screens } = await setup();
    await editor.run("terminal");
    await editor.run("terminal-clear");
    await editor.run("terminal-send-ctl-x");
    expect(screens[0]!.clears).toBe(1);
    expect(terminals.attached[0]!.writes).toEqual(["\x18"]);
  });

  it("killing the buffer closes the terminal and disposes the screen", async () => {
    const { editor, terminals, screens } = await setup();
    await editor.run("terminal");
    editor.kill(editor.current!);
    expect(terminals.attached[0]!.closed).toBe(true);
    expect(screens[0]!.disposed).toBe(true);
  });

  it("receiveKey of the kind sends the bytes of a key and refuses one without", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal");
    const kind = editor.kinds.get("terminal")!;
    expect(kind.receiveKey!(editor.current!, "C-d")).toBe(true);
    expect(kind.receiveKey!(editor.current!, "<left>")).toBe(true);
    expect(kind.receiveKey!(editor.current!, "s-x")).toBe(false);
    expect(terminals.attached[0]!.writes).toEqual(["\x04", "\x1b[D"]);
  });

  it("saves the id and restores only a terminal the server still has", async () => {
    const { editor, terminals } = await setup();
    await editor.run("terminal");
    const kind = editor.kinds.get("terminal")!;
    const saved = kind.saved!(editor.current!);
    expect(saved).toBe(terminals.opened[0]!.id);

    terminals.serverTerminals = [summary("t-known000")];
    const restored = await kind.restore!("t-known000");
    expect(terminalContentOf(restored)?.id).toBe("t-known000");
    expect(terminals.opened.at(-1)?.options).toBeUndefined();

    const openedBefore = terminals.opened.length;
    expect(await kind.restore!("t-gone0000")).toBeUndefined();
    expect(terminals.opened).toHaveLength(openedBefore);
  });

  it("follows the shell's directory after a line is entered", async () => {
    vi.useFakeTimers();
    const { editor, machineCalls } = await setup();
    await editor.run("terminal");
    const buffer = editor.current!;
    terminalContentOf(buffer)!.send("cd ../elsewhere\r");
    await vi.advanceTimersByTimeAsync(directoryCheckDelayMs);
    expect(machineCalls).toEqual([
      { path: "/api/terminals/cwd", request: { id: terminalContentOf(buffer)!.id } },
    ]);
    expect(buffer.directory).toBe("/home/user/elsewhere");
  });
});
