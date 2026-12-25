<script lang="ts">
  import type { Buffer, Editor } from "../kernel/contract";
  import type { FileEntry } from "../../../shared/protocol";
  import { isFolder } from "./file-entries";
  import { pathChips } from "./file-paths";
  import type { FilesContent } from "./files-content.svelte";
  import { shortSize, timeAgo } from "./row-text";

  let { editor, buffer }: { editor: Editor; buffer: Buffer } = $props();

  const content = $derived(buffer.content as FilesContent);
  const chips = $derived(pathChips(content.folder, content.home));
  const markedCount = $derived(content.markedEntries.length);
  const now = $derived.by(() => {
    void content.entries;
    return Date.now();
  });

  let list: HTMLElement | undefined = $state();

  export function focus(): void {
    list?.focus();
  }

  $effect(() => {
    const row = list?.querySelector<HTMLElement>(`[data-row="${content.cursor}"]`);
    row?.scrollIntoView?.({ block: "nearest" });
  });

  function open(index: number): void {
    content.setCursor(index);
    void editor.runCommand("files-open");
  }

  function run(command: string): void {
    void editor.runCommand(command);
  }

  function displayName(entry: FileEntry): string {
    return isFolder(entry) ? `${entry.name}/` : entry.name;
  }
</script>

<section class="files" data-testid="files-view">
  <nav class="chips" aria-label="Path">
    {#each chips as chip (chip.path)}
      <button
        type="button"
        class="chip"
        data-testid="files-chip"
        onclick={() => void content.goTo(chip.path)}
      >
        {chip.label}
      </button>
    {/each}
  </nav>

  {#if content.filter !== ""}
    <p class="filter" data-testid="files-filter">Filter: {content.filter}</p>
  {/if}

  {#if markedCount > 0}
    <div class="bar" data-testid="files-marked-bar">
      <span class="count">{markedCount} marked</span>
      <button type="button" onclick={() => run("files-copy")}>Copy</button>
      <button type="button" onclick={() => run("files-rename")}>Move</button>
      <button type="button" onclick={() => run("files-delete")}>Delete</button>
      <button type="button" onclick={() => run("files-unmark-all")}>Clear</button>
    </div>
  {/if}

  <div class="list" bind:this={list} tabindex="-1" data-testid="files-list">
    {#if content.failure}
      <div class="state" data-testid="files-failed">
        <p>{content.failure.message}</p>
        <button type="button" onclick={() => void content.refresh()}>Retry</button>
      </div>
    {:else if content.loading && content.entries.length === 0}
      <p class="state" data-testid="files-loading">Loading…</p>
    {:else if content.visible.length === 0}
      <p class="state" data-testid="files-empty">
        {content.entries.length === 0 ? "This folder is empty." : "Nothing to show here."}
      </p>
    {:else}
      <ul>
        {#each content.visible as entry, index (entry.name)}
          <li
            class={[
              "row",
              { cursor: index === content.cursor, marked: content.marked.has(entry.name) },
            ]}
            data-row={index}
            data-testid="files-row"
            aria-current={index === content.cursor ? "true" : undefined}
          >
            <button
              type="button"
              class="check"
              role="checkbox"
              aria-checked={content.marked.has(entry.name)}
              aria-label={`Mark ${entry.name}`}
              data-testid="files-check"
              onclick={() => content.toggleMark(entry)}
            >
              <span class="box"></span>
            </button>
            <button type="button" class="open" data-testid="files-open" onclick={() => open(index)}>
              <span class="name">
                {displayName(entry)}
                {#if entry.linkTarget}
                  <span class="target">→ {entry.linkTarget}</span>
                {/if}
              </span>
              <span class="facts">
                {#if !isFolder(entry)}<span>{shortSize(entry.size)}</span>{/if}
                <span>{timeAgo(entry.modifiedMs, now)}</span>
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</section>

<style>
  .files {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--color-bg);
    color: var(--color-text);
    font-family: var(--font-ui);
  }

  .chips {
    display: flex;
    gap: var(--space-1);
    padding: var(--space-2);
    overflow-x: auto;
    border-bottom: 1px solid var(--color-border);
    flex-shrink: 0;
  }

  button {
    font: inherit;
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }

  .chip,
  .bar button,
  .state button {
    min-height: var(--size-tap);
    padding: 0 var(--space-3);
    border-radius: var(--radius);
    background: var(--color-raised);
    border: 1px solid var(--color-border);
    white-space: nowrap;
  }

  .filter {
    margin: 0;
    padding: var(--space-1) var(--space-3);
    color: var(--color-muted);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
    overflow-x: auto;
    flex-shrink: 0;
  }

  .count {
    margin-right: auto;
    white-space: nowrap;
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    outline: none;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    display: flex;
    align-items: stretch;
    min-height: var(--size-tap);
    border-bottom: 1px solid var(--color-border);
  }

  .row.cursor {
    background: var(--color-raised);
    box-shadow: inset 3px 0 0 var(--color-accent);
  }

  .check {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--size-tap);
    min-height: var(--size-tap);
    flex-shrink: 0;
  }

  .box {
    width: var(--space-4);
    height: var(--space-4);
    border: 2px solid var(--color-muted);
    border-radius: var(--radius);
  }

  .marked .box {
    background: var(--color-accent);
    border-color: var(--color-accent);
  }

  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3) 0 0;
    text-align: left;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .target,
  .facts {
    color: var(--color-muted);
  }

  .facts {
    display: flex;
    gap: var(--space-2);
    white-space: nowrap;
    font-size: 0.85em;
  }

  .state {
    padding: var(--space-4);
    color: var(--color-muted);
  }
</style>
