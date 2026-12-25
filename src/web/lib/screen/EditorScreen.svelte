<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import type { BufferView, Editor } from "../kernel/contract";
  import { keyStrokeOfEvent } from "../kernel/keys";
  import BufferHost from "./BufferHost.svelte";
  import EchoArea from "./EchoArea.svelte";
  import KeyRow from "./KeyRow.svelte";
  import MenuSheet from "./MenuSheet.svelte";
  import MinibufferSheet from "./MinibufferSheet.svelte";
  import PrefixSheet from "./PrefixSheet.svelte";
  import TopBar from "./TopBar.svelte";
  import { belongsToFocusedControl } from "./keyboard-target";
  import { followVisualViewport } from "./visual-viewport";

  interface Props {
    editor: Editor;
    views: Record<string, BufferView>;
    connection: { label: string; state: string };
    onLogOut: () => void;
    dock?: Snippet;
  }

  let { editor, views, connection, onLogOut, dock }: Props = $props();

  let host: BufferHost | undefined = $state();
  let menuOpen = $state(false);
  let touched = $state(false);

  const sheetOpen = $derived(
    menuOpen || editor.minibuffer.active !== undefined || editor.keys.pending.length > 0,
  );

  onMount(() => followVisualViewport(document.documentElement));

  let sheetWasOpen = false;
  $effect(() => {
    const open = sheetOpen;
    if (sheetWasOpen && !open && touched) host?.focus();
    sheetWasOpen = open;
  });

  function pressKey(event: KeyboardEvent) {
    touched = true;
    if (editor.keys.pending.length === 0 && belongsToFocusedControl(event)) return;
    const stroke = keyStrokeOfEvent(event);
    if (stroke === undefined) return;
    if (editor.keys.pressFromKeyboard(stroke) !== "handled") return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<svelte:window onkeydowncapture={pressKey} onpointerdowncapture={() => (touched = true)} />

<div class="screen" data-testid="editor-screen">
  <TopBar {editor} {connection} onMenu={() => (menuOpen = true)} />
  <div class="stage">
    <div class="buffer">
      <BufferHost bind:this={host} {editor} {views} focusWhenShown={touched} />
    </div>
    {@render dock?.()}
    <EchoArea {editor} />
    {#if editor.minibuffer.active}
      <MinibufferSheet {editor} active={editor.minibuffer.active} />
    {/if}
    {#if editor.keys.pending.length > 0}
      <PrefixSheet {editor} />
    {/if}
    {#if menuOpen}
      <MenuSheet {editor} {onLogOut} onClose={() => (menuOpen = false)} />
    {/if}
  </div>
  <KeyRow {editor} />
</div>

<style>
  .screen {
    position: fixed;
    inset-inline: 0;
    inset-block-start: var(--viewport-top, 0px);
    block-size: var(--viewport-height, 100dvh);
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    overflow: hidden;
    background: var(--color-bg);
  }

  .stage {
    position: relative;
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .buffer {
    flex: 1 1 auto;
    min-block-size: 0;
  }
</style>
