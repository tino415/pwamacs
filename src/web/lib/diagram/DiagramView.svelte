<script lang="ts">
  import type { Buffer, Editor } from "../kernel/contract";
  import { act } from "./act";
  import BlocksItems from "./blocks/BlocksItems.svelte";
  import DefinitionCard from "./DefinitionCard.svelte";
  import { spanKey, spanOf } from "./diagram";
  import { diagramController } from "./diagram-controller.svelte";
  import StepCard from "./StepCard.svelte";
  import TreeItems from "./tree/TreeItems.svelte";
  import UnreadableCard from "./UnreadableCard.svelte";

  let { editor, buffer }: { editor: Editor; buffer: Buffer } = $props();

  const controller = $derived(diagramController(editor, buffer));
  const items = $derived(controller.projection.diagram.items);
  let root: HTMLDivElement | undefined = $state();

  export function focus(): void {
    root?.focus();
  }

  $effect(() => {
    const current = controller;
    return editor.lisp.onDefinitionsChanged(() => current.refresh());
  });

  $effect(() => {
    if (controller.selected === undefined) return;
    const step = root?.querySelector<HTMLElement>('[data-testid="step"].selected');
    step?.scrollIntoView?.({ block: "nearest" });
  });
</script>

<div
  class="diagram"
  bind:this={root}
  tabindex="-1"
  data-testid="diagram"
  data-style={controller.style}
>
  {#if controller.style === "blocks"}
    <BlocksItems {controller} {items} />
  {:else if controller.style === "tree"}
    <TreeItems {controller} {items} />
  {:else}
    {#each items as item (spanKey(spanOf(item)))}
      {#if item.type === "definition"}
        <DefinitionCard {controller} definition={item.definition} />
      {:else if item.type === "step"}
        <div class="loose"><StepCard {controller} step={item.step} /></div>
      {:else}
        <UnreadableCard {controller} part={item.part} />
      {/if}
    {/each}
  {/if}
  <button
    class="new-command"
    data-testid="new-command"
    onclick={() => act(editor, () => controller.newCommand())}
  >
    New command
  </button>
</div>

<style>
  .diagram {
    box-sizing: border-box;
    height: 100%;
    overflow-y: auto;
    padding: var(--space-3);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    background: var(--color-bg);
    color: var(--color-text);
    font-family: var(--font-ui);
    outline: none;
  }

  .loose {
    border-left: 2px solid var(--color-border);
    padding-left: var(--space-2);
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

  .new-command {
    background: var(--color-accent);
    color: var(--color-on-accent);
    border-color: var(--color-accent);
  }
</style>
