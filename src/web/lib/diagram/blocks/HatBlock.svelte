<script lang="ts">
  import { act } from "../act";
  import type { Definition } from "../diagram";
  import type { DiagramController } from "../diagram-controller.svelte";
  import Stack from "./Stack.svelte";

  let { controller, definition }: { controller: DiagramController; definition: Definition } =
    $props();

  const editor = $derived(controller.editor);
  const title = $derived(definition.label?.text ?? definition.name.text);
</script>

<section class="definition" data-testid="definition" data-definition={definition.name.text}>
  <div class="hat">
    <header>
      <div class="titles">
        <h2>{title}</h2>
        <span class="kind">{definition.head} {definition.name.text}</span>
      </div>
      {#if definition.head !== "defmacro"}
        <button
          class="run"
          data-testid="run-definition"
          onclick={() => act(editor, () => controller.run(definition))}
        >
          Run
        </button>
      {/if}
    </header>
    {#if definition.doc}
      <p class="doc">{definition.doc.text}</p>
    {/if}
    {#if definition.parameters.length > 0}
      <div class="row">
        {#each definition.parameters as parameter (parameter.start)}
          <button
            class="chip"
            data-testid="parameter"
            aria-label={`Remove parameter ${parameter.name}`}
            onclick={() => act(editor, () => controller.removeParameter(definition, parameter))}
          >
            <span>{parameter.name}</span>
            {#if parameter.kind}<span class="muted">{parameter.kind}</span>{/if}
          </button>
        {/each}
      </div>
    {/if}
    <div class="row">
      <button
        data-testid="rename-definition"
        onclick={() => act(editor, () => controller.rename(definition))}
      >
        Rename
      </button>
      <button
        data-testid="edit-doc"
        onclick={() => act(editor, () => controller.editDoc(definition))}
      >
        Edit doc
      </button>
      <button
        data-testid="add-parameter"
        onclick={() => act(editor, () => controller.addParameter(definition))}
      >
        Add parameter
      </button>
    </div>
  </div>
  <Stack {controller} body={definition.body} />
</section>

<style>
  .definition {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .hat {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-top: var(--space-1) solid var(--color-accent);
    border-radius: var(--space-4) var(--space-4) 0 0;
    background: var(--color-surface);
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .titles {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .kind,
  .muted,
  .doc {
    color: var(--color-muted);
  }

  .kind {
    font-family: var(--font-mono);
    font-size: 0.8rem;
  }

  .doc {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  button {
    min-height: var(--size-tap);
    min-width: var(--size-tap);
    max-width: 100%;
    padding: 0 var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-raised);
    color: var(--color-text);
    font: inherit;
    overflow-wrap: anywhere;
  }

  .chip {
    display: inline-flex;
    gap: var(--space-1);
    align-items: center;
    font-family: var(--font-mono);
  }

  .run {
    background: var(--color-accent);
    color: var(--color-on-accent);
    border-color: var(--color-accent);
  }
</style>
