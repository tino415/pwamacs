<script lang="ts">
  import type { Editor } from "../kernel/contract";

  interface Props {
    editor: Editor;
    connection: { label: string; state: string };
    onMenu(): void;
  }

  let { editor, connection, onMenu }: Props = $props();

  const buffer = $derived(editor.current);
  const modeLabel = $derived(
    buffer === undefined ? "" : (editor.modeNamed(buffer.mode)?.label ?? buffer.mode),
  );
</script>

<header class="top-bar" data-testid="top-bar">
  {#if buffer}
    <button
      type="button"
      class="buffer"
      data-testid="buffer-name"
      onclick={() => void editor.runCommand("switch-to-buffer")}
    >
      <span class="name">{buffer.name}</span>
      {#if buffer.modified}
        <span class="modified" aria-label="modified">•</span>
      {/if}
      <span class="mode">{modeLabel}</span>
    </button>
  {:else}
    <span class="buffer app-name">pwamacs</span>
  {/if}
  {#if editor.busy}
    <span class="busy" data-testid="busy" role="status" aria-label="Busy"></span>
  {/if}
  <span class="connection" data-state={connection.state} data-testid="connection">
    <span class="dot" aria-hidden="true"></span>
    <span class="screen-reader">{connection.label}</span>
  </span>
  <button type="button" class="menu" data-testid="menu-button" onclick={onMenu}>Menu</button>
</header>

<style>
  .top-bar {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-block-size: var(--size-tap);
    padding: env(safe-area-inset-top) calc(var(--space-2) + env(safe-area-inset-right)) 0
      calc(var(--space-2) + env(safe-area-inset-left));
    background: var(--color-surface);
    border-block-end: 1px solid var(--color-border);
    min-inline-size: 0;
  }

  .buffer {
    display: flex;
    flex: 1 1 auto;
    align-items: baseline;
    gap: var(--space-2);
    min-inline-size: 0;
    min-block-size: var(--size-tap);
    padding: 0 var(--space-2);
    border: none;
    background: none;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    text-align: start;
    cursor: pointer;
  }

  .app-name {
    align-items: center;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .modified {
    color: var(--color-warn);
  }

  .mode {
    flex: 0 0 auto;
    color: var(--color-muted);
    font-weight: 400;
    font-size: 0.8125rem;
  }

  .busy {
    flex: 0 0 auto;
    inline-size: 0.75rem;
    block-size: 0.75rem;
    border: 2px solid var(--color-muted);
    border-block-start-color: var(--color-accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .connection {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
  }

  .dot {
    inline-size: 0.5rem;
    block-size: 0.5rem;
    border-radius: 50%;
    background: var(--color-warn);
  }

  [data-state="open"] .dot {
    background: var(--color-ok);
  }

  [data-state="waiting"] .dot,
  [data-state="loggedOut"] .dot,
  [data-state="stopped"] .dot {
    background: var(--color-fail);
  }

  .screen-reader {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .menu {
    flex: 0 0 auto;
    min-block-size: var(--size-tap);
    padding: 0 var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-raised);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }
</style>
