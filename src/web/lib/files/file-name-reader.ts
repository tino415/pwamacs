import type { Candidate, CompletionSource, Editor, ParameterReader } from "../kernel/contract";
import type { Parameter } from "../lisp/contract";
import type { MachineClient } from "../machine/client";
import { isFolder, isHidden, sortedEntries } from "./file-entries";
import { expandFileName, folderForMinibuffer, splitAtLastSegment } from "./file-paths";
import type { HomeFolder } from "./home-folder";
import { filesContentOf } from "./files-workspace";

export type FileNameKind = "file" | "directory";

export const targetParameterName = "target";

export function fileNameReader(
  kind: FileNameKind,
  machine: MachineClient,
  home: HomeFolder,
): ParameterReader {
  return async (parameter, editor) => {
    const homeFolder = await home();
    const base = editor.current?.directory || homeFolder;
    const start = startingPoint(parameter, editor, kind, base, homeFolder);
    const text = await editor.minibuffer.read({
      prompt: start.prompt,
      initial: start.initial,
      completion: fileNameCompletion({
        machine,
        home: homeFolder,
        base,
        foldersOnly: start.foldersOnly,
      }),
    });
    return expandFileName(text, base, homeFolder);
  };
}

interface StartingPoint {
  prompt: string;
  initial: string;
  foldersOnly: boolean;
}

function startingPoint(
  parameter: Parameter,
  editor: Editor,
  kind: FileNameKind,
  base: string,
  home: string,
): StartingPoint {
  const prompt = parameter.prompt ?? (kind === "directory" ? "Folder: " : "File: ");
  const inFolder = {
    prompt,
    initial: folderForMinibuffer(base, home),
    foldersOnly: kind === "directory",
  };
  const content = filesContentOf(editor.current);
  if (kind !== "file" || parameter.name !== targetParameterName || !content) return inFolder;
  const targets = content.targets;
  if (targets.length > 1) {
    return { ...inFolder, prompt: `Into folder (${targets.length} files): `, foldersOnly: true };
  }
  const [target] = targets;
  if (!target) return inFolder;
  return { ...inFolder, initial: inFolder.initial + target.name };
}

export interface CompletionPlace {
  machine: MachineClient;
  home: string;
  base: string;
  foldersOnly: boolean;
}

export function fileNameCompletion(place: CompletionPlace): CompletionSource {
  return async (input) => {
    const { folderPart, segment } = splitAtLastSegment(input);
    const folder = expandFileName(folderPart, place.base, place.home);
    try {
      const listing = await place.machine.call("/api/files/list", { path: folder });
      return sortedEntries(listing.entries, "name")
        .filter((entry) => entry.name.startsWith(segment))
        .filter((entry) => segment.startsWith(".") || !isHidden(entry))
        .filter((entry) => !place.foldersOnly || isFolder(entry))
        .map((entry) => candidateOf(folderPart, entry.name, isFolder(entry)));
    } catch {
      return [];
    }
  };
}

function candidateOf(folderPart: string, name: string, folder: boolean): Candidate {
  const label = folder ? `${name}/` : name;
  return folder
    ? { value: folderPart + label, label, continues: true }
    : { value: folderPart + label, label };
}
