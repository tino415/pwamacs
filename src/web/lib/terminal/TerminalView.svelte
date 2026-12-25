<script lang="ts">
  import { untrack } from "svelte";
  import type { Buffer, Editor } from "../kernel/contract";
  import { terminalContentOf } from "./terminal-buffer.svelte";

  interface Props {
    editor: Editor;
    buffer: Buffer;
  }

  let { buffer }: Props = $props();
  let box: HTMLDivElement;

  const content = $derived(terminalContentOf(buffer));

  $effect(() => {
    const shown = content;
    if (!shown) return;
    return untrack(() => showIn(shown));
  });

  function showIn(shown: NonNullable<typeof content>): () => void {
    shown.attach(box);
    shown.fit();
    const observer = new ResizeObserver(() => shown.fit());
    observer.observe(box);
    return () => {
      observer.disconnect();
      shown.detach();
    };
  }

  export function focus(): void {
    content?.focus();
  }
</script>

<div class="terminal" bind:this={box} data-testid="terminal-view"></div>

<style>
  .terminal {
    block-size: 100%;
    inline-size: 100%;
    box-sizing: border-box;
    padding: var(--space-1);
    overflow: hidden;
    background: var(--terminal-bg);
    font-size: var(--terminal-font-size);
    --vscode-scrollbar-shadow: transparent;
  }

  .terminal :global(.terminal-host) {
    block-size: 100%;
    inline-size: 100%;
  }

  .terminal :global(.xterm) {
    block-size: 100%;
  }

  .terminal :global(.xterm .xterm-viewport) {
    background-color: var(--terminal-bg) !important;
  }
</style>
