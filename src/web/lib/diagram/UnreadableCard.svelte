<script lang="ts">
  import { act } from "./act";
  import type { UnreadableText } from "./diagram";
  import type { DiagramController } from "./diagram-controller.svelte";

  let { controller, part }: { controller: DiagramController; part: UnreadableText } = $props();

  const editor = $derived(controller.editor);
  const oneLine = $derived(!part.text.includes("\n"));
</script>

<div class="unreadable" role="alert" data-testid="parse-error">
  <p>This part does not read: {part.message}</p>
  <p class="line">Line {part.line}</p>
  <pre data-testid="unreadable-text">{part.text}</pre>
  <div class="bar" role="toolbar" aria-label="Repair">
    {#if part.closed !== undefined}
      <button
        data-testid="close-brackets"
        onclick={() => act(editor, () => controller.closeBrackets(part))}
      >
        Close brackets
      </button>
    {/if}
    {#if oneLine}
      <button
        data-testid="edit-unreadable"
        onclick={() => act(editor, () => controller.editUnreadable(part))}
      >
        Edit
      </button>
    {/if}
    <button
      data-testid="delete-unreadable"
      onclick={() => act(editor, () => controller.deleteUnreadable(part))}
    >
      Delete
    </button>
    <button data-testid="show-text" onclick={() => act(editor, () => controller.showTextAt(part))}>
      Show the text
    </button>
  </div>
</div>

<style>
  .unreadable {
    min-width: 0;
    padding: var(--space-3);
    border: 1px solid var(--color-fail);
    border-radius: var(--radius);
    background: var(--color-surface);
  }

  p {
    margin: 0 0 var(--space-2);
  }

  .line {
    color: var(--color-muted);
  }

  pre {
    margin: 0 0 var(--space-2);
    font-family: var(--font-mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  button {
    min-height: var(--size-tap);
    min-width: var(--size-tap);
    padding: 0 var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-raised);
    color: var(--color-text);
    font: inherit;
  }
</style>
