<script lang="ts">
  import { onMount } from "svelte";
  import type { AppUpdate } from "../app/app-update.svelte";
  import { fetchAuthState, logOut } from "../auth/auth-api";
  import { openBrowserSocket, websocketUrl } from "../connection/browser-socket";
  import { Connection } from "../connection/connection";
  import { connectionLabel, unreachableSentence } from "./connection-label";
  import DockRow from "./DockRow.svelte";
  import { MainState } from "./main-state.svelte";
  import { followVisualViewport } from "./visual-viewport";

  interface Props {
    buildId: string;
    update: AppUpdate;
    onLoggedOut(): void;
  }

  let { buildId, update, onLoggedOut }: Props = $props();

  const connection = new Connection({
    url: websocketUrl(location),
    openSocket: openBrowserSocket,
    isLoggedIn: async () => (await fetchAuthState()).loggedIn,
  });
  const main = new MainState(connection);

  let now = $state(Date.now());

  onMount(() => {
    const stopFollowing = followVisualViewport(document.documentElement);
    const reconnect = () => connection.reconnectNow();
    const reconnectWhenShown = () => {
      if (document.visibilityState === "visible") reconnect();
    };
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", reconnectWhenShown);
    connection.start();
    return () => {
      stopFollowing();
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", reconnectWhenShown);
      connection.stop();
    };
  });

  $effect(() => {
    if (main.status.kind === "loggedOut") onLoggedOut();
  });

  $effect(() => {
    if (main.status.kind !== "waiting") return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  async function logOutHere() {
    if (await main.logOut(logOut)) onLoggedOut();
  }
</script>

<div class="screen">
  <header class="header">
    <h1 class="name"><img src="/icon.svg" alt="" width="24" height="24" /> pwamacs</h1>
    <div class="connection" data-state={main.status.kind} role="status">
      <span class="dot" aria-hidden="true"></span>
      <span class="label">{connectionLabel(main.status)}</span>
    </div>
  </header>
  <main class="main">
    <p>{main.serverAnswered ? "The server answers." : "Waiting for the server…"}</p>
    <p class="build">Build {buildId}</p>
    <button type="button" class="log-out" onclick={() => void logOutHere()}>Log out</button>
  </main>
  <div class="dock">
    {#if main.notice}
      <div class="notice" role="alert">{main.notice}</div>
    {/if}
    {#if update.ready}
      <DockRow
        text="A new version is ready."
        action="Reload"
        onAction={() => void update.reload()}
      />
    {/if}
    {#if main.serverUnreachable}
      <DockRow
        text={unreachableSentence(main.status, now)}
        action="Retry"
        onAction={() => connection.reconnectNow()}
      />
    {/if}
  </div>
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

  .header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-block-size: calc(var(--size-tap) + 2 * var(--space-1));
    padding: calc(var(--space-1) + env(safe-area-inset-top))
      calc(var(--space-3) + env(safe-area-inset-right)) var(--space-1)
      calc(var(--space-3) + env(safe-area-inset-left));
    background: var(--color-surface);
    border-block-end: 1px solid var(--color-border);
    min-inline-size: 0;
  }

  .name {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
  }

  .connection {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--space-1);
    color: var(--color-muted);
    font-size: 0.8125rem;
  }

  .dot {
    inline-size: 0.5rem;
    block-size: 0.5rem;
    border-radius: 50%;
    background: var(--color-warn);
  }

  [data-state="open"] .dot {
    background: var(--color-ok);
  }

  [data-state="waiting"] .dot,
  [data-state="loggedOut"] .dot,
  [data-state="stopped"] .dot {
    background: var(--color-fail);
  }

  .main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-4);
    overflow: auto;
  }

  .main p {
    margin: 0;
  }

  .build {
    color: var(--color-muted);
    font-size: 0.8125rem;
  }

  .log-out {
    min-block-size: var(--size-tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .dock {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }

  .notice {
    padding: var(--space-2) var(--space-3);
    border-block-start: 1px solid var(--color-border);
    background: var(--color-raised);
    font-size: 0.875rem;
  }
</style>
