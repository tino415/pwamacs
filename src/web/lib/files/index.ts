import type { Editor, Feature } from "../kernel/contract";
import type { MachineClient } from "../machine/client";
import { fileNameReader } from "./file-name-reader";
import FilesView from "./FilesView.svelte";
import { defineFilesCommands } from "./files-commands";
import { defineFilesFunctions } from "./files-functions";
import filesLisp from "./files.lisp?raw";
import { filesKind, FilesWorkspace } from "./files-workspace";
import { homeFolderOf } from "./home-folder";

export function filesFeature(parts: { machine: MachineClient }): Feature {
  return {
    name: "files",
    views: { [filesKind]: FilesView },
    install: (editor) => install(editor, parts.machine),
  };
}

async function install(editor: Editor, machine: MachineClient): Promise<void> {
  const home = homeFolderOf(machine);
  const workspace = new FilesWorkspace(editor, machine, home);
  editor.registerBufferKind({
    kind: filesKind,
    receiveKey: () => false,
    saved: (buffer) => workspace.saved(buffer),
    restore: (saved) => workspace.restore(saved),
  });
  editor.registerParameterReader("file", fileNameReader("file", machine, home));
  editor.registerParameterReader("directory", fileNameReader("directory", machine, home));
  defineFilesCommands(workspace);
  defineFilesFunctions(workspace);
  await editor.load(filesLisp, "files.lisp");
}
