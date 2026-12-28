<script lang="ts">
  import { act } from "./act";
  import type { Step } from "./diagram";
  import type { DiagramController } from "./diagram-controller.svelte";

  let {
    controller,
    step,
    addBelow = false,
  }: { controller: DiagramController; step: Step; addBelow?: boolean } = $props();

  const editor = $derived(controller.editor);
</script>

<div class="bar" role="toolbar" aria-label="Step">
  <button data-testid="step-edit" onclick={() => act(editor, () => controller.editStep(step))}>
    Edit
  </button>
  <button
    data-testid="step-up"
    disabled={!controller.canMove(step, -1)}
    onclick={() => act(editor, () => controller.moveStep(step, -1))}
  >
    Up
  </button>
  <button
    data-testid="step-down"
    disabled={!controller.canMove(step, 1)}
    onclick={() => act(editor, () => controller.moveStep(step, 1))}
  >
    Down
  </button>
  <button data-testid="step-delete" onclick={() => act(editor, () => controller.deleteStep(step))}>
    Delete
  </button>
  <button data-testid="step-wrap" onclick={() => act(editor, () => controller.wrapInWhen(step))}>
    Wrap in when
  </button>
  {#if addBelow && controller.canAddBelow(step)}
    <button
      data-testid="step-add-below"
      onclick={() => act(editor, () => controller.addStepAfter(step))}
    >
      Add below
    </button>
  {/if}
</div>

<style>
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

  button:disabled {
    color: var(--color-muted);
  }
</style>
