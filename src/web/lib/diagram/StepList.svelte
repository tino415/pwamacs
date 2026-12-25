<script lang="ts">
  import { act } from "./act";
  import { spanKey, type Body } from "./diagram";
  import type { DiagramController } from "./diagram-controller.svelte";
  import StepCard from "./StepCard.svelte";

  let { controller, body }: { controller: DiagramController; body: Body } = $props();

  const canAdd = $derived(body.limit === undefined || body.steps.length < body.limit);

  function addAt(index: number): void {
    void act(controller.editor, () => controller.addStepAt(body, index));
  }
</script>

<div class="steps">
  {#each body.steps as step, index (spanKey(step))}
    <StepCard {controller} {step} />
    {#if canAdd}
      <button class="add" data-testid="add-step" onclick={() => addAt(index + 1)}>Add step</button>
    {/if}
  {/each}
  {#if body.steps.length === 0 && canAdd}
    <button class="add" data-testid="add-step" onclick={() => addAt(0)}>Add step</button>
  {/if}
</div>

<style>
  .steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    border-left: 2px solid var(--color-border);
    padding-left: var(--space-2);
  }

  .add {
    align-self: flex-start;
    min-height: var(--size-tap);
    min-width: var(--size-tap);
    padding: 0 var(--space-3);
    border: 1px dashed var(--color-border);
    border-radius: var(--radius);
    background: transparent;
    color: var(--color-muted);
    font: inherit;
  }
</style>
