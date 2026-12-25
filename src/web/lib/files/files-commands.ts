import type { FileEntry } from "../../../shared/protocol";
import type { NativeFunction, Parameter } from "../lisp/contract";
import type { LispValue } from "../lisp/values";
import { baseName, joinPath, parentOf } from "../machine/paths";
import { isFolder } from "./file-entries";
import { expandFileName } from "./file-paths";
import { targetParameterName } from "./file-name-reader";
import type { FilesContent } from "./files-content.svelte";
import { filesContentOf, type FilesWorkspace } from "./files-workspace";
import { onMachine, stringArgument, userError } from "./lisp-values";

type CommandSpec = Omit<NativeFunction, "interactive" | "category" | "parameters"> & {
  parameters?: readonly Parameter[];
};

export function defineFilesCommands(workspace: FilesWorkspace): void {
  for (const spec of filesCommands(workspace)) {
    workspace.editor.lisp.defineFunction({
      parameters: [],
      ...spec,
      interactive: true,
      category: "Files",
    });
  }
}

function filesCommands(workspace: FilesWorkspace): CommandSpec[] {
  const current = () => workspace.current();
  const actions = new FileActions(workspace);
  return [
    {
      name: "files-next",
      label: "Next",
      doc: "Move the cursor to the next entry.",
      run: () => current().moveCursor(1),
    },
    {
      name: "files-previous",
      label: "Previous",
      doc: "Move the cursor to the previous entry.",
      run: () => current().moveCursor(-1),
    },
    {
      name: "files-open",
      label: "Open",
      doc: "Go into the folder under the cursor, or open the file under the cursor.",
      run: () => actions.openAtCursor(),
    },
    {
      name: "files-up",
      label: "Up",
      doc: "Go to the folder that holds this one.",
      run: () => current().up(),
    },
    {
      name: "files-refresh",
      label: "Refresh",
      doc: "List this folder again.",
      run: () => current().refresh(),
    },
    {
      name: "files-mark",
      label: "Mark",
      doc: "Mark the entry under the cursor and move down.",
      run: () => current().markAtCursorAndMoveDown(),
    },
    {
      name: "files-unmark",
      label: "Unmark",
      doc: "Unmark the entry under the cursor and move down.",
      run: () => current().unmarkAtCursorAndMoveDown(),
    },
    {
      name: "files-unmark-all",
      label: "Clear",
      doc: "Unmark every entry.",
      run: () => current().unmarkAll(),
    },
    {
      name: "files-toggle-marks",
      label: "Invert",
      doc: "Mark the unmarked entries and unmark the marked ones.",
      run: () => current().toggleAllMarks(),
    },
    {
      name: "files-delete",
      label: "Delete",
      doc: "Delete the marked entries, or the one under the cursor, after asking.",
      run: () => actions.deleteTargets(),
    },
    {
      name: "files-rename",
      label: "Move",
      doc: "Rename the entry under the cursor, or move the marked entries into a folder.",
      parameters: [{ name: targetParameterName, kind: "file", prompt: "Rename to: " }],
      run: (target) => actions.transfer("/api/files/rename", stringArgument(target)),
    },
    {
      name: "files-copy",
      label: "Copy",
      doc: "Copy the entry under the cursor, or copy the marked entries into a folder.",
      parameters: [{ name: targetParameterName, kind: "file", prompt: "Copy to: " }],
      run: (target) => actions.transfer("/api/files/copy", stringArgument(target)),
    },
    {
      name: "files-make-directory",
      label: "New folder",
      doc: "Make a folder in this one.",
      parameters: [{ name: "name", kind: "string", prompt: "New folder: " }],
      run: (name) => actions.makeFolder(stringArgument(name)),
    },
    {
      name: "files-new-file",
      label: "New file",
      doc: "Create an empty file in this folder and open it.",
      parameters: [{ name: "name", kind: "string", prompt: "New file: " }],
      run: (name) => actions.newFile(stringArgument(name)),
    },
    {
      name: "files-toggle-hidden",
      label: "Hidden",
      doc: "Show or hide the entries whose name starts with a dot.",
      run: () => current().toggleHidden(),
    },
    {
      name: "files-sort",
      label: "Sort",
      doc: "Sort by name, then by time modified, then by size.",
      run: () => {
        const content = current();
        content.cycleSort();
        workspace.editor.message(`Sorted by ${content.sort}`);
      },
    },
    {
      name: "files-filter",
      label: "Filter",
      doc: "Show only the entries whose name holds the text; an empty text shows all.",
      parameters: [{ name: "text", kind: "string", prompt: "Filter: " }],
      run: (text) => current().setFilter(stringArgument(text)),
    },
    {
      name: "open-directory",
      label: "Folder",
      doc: "Show a folder in a files buffer.",
      parameters: [{ name: "folder", kind: "directory", prompt: "Folder: " }],
      run: async (folder) => {
        await workspace.openFolder(await workspace.expand(stringArgument(folder)));
      },
    },
    {
      name: "files-jump",
      label: "Jump",
      doc: "Show the folder of the current buffer with the cursor on its file.",
      run: () => actions.jumpToCurrentFile(),
    },
  ];
}

class FileActions {
  constructor(private readonly workspace: FilesWorkspace) {}

  private get editor() {
    return this.workspace.editor;
  }

  private get content(): FilesContent {
    return this.workspace.current();
  }

  async openAtCursor(): Promise<void> {
    const content = this.content;
    const entry = content.entryAtCursor;
    if (!entry) throw userError("No file here.");
    if (isFolder(entry)) await content.goTo(content.pathOf(entry));
    else await this.editor.lisp.call("find-file", [content.pathOf(entry)]);
  }

  async deleteTargets(): Promise<void> {
    const content = this.content;
    const targets = content.targets;
    if (targets.length === 0) throw userError("No file here.");
    if (!(await this.confirm(deletionQuestion(targets)))) return;
    try {
      for (const entry of targets) {
        await onMachine(
          this.workspace.machine.call("/api/files/delete", {
            path: content.pathOf(entry),
            recursive: isFolder(entry),
          }),
        );
      }
    } finally {
      await content.refresh();
    }
  }

  async transfer(route: "/api/files/rename" | "/api/files/copy", target: string): Promise<void> {
    const content = this.content;
    const targets = content.targets;
    if (targets.length === 0) throw userError("No file here.");
    const destination = await this.workspace.expand(target);
    const intoFolder = targets.length > 1 || (await this.isFolder(destination));
    try {
      for (const entry of targets) {
        const to = intoFolder ? joinPath(destination, entry.name) : destination;
        await onMachine(this.workspace.machine.call(route, { from: content.pathOf(entry), to }));
      }
    } finally {
      await content.refresh();
    }
  }

  async makeFolder(name: string): Promise<void> {
    const content = this.content;
    const path = this.pathInFolder(content, name);
    try {
      await onMachine(this.workspace.machine.call("/api/files/make-directory", { path }));
    } finally {
      await content.refresh();
    }
    if (parentOf(path) === content.folder) content.placeCursorOn(baseName(path));
  }

  async newFile(name: string): Promise<void> {
    const content = this.content;
    const path = this.pathInFolder(content, name);
    try {
      await onMachine(
        this.workspace.machine.call("/api/files/write", {
          path,
          text: "",
          expectedModifiedMs: "absent",
        }),
      );
    } finally {
      await content.refresh();
    }
    await this.editor.lisp.call("find-file", [path]);
  }

  async jumpToCurrentFile(): Promise<void> {
    const buffer = this.editor.current;
    const home = await this.workspace.home();
    const file = buffer?.path;
    if (!buffer || filesContentOf(buffer) || !file) {
      await this.workspace.openFolder(buffer?.directory || home);
      return;
    }
    await this.workspace.openFolder(parentOf(file), baseName(file));
  }

  private pathInFolder(content: FilesContent, name: string): string {
    if (name.trim() === "") throw userError("A name is needed.");
    return expandFileName(name, content.folder, content.home);
  }

  private async isFolder(path: string): Promise<boolean> {
    try {
      const entry = await this.workspace.machine.call("/api/files/stat", { path });
      return isFolder(entry);
    } catch {
      return false;
    }
  }

  private async confirm(question: string): Promise<boolean> {
    const answer: LispValue = await this.editor.lisp.call("y-or-n-p", [question]);
    return answer !== null;
  }
}

export function deletionQuestion(targets: readonly FileEntry[]): string {
  const folders = targets.filter(isFolder).length;
  if (targets.length === 1) {
    const [entry] = targets;
    if (folders === 1) return `Delete the folder ${entry!.name}/ with all it holds? `;
    return `Delete ${entry!.name}? `;
  }
  if (folders === 0) return `Delete ${targets.length} files? `;
  const holding = folders === 1 ? "the folder goes" : "folders go";
  return `Delete ${targets.length} files? Each ${holding} with all it holds. `;
}
