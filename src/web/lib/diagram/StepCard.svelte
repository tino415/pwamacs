<script lang="ts">
  import { act } from "./act";
  import { spanKey, type Slot, type Step } from "./diagram";
  import type { DiagramController } from "./diagram-controller.svelte";
  import SlotChip from "./SlotChip.svelte";
  import StepCard from "./StepCard.svelte";
  import StepList from "./StepList.svelte";
  import { canMove } from "./step-edits";

  let { controller, step }: { controller: DiagramController; step: Step } = $props();

  const editor = $derived(controller.editor);
  const selected = $derived(controller.selected === spanKey(step));
  const mark = $derived(controller.marks[spanKey(step)]);

  function openedCalls(slots: Slot[]): Step[] {
    return slots
      .filter((slot) => slot.call && controller.opened[spanKey(slot)])
      .map((slot) => slot.call as Step);
  }
</script>

{#snippet slotRow(slots: Slot[])}
  {#if slots.length > 0}
    <div class="slots">
      {#each slots as slot (spanKey(slot))}
        <SlotChip {controller} {slot} />
      {/each}
    </div>
    {#each openedCalls(slots) as call (spanKey(call))}
      <div class="opened"><StepCard {controller} step={call} /></div>
    {/each}
  {/if}
{/snippet}

<div
  class={["step", { selected, lit: mark !== undefined }]}
  data-testid="step"
  data-step={step.head}
>
  <button class="head" onclick={() => controller.select(selected ? undefined : step)}>
    {#if step.type === "text"}
      <code>{step.text}</code>
    {:else}
      <span class="title">{step.title}</span>
    {/if}
    {#if mark !== undefined}<span class="value" data-testid="step-value">{mark}</span>{/if}
  </button>
  {@render slotRow(step.slots)}
  {#if selected}
    <div class="bar" role="toolbar" aria-label="Step">
      <button data-testid="step-edit" onclick={() => act(editor, () => controller.editStep(step))}>
        Edit
      </button>
      <button
        data-testid="step-up"
        disabled={!canMove(step, -1)}
        onclick={() => controller.moveStep(step, -1)}
      >
        Up
      </button>
      <button
        data-testid="step-down"
        disabled={!canMove(step, 1)}
        onclick={() => controller.moveStep(step, 1)}
      >
        Down
      </button>
      <button
        data-testid="step-delete"
        onclick={() => act(editor, () => controller.deleteStep(step))}
      >
        Delete
      </button>
      <button
        data-testid="step-wrap"
        onclick={() => act(editor, () => controller.wrapInWhen(step))}
      >
        Wrap in when
      </button>
    </div>
  {/if}
  {#each step.sections as section, index (index)}
    <div class="section">
      {#if section.label}<span class="label">{section.label}</span>{/if}
      {@render slotRow(section.slots)}
      <StepList {controller} body={section.body} />
    </div>
  {/each}
</div>

<style>
  .step {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
  }

  .step.selected {
    border-color: var(--color-accent);
  }

  .step.lit {
    border-color: var(--color-ok);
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

  .head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    border: none;
    background: transparent;
    padding: 0;
    text-align: left;
  }

  .title {
    font-weight: 600;
  }

  code {
    font-family: var(--font-mono);
    white-space: pre-wrap;
  }

  .value,
  .label {
    color: var(--color-muted);
  }

  .value {
    font-family: var(--font-mono);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slots,
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-left: var(--space-3);
  }

  .opened {
    padding-left: var(--space-3);
  }
</style>
