<script lang="ts">
  import type { Buffer, Editor } from "../kernel/contract";
  import { act } from "./act";
  import BlocksItems from "./blocks/BlocksItems.svelte";
  import DefinitionCard from "./DefinitionCard.svelte";
  import { spanKey } from "./diagram";
  import { diagramController } from "./diagram-controller.svelte";
  import StepCard from "./StepCard.svelte";
  import TreeItems from "./tree/TreeItems.svelte";

  let { editor, buffer }: { editor: Editor; buffer: Buffer } = $props();

  const controller = $derived(diagramController(editor, buffer));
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
  {#if controller.projection.ok}
    {#if controller.style === "blocks"}
      <BlocksItems {controller} items={controller.projection.diagram.items} />
    {:else if controller.style === "tree"}
      <TreeItems {controller} items={controller.projection.diagram.items} />
    {:else}
      {#each controller.projection.diagram.items as item (item.type === "definition" ? spanKey(item.definition) : spanKey(item.step))}
        {#if item.type === "definition"}
          <DefinitionCard {controller} definition={item.definition} />
        {:else}
          <div class="loose"><StepCard {controller} step={item.step} /></div>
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
  {:else}
    <div class="unreadable" role="alert" data-testid="parse-error">
      <p>The text does not read: {controller.projection.message}</p>
      <p class="line">Line {controller.projection.line}</p>
      <button data-testid="show-text" onclick={() => controller.showText()}>Show the text</button>
    </div>
  {/if}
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

  .unreadable {
    padding: var(--space-3);
    border: 1px solid var(--color-fail);
    border-radius: var(--radius);
    background: var(--color-surface);
  }

  .unreadable p {
    margin: 0 0 var(--space-2);
  }

  .line {
    color: var(--color-muted);
  }
</style>
