<script lang="ts">
  import type { Editor } from "../kernel/contract";
  import { keysOfCommand } from "./command-keys";
  import { keepFocus } from "./keep-focus";

  interface Props {
    editor: Editor;
    onClose(): void;
    onLogOut(): void;
  }

  let { editor, onClose, onLogOut }: Props = $props();

  const entries = [
    { label: "Run a command", command: "execute-extended-command" },
    { label: "Open a file", command: "find-file" },
    { label: "Open a folder", command: "open-directory" },
    { label: "Terminal", command: "terminal" },
    { label: "Buffers", command: "list-buffers" },
    { label: "Keys", command: "describe-bindings" },
    { label: "Messages", command: "view-messages" },
  ];

  function run(command: string) {
    onClose();
    void editor.runCommand(command);
  }

  function logOut() {
    onClose();
    onLogOut();
  }
</script>

<button
  type="button"
  class="backdrop"
  aria-label="Close the menu"
  data-testid="menu-backdrop"
  onpointerdown={keepFocus}
  onclick={onClose}
></button>
<div class="sheet" data-testid="menu-sheet" role="menu" aria-label="Menu">
  {#each entries as entry (entry.command)}
    <button
      type="button"
      role="menuitem"
      class="row"
      data-command={entry.command}
      onpointerdown={keepFocus}
      onclick={() => run(entry.command)}
    >
      <span>{entry.label}</span>
      <span class="keys">{keysOfCommand(editor, entry.command)}</span>
    </button>
  {/each}
  <button
    type="button"
    role="menuitem"
    class="row"
    data-command="log-out"
    onpointerdown={keepFocus}
    onclick={logOut}
  >
    <span>Log out</span>
  </button>
</div>

<style>
  .backdrop {
    position: absolute;
    inset: 0;
    z-index: 3;
    border: none;
    background: color-mix(in srgb, var(--color-bg) 50%, transparent);
  }

  .sheet {
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0;
    z-index: 4;
    display: flex;
    flex-direction: column;
    min-inline-size: min(18rem, 100%);
    max-block-size: 100%;
    overflow: auto;
    padding: var(--space-1);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 0 0 var(--radius) var(--radius);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    min-block-size: var(--size-tap);
    padding: 0 var(--space-3);
    border: none;
    border-radius: var(--radius);
    background: none;
    color: var(--color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .row:hover {
    background: var(--color-raised);
  }

  .keys {
    color: var(--color-muted);
    font-family: var(--font-mono);
    font-size: 0.8125rem;
  }
</style>
