<script lang="ts">
  import { spanKey, type DiagramItem } from "../diagram";
  import type { DiagramController } from "../diagram-controller.svelte";
  import Block from "./Block.svelte";
  import HatBlock from "./HatBlock.svelte";

  let { controller, items }: { controller: DiagramController; items: DiagramItem[] } = $props();

  function keyOf(item: DiagramItem): string {
    return item.type === "definition" ? spanKey(item.definition) : spanKey(item.step);
  }
</script>

<div class="blocks" data-testid="blocks-items">
  {#each items as item (keyOf(item))}
    {#if item.type === "definition"}
      <HatBlock {controller} definition={item.definition} />
    {:else}
      <Block {controller} step={item.step} />
    {/if}
  {/each}
</div>

<style>
  .blocks {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }
</style>
