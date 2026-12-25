export const websocketPath = "/ws";

export type FileKind = "file" | "directory" | "symlink" | "other";

export interface FileEntry {
  name: string;
  kind: FileKind;
  size: number;
  modifiedMs: number;
  mode: number;
  linkTarget?: string;
  targetKind?: FileKind | "missing";
}

export interface DirectoryListing {
  path: string;
  entries: FileEntry[];
}

export interface FileContent {
  path: string;
  text: string;
  modifiedMs: number;
}

export interface WrittenFile {
  path: string;
  modifiedMs: number;
}

export interface Machine {
  home: string;
  user: string;
  host: string;
  shell: string;
}

export interface ProcessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  timedOut: boolean;
}

export type ExpectedOnDisk = number | "absent";

export interface ApiRoutes {
  "/api/machine": { request: Record<string, never>; response: Machine };
  "/api/files/list": { request: { path: string }; response: DirectoryListing };
  "/api/files/stat": { request: { path: string }; response: FileEntry & { path: string } };
  "/api/files/read": { request: { path: string }; response: FileContent };
  "/api/files/write": {
    request: { path: string; text: string; expectedModifiedMs?: ExpectedOnDisk };
    response: WrittenFile;
  };
  "/api/files/make-directory": { request: { path: string }; response: { path: string } };
  "/api/files/rename": { request: { from: string; to: string }; response: { path: string } };
  "/api/files/copy": { request: { from: string; to: string }; response: { path: string } };
  "/api/files/delete": {
    request: { path: string; recursive: boolean };
    response: { path: string };
  };
  "/api/process/run": {
    request: { argv: string[]; cwd?: string; stdin?: string; timeoutMs?: number };
    response: ProcessResult;
  };
  "/api/terminals/cwd": { request: { id: string }; response: { cwd: string } };
}

export type ApiPath = keyof ApiRoutes;

export type ApiErrorCode =
  | "not-found"
  | "not-a-directory"
  | "is-a-directory"
  | "exists"
  | "not-empty"
  | "permission-denied"
  | "too-large"
  | "binary"
  | "changed-on-disk"
  | "invalid-path"
  | "invalid-request"
  | "failed";

export interface ApiError {
  error: string;
  code: ApiErrorCode;
}

export interface TerminalSize {
  columns: number;
  rows: number;
}

export interface TerminalSummary {
  id: string;
  title: string;
  cwd: string;
  running: boolean;
  exitCode?: number;
}

export type ClientMessage =
  | { type: "ping" }
  | { type: "terminal.open"; id: string; size: TerminalSize; cwd?: string; command?: string[] }
  | { type: "terminal.input"; id: string; data: string }
  | { type: "terminal.resize"; id: string; size: TerminalSize }
  | { type: "terminal.detach"; id: string }
  | { type: "terminal.close"; id: string }
  | { type: "terminal.list" };

export type ServerMessage =
  | { type: "pong" }
  | { type: "terminal.opened"; id: string; replay: string; summary: TerminalSummary }
  | { type: "terminal.output"; id: string; data: string }
  | { type: "terminal.exited"; id: string; exitCode: number }
  | { type: "terminal.failed"; id: string; reason: string }
  | { type: "terminal.list"; terminals: TerminalSummary[] };

export type ClientMessageType = ClientMessage["type"];
