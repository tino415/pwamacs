import type { ApiPath, ApiRoutes, FileEntry, ProcessResult } from "../../../shared/protocol";
import { MachineError, type MachineClient } from "../machine/client";
import { baseName, parentOf } from "../machine/paths";

interface FakeNode {
  kind: "file" | "directory" | "symlink";
  text: string;
  modifiedMs: number;
  linkTarget?: string;
  targetKind?: "file" | "directory";
}

export interface FakeCall {
  path: ApiPath;
  request: unknown;
}

export const fakeHome = "/home/user";

export class FakeMachine implements MachineClient {
  readonly calls: FakeCall[] = [];
  readonly failingLists = new Map<string, MachineError>();
  processResult: ProcessResult = {
    exitCode: 0,
    stdout: "",
    stderr: "",
    truncated: false,
    timedOut: false,
  };
  private readonly nodes = new Map<string, FakeNode>();

  constructor() {
    this.addFolder("/");
  }

  addFolder(path: string, modifiedMs = 0): this {
    this.ensureParents(path);
    this.nodes.set(path, { kind: "directory", text: "", modifiedMs });
    return this;
  }

  addFile(path: string, text = "", modifiedMs = 0): this {
    this.ensureParents(path);
    this.nodes.set(path, { kind: "file", text, modifiedMs });
    return this;
  }

  addLink(path: string, linkTarget: string, targetKind: "file" | "directory"): this {
    this.ensureParents(path);
    this.nodes.set(path, { kind: "symlink", text: "", modifiedMs: 0, linkTarget, targetKind });
    return this;
  }

  has(path: string): boolean {
    return this.nodes.has(path);
  }

  textOf(path: string): string | undefined {
    return this.nodes.get(path)?.text;
  }

  callsTo(path: ApiPath): unknown[] {
    return this.calls.filter((call) => call.path === path).map((call) => call.request);
  }

  async call<P extends ApiPath>(
    path: P,
    request: ApiRoutes[P]["request"],
  ): Promise<ApiRoutes[P]["response"]> {
    this.calls.push({ path, request });
    await Promise.resolve();
    return this.answer(path, request) as ApiRoutes[P]["response"];
  }

  private answer(path: ApiPath, request: unknown): unknown {
    switch (path) {
      case "/api/machine":
        return { home: fakeHome, user: "user", host: "box", shell: "/bin/sh" };
      case "/api/files/list":
        return this.list((request as { path: string }).path);
      case "/api/files/stat": {
        const target = (request as { path: string }).path;
        return { ...this.entryOf(target, this.node(target)), path: target };
      }
      case "/api/files/read": {
        const target = (request as { path: string }).path;
        const node = this.node(target);
        return { path: target, text: node.text, modifiedMs: node.modifiedMs };
      }
      case "/api/files/write": {
        const {
          path: target,
          text,
          expectedModifiedMs,
        } = request as {
          path: string;
          text: string;
          expectedModifiedMs?: unknown;
        };
        if (expectedModifiedMs === "absent" && this.nodes.has(target)) throw exists(target);
        this.addFile(target, text, 1);
        return { path: target, modifiedMs: 1 };
      }
      case "/api/files/make-directory": {
        const target = (request as { path: string }).path;
        if (this.nodes.has(target)) throw exists(target);
        this.addFolder(target);
        return { path: target };
      }
      case "/api/files/rename":
      case "/api/files/copy": {
        const { from, to } = request as { from: string; to: string };
        this.node(from);
        if (this.nodes.has(to)) throw exists(to);
        for (const [key, node] of [...this.nodes]) {
          if (key !== from && !key.startsWith(`${from}/`)) continue;
          this.nodes.set(to + key.slice(from.length), { ...node });
          if (path === "/api/files/rename") this.nodes.delete(key);
        }
        return { path: to };
      }
      case "/api/files/delete": {
        const { path: target, recursive } = request as { path: string; recursive: boolean };
        this.node(target);
        const inside = [...this.nodes.keys()].filter((key) => key.startsWith(`${target}/`));
        if (inside.length > 0 && !recursive) {
          throw new MachineError("not-empty", `${target} is not empty.`);
        }
        for (const key of [target, ...inside]) this.nodes.delete(key);
        return { path: target };
      }
      case "/api/process/run":
        return this.processResult;
      default:
        throw new MachineError("invalid-request", `The fake does not answer ${path}.`);
    }
  }

  private list(folder: string) {
    const failure = this.failingLists.get(folder);
    if (failure) throw failure;
    const node = this.node(folder);
    if (node.kind !== "directory")
      throw new MachineError("not-a-directory", `${folder} is not a folder.`);
    const entries = [...this.nodes]
      .filter(([key]) => key !== "/" && parentOf(key) === folder)
      .map(([key, child]) => this.entryOf(key, child))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
    return { path: folder, entries };
  }

  private node(path: string): FakeNode {
    const node = this.nodes.get(path);
    if (!node) throw new MachineError("not-found", `${path} does not exist.`);
    return node;
  }

  private entryOf(path: string, node: FakeNode): FileEntry {
    const entry: FileEntry = {
      name: baseName(path) || "/",
      kind: node.kind,
      size: node.text.length,
      modifiedMs: node.modifiedMs,
      mode: 0o644,
    };
    if (node.linkTarget) {
      entry.linkTarget = node.linkTarget;
      entry.targetKind = node.targetKind;
    }
    return entry;
  }

  private ensureParents(path: string): void {
    for (let parent = parentOf(path); !this.nodes.has(parent); parent = parentOf(parent)) {
      this.nodes.set(parent, { kind: "directory", text: "", modifiedMs: 0 });
    }
  }
}

function exists(path: string): MachineError {
  return new MachineError("exists", `${path} already exists.`);
}
