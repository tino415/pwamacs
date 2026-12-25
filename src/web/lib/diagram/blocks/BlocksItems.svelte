<script lang="ts">
  import type { DiagramItem } from "../diagram";
  import type { DiagramController } from "../diagram-controller.svelte";

  let { controller, items }: { controller: DiagramController; items: DiagramItem[] } = $props();
</script>

<div data-testid="blocks-items"></div>
