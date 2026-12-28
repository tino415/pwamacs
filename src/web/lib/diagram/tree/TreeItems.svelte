<script lang="ts">
  import { act } from "../act";
  import { spanKey, type DiagramItem } from "../diagram";
  import type { DiagramController } from "../diagram-controller.svelte";
  import StepToolbar from "../StepToolbar.svelte";
  import { indentStyle } from "./indent";
  import TreeLine from "./TreeLine.svelte";
  import { treeRows } from "./tree-rows";
  import UnreadableCard from "../UnreadableCard.svelte";

  let { controller, items }: { controller: DiagramController; items: DiagramItem[] } = $props();

  const editor = $derived(controller.editor);
  const rows = $derived(treeRows(items, controller.folded));
</script>

<div class="tree" data-testid="tree-items">
  {#each rows as row (row.key)}
    {#if row.kind === "unreadable"}
      <UnreadableCard {controller} part={row.part} />
    {:else}
      <TreeLine {controller} {row} />
    {/if}
    {#if row.kind === "definition"}
      <div class="under" data-depth={row.depth + 1} style={indentStyle(row.depth + 1)}>
        <button
          data-testid="rename-definition"
          onclick={() => act(editor, () => controller.rename(row.definition))}
        >
          Rename
        </button>
        {#if !row.definition.doc}
          <button
            data-testid="edit-doc"
            onclick={() => act(editor, () => controller.editDoc(row.definition))}
          >
            Add doc
          </button>
        {/if}
        <button
          data-testid="add-parameter"
          onclick={() => act(editor, () => controller.addParameter(row.definition))}
        >
          Add parameter
        </button>
      </div>
    {:else if row.kind === "step" && controller.selected === spanKey(row.step)}
      <div class="under" data-depth={row.depth} style={indentStyle(row.depth)}>
        <StepToolbar {controller} step={row.step} addBelow />
      </div>
    {/if}
  {/each}
</div>

<style>
  .tree {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }

  .under {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    min-width: 0;
    padding-left: calc(var(--space-3) * var(--depth) + var(--size-tap));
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
