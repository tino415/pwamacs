import { SvelteSet } from "svelte/reactivity";
import type { FileEntry } from "../../../shared/protocol";
import { MachineError, type MachineClient, type MachineErrorCode } from "../machine/client";
import { baseName, joinPath, parentOf } from "../machine/paths";
import { isHidden, nextSort, sortedEntries, type FilesSort } from "./file-entries";

export interface ListingFailure {
  code: MachineErrorCode;
  message: string;
}

export class FilesContent {
  folder = $state("");
  entries = $state<FileEntry[]>([]);
  loading = $state(false);
  failure = $state<ListingFailure | undefined>();
  showHidden = $state(false);
  sort = $state<FilesSort>("name");
  filter = $state("");
  cursor = $state(0);
  readonly marked = new SvelteSet<string>();
  onFolderChanged: (folder: string) => void = () => undefined;

  readonly visible: FileEntry[] = $derived(
    sortedEntries(
      this.entries.filter((entry) => this.isShown(entry)),
      this.sort,
    ),
  );

  private latestRequest = 0;

  constructor(
    private readonly machine: MachineClient,
    readonly home: string,
  ) {}

  get entryAtCursor(): FileEntry | undefined {
    return this.visible[this.cursor];
  }

  get markedEntries(): FileEntry[] {
    return this.visible.filter((entry) => this.marked.has(entry.name));
  }

  get targets(): FileEntry[] {
    const marked = this.markedEntries;
    if (marked.length > 0) return marked;
    const atCursor = this.entryAtCursor;
    return atCursor ? [atCursor] : [];
  }

  get isGone(): boolean {
    return this.failure?.code === "not-found" || this.failure?.code === "not-a-directory";
  }

  pathOf(entry: FileEntry): string {
    return joinPath(this.folder, entry.name);
  }

  async goTo(folder: string, cursorOn?: string): Promise<void> {
    if (folder !== this.folder) this.enter(folder);
    await this.load(cursorOn);
  }

  async up(): Promise<void> {
    if (this.folder === "/") return;
    await this.goTo(parentOf(this.folder), baseName(this.folder));
  }

  async refresh(): Promise<void> {
    await this.load(this.entryAtCursor?.name);
    const names = new Set(this.entries.map((entry) => entry.name));
    for (const name of [...this.marked]) if (!names.has(name)) this.marked.delete(name);
  }

  moveCursor(delta: number): void {
    this.setCursor(this.cursor + delta);
  }

  setCursor(index: number): void {
    this.cursor = Math.max(0, Math.min(index, this.visible.length - 1));
  }

  placeCursorOn(name: string | undefined): void {
    const index = this.visible.findIndex((entry) => entry.name === name);
    this.setCursor(index < 0 ? this.cursor : index);
  }

  markAtCursorAndMoveDown(): void {
    const entry = this.entryAtCursor;
    if (entry) this.marked.add(entry.name);
    this.moveCursor(1);
  }

  unmarkAtCursorAndMoveDown(): void {
    const entry = this.entryAtCursor;
    if (entry) this.marked.delete(entry.name);
    this.moveCursor(1);
  }

  toggleMark(entry: FileEntry): void {
    if (this.marked.has(entry.name)) this.marked.delete(entry.name);
    else this.marked.add(entry.name);
  }

  unmarkAll(): void {
    this.marked.clear();
  }

  toggleAllMarks(): void {
    for (const entry of this.visible) this.toggleMark(entry);
  }

  toggleHidden(): void {
    this.keepingCursor(() => (this.showHidden = !this.showHidden));
  }

  cycleSort(): void {
    this.keepingCursor(() => (this.sort = nextSort(this.sort)));
  }

  setFilter(text: string): void {
    this.keepingCursor(() => (this.filter = text));
  }

  private isShown(entry: FileEntry): boolean {
    if (!this.showHidden && isHidden(entry)) return false;
    return entry.name.toLowerCase().includes(this.filter.toLowerCase());
  }

  private enter(folder: string): void {
    this.folder = folder;
    this.entries = [];
    this.marked.clear();
    this.filter = "";
    this.cursor = 0;
    this.onFolderChanged(folder);
  }

  private async load(cursorOn: string | undefined): Promise<void> {
    const request = ++this.latestRequest;
    this.loading = true;
    this.failure = undefined;
    try {
      const listing = await this.machine.call("/api/files/list", { path: this.folder });
      if (request !== this.latestRequest) return;
      this.entries = listing.entries;
      this.placeCursorOn(cursorOn);
    } catch (error) {
      if (request !== this.latestRequest) return;
      this.entries = [];
      this.failure = failureOf(error);
    } finally {
      if (request === this.latestRequest) this.loading = false;
    }
  }

  private keepingCursor(change: () => void): void {
    const name = this.entryAtCursor?.name;
    change();
    this.placeCursorOn(name);
  }
}

function failureOf(error: unknown): ListingFailure {
  if (error instanceof MachineError) return { code: error.code, message: error.message };
  return { code: "failed", message: error instanceof Error ? error.message : String(error) };
}
