import type { NativeFunction, Parameter } from "../lisp/contract";
import type { LispValue } from "../lisp/values";
import { joinPath, parentOf } from "../machine/paths";
import { MachineError } from "../machine/client";
import { isFolder } from "./file-entries";
import {
  expandFileName,
  fileNameDirectory,
  fileNameExtension,
  fileNameNondirectory,
} from "./file-paths";
import { filesContentOf, type FilesWorkspace } from "./files-workspace";
import { onMachine, optionalString, stringArgument, userError } from "./lisp-values";

type FunctionSpec = Omit<NativeFunction, "interactive" | "category">;

const path: Parameter = { name: "path", kind: "file" };
const from: Parameter = { name: "from", kind: "file" };
const to: Parameter = { name: "to", kind: "file" };

export function defineFilesFunctions(workspace: FilesWorkspace): void {
  for (const spec of filesFunctions(workspace)) {
    workspace.editor.lisp.defineFunction({ ...spec, category: "Files" });
  }
}

function filesFunctions(workspace: FilesWorkspace): FunctionSpec[] {
  const machine = workspace.machine;
  const expand = (value: LispValue | undefined) => workspace.expand(stringArgument(value));
  const call = machine.call.bind(machine);
  return [
    {
      name: "file-exists-p",
      doc: "Return t when PATH names an existing file or folder.",
      parameters: [path],
      run: async (name) => (await statOrMissing(workspace, await expand(name))) !== undefined,
    },
    {
      name: "file-directory-p",
      doc: "Return t when PATH names a folder.",
      parameters: [path],
      run: async (name) => {
        const entry = await statOrMissing(workspace, await expand(name));
        return entry !== undefined && isFolder(entry);
      },
    },
    {
      name: "directory-files",
      doc: "Return the names of the entries of the folder PATH.",
      parameters: [path],
      run: async (name) => {
        const listing = await onMachine(call("/api/files/list", { path: await expand(name) }));
        return listing.entries.map((entry) => entry.name);
      },
    },
    {
      name: "expand-file-name",
      doc: "Return the absolute path of NAME, read from ~ or from DIRECTORY, else from default-directory.",
      parameters: [
        { name: "name", kind: "string" },
        { name: "directory", kind: "directory", optional: true },
      ],
      run: async (name, directory) =>
        expandFileName(
          stringArgument(name),
          optionalString(directory) ?? workspace.defaultDirectory(),
          await workspace.home(),
        ),
    },
    {
      name: "file-name-directory",
      doc: "Return the folder part of PATH with its trailing slash, or nil when it has none.",
      parameters: [{ name: "path", kind: "string" }],
      run: (name) => fileNameDirectory(stringArgument(name)),
    },
    {
      name: "file-name-nondirectory",
      doc: "Return PATH without its folder part.",
      parameters: [{ name: "path", kind: "string" }],
      run: (name) => fileNameNondirectory(stringArgument(name)),
    },
    {
      name: "file-name-extension",
      doc: "Return the extension of PATH without its dot, or nil when it has none.",
      parameters: [{ name: "path", kind: "string" }],
      run: (name) => fileNameExtension(stringArgument(name)),
    },
    {
      name: "read-file-text",
      doc: "Return the text of the file PATH.",
      parameters: [path],
      run: async (name) =>
        (await onMachine(call("/api/files/read", { path: await expand(name) }))).text,
    },
    {
      name: "write-file-text",
      doc: "Write TEXT into the file PATH, replacing what it held.",
      parameters: [path, { name: "text", kind: "string" }],
      run: async (name, text) => {
        await onMachine(
          call("/api/files/write", { path: await expand(name), text: stringArgument(text) }),
        );
      },
    },
    {
      name: "delete-file",
      doc: "Delete the file PATH.",
      parameters: [path],
      run: async (name) => {
        await onMachine(call("/api/files/delete", { path: await expand(name), recursive: false }));
      },
    },
    {
      name: "delete-directory",
      doc: "Delete the folder PATH; with RECURSIVE, with all it holds.",
      parameters: [path, { name: "recursive", kind: "boolean", optional: true }],
      run: async (name, recursive) => {
        await onMachine(
          call("/api/files/delete", {
            path: await expand(name),
            recursive: recursive !== undefined && recursive !== null,
          }),
        );
      },
    },
    {
      name: "rename-file",
      doc: "Rename the file FROM to TO.",
      parameters: [from, to],
      run: async (source, target) => {
        await onMachine(
          call("/api/files/rename", { from: await expand(source), to: await expand(target) }),
        );
      },
    },
    {
      name: "copy-file",
      doc: "Copy the file FROM to TO.",
      parameters: [from, to],
      run: async (source, target) => {
        await onMachine(
          call("/api/files/copy", { from: await expand(source), to: await expand(target) }),
        );
      },
    },
    {
      name: "make-directory",
      doc: "Make the folder PATH.",
      parameters: [path],
      run: async (name) => {
        await onMachine(call("/api/files/make-directory", { path: await expand(name) }));
      },
    },
    {
      name: "file-at-point",
      doc: "Return the path of the entry under the cursor of a files buffer, or nil.",
      parameters: [],
      run: () => {
        const content = filesContentOf(workspace.editor.current);
        const entry = content?.entryAtCursor;
        return entry ? content!.pathOf(entry) : null;
      },
    },
    {
      name: "marked-files",
      doc: "Return the paths of the marked entries of a files buffer.",
      parameters: [],
      run: () => {
        const content = filesContentOf(workspace.editor.current);
        return content ? content.markedEntries.map((entry) => content.pathOf(entry)) : [];
      },
    },
    {
      name: "project-root",
      doc: "Return the nearest folder at or above PATH that holds .git, or nil.",
      parameters: [{ ...path, optional: true }],
      run: async (name) => projectRoot(workspace, await expand(optionalString(name) ?? ".")),
    },
    {
      name: "process-run",
      doc: "Run PROGRAM with ARGS in default-directory and return its output; fail on a non-zero exit.",
      parameters: [
        { name: "program", kind: "string" },
        { name: "args", kind: "string", rest: true },
      ],
      run: (program, ...args) => processOutput(workspace, [program, ...args].map(stringArgument)),
    },
    {
      name: "process-lines",
      doc: "Run PROGRAM with ARGS and return the lines of its output.",
      parameters: [
        { name: "program", kind: "string" },
        { name: "args", kind: "string", rest: true },
      ],
      run: async (program, ...args) =>
        linesOf(await processOutput(workspace, [program, ...args].map(stringArgument))),
    },
  ];
}

async function statOrMissing(workspace: FilesWorkspace, target: string) {
  try {
    return await workspace.machine.call("/api/files/stat", { path: target });
  } catch (error) {
    if (error instanceof MachineError && error.code === "not-found") return undefined;
    throw error instanceof MachineError ? userError(error.message) : error;
  }
}

async function projectRoot(workspace: FilesWorkspace, start: string): Promise<string | null> {
  for (let folder = start; ; folder = parentOf(folder)) {
    if (await statOrMissing(workspace, joinPath(folder, ".git"))) return folder;
    if (folder === "/") return null;
  }
}

async function processOutput(workspace: FilesWorkspace, argv: string[]): Promise<string> {
  const cwd = await workspace.expand(".");
  const result = await onMachine(workspace.machine.call("/api/process/run", { argv, cwd }));
  if (result.timedOut) throw userError(`${argv[0]} took too long and was stopped.`);
  if (result.exitCode !== 0) {
    const reason = result.stderr.trim() || `exit code ${result.exitCode}`;
    throw userError(`${argv[0]} failed: ${reason}`);
  }
  return result.stdout;
}

function linesOf(output: string): string[] {
  const lines = output.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}
