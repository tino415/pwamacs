import type { Buffer, Editor } from "../kernel/contract";
import type { MachineClient } from "../machine/client";
import { FilesContent } from "./files-content.svelte";
import { isFilesSort, type FilesSort } from "./file-entries";
import { expandFileName, folderBufferName } from "./file-paths";
import type { HomeFolder } from "./home-folder";
import { userError } from "./lisp-values";

export const filesKind = "files";
export const filesMode = "files-mode";

export interface SavedFolder {
  folder: string;
  showHidden: boolean;
  sort: FilesSort;
}

export function filesContentOf(buffer: Buffer | undefined): FilesContent | undefined {
  if (buffer?.kind !== filesKind) return undefined;
  return buffer.content instanceof FilesContent ? buffer.content : undefined;
}

export class FilesWorkspace {
  constructor(
    readonly editor: Editor,
    readonly machine: MachineClient,
    readonly home: HomeFolder,
  ) {}

  current(): FilesContent {
    const content = filesContentOf(this.editor.current);
    if (!content) throw userError("This buffer does not show a folder.");
    return content;
  }

  async expand(name: string): Promise<string> {
    return expandFileName(name, this.defaultDirectory(), await this.home());
  }

  defaultDirectory(): string {
    const value = this.editor.lisp.isBound("default-directory")
      ? this.editor.lisp.variable("default-directory")
      : null;
    if (typeof value === "string") return value;
    return this.editor.current?.directory ?? "~";
  }

  async openFolder(folder: string, cursorOn?: string): Promise<Buffer> {
    const existing = this.bufferShowing(folder);
    if (existing) {
      this.editor.show(existing);
      const content = filesContentOf(existing)!;
      await content.refresh();
      if (cursorOn !== undefined) content.placeCursorOn(cursorOn);
      return existing;
    }
    const content = new FilesContent(this.machine, await this.home());
    const buffer = this.adopt(content, folder);
    this.editor.show(buffer);
    await content.goTo(folder, cursorOn);
    return buffer;
  }

  saved(buffer: Buffer): SavedFolder | undefined {
    const content = filesContentOf(buffer);
    if (!content) return undefined;
    return { folder: content.folder, showHidden: content.showHidden, sort: content.sort };
  }

  async restore(saved: unknown): Promise<Buffer | undefined> {
    if (!isSavedFolder(saved)) return undefined;
    const content = new FilesContent(this.machine, await this.home());
    content.showHidden = saved.showHidden;
    content.sort = saved.sort;
    await content.goTo(saved.folder);
    if (content.isGone) return undefined;
    return this.adopt(content, saved.folder);
  }

  private bufferShowing(folder: string): Buffer | undefined {
    return this.editor.buffers.find((buffer) => filesContentOf(buffer)?.folder === folder);
  }

  private adopt(content: FilesContent, folder: string): Buffer {
    const buffer = this.editor.createBuffer({
      kind: filesKind,
      name: folderBufferName(folder, content.home),
      mode: filesMode,
      content,
      path: folder,
      directory: folder,
      readOnly: true,
    });
    content.onFolderChanged = (next) => this.follow(buffer, content, next);
    return buffer;
  }

  private follow(buffer: Buffer, content: FilesContent, folder: string): void {
    buffer.path = folder;
    buffer.directory = folder;
    buffer.name = this.uniqueName(folderBufferName(folder, content.home), buffer);
  }

  private uniqueName(wanted: string, owner: Buffer): string {
    let name = wanted;
    for (let count = 2; this.isTakenByAnother(name, owner); count++) name = `${wanted}<${count}>`;
    return name;
  }

  private isTakenByAnother(name: string, owner: Buffer): boolean {
    const holder = this.editor.bufferNamed(name);
    return holder !== undefined && holder !== owner;
  }
}

function isSavedFolder(saved: unknown): saved is SavedFolder {
  if (typeof saved !== "object" || saved === null) return false;
  const { folder, showHidden, sort } = saved as Partial<SavedFolder>;
  return typeof folder === "string" && typeof showHidden === "boolean" && isFilesSort(sort);
}
