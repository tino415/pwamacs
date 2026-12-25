<script lang="ts">
  import { onMount } from "svelte";
  import type { AppUpdate } from "../app/app-update.svelte";
  import { fetchAuthState, logOut } from "../auth/auth-api";
  import { openBrowserSocket, websocketUrl } from "../connection/browser-socket";
  import { Connection } from "../connection/connection";
  import { createMachineClient } from "../machine/client";
  import { connectionLabel, unreachableSentence } from "../main/connection-label";
  import DockRow from "../main/DockRow.svelte";
  import { MainState } from "../main/main-state.svelte";
  import EditorScreen from "../screen/EditorScreen.svelte";
  import { defineAppCommands } from "./app-commands";
  import { keepSessionWhenPageLeaves } from "./keep-session";
  import { browserSessionStore } from "./session-store";
  import { startPwamacs, type Pwamacs } from "./start-pwamacs";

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
  const machine = createMachineClient();

  let pwamacs = $state.raw<Pwamacs | undefined>(undefined);
  let failure = $state<string | undefined>(undefined);
  let now = $state(Date.now());
  let starting = false;

  onMount(() => {
    const reconnect = () => connection.reconnectNow();
    const reconnectWhenShown = () => {
      if (document.visibilityState === "visible") reconnect();
    };
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", reconnectWhenShown);
    connection.start();
    return () => {
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", reconnectWhenShown);
      connection.stop();
    };
  });

  $effect(() => {
    if (main.status.kind === "loggedOut") onLoggedOut();
  });

  $effect(() => {
    if (pwamacs) return keepSessionWhenPageLeaves(pwamacs.editor);
  });

  $effect(() => {
    if (main.status.kind !== "waiting") return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (main.status.kind !== "open" || starting) return;
    starting = true;
    void start();
  });

  async function start() {
    try {
      const started = await startPwamacs({
        connection,
        machine,
        options: {
          session: browserSessionStore(),
          writeClipboard: (text) => void navigator.clipboard?.writeText(text).catch(() => {}),
        },
      });
      defineAppCommands(started.editor, {
        buildId,
        reload: () => (update.ready ? update.reload() : location.reload()),
        reconnect: () => connection.reconnectNow(),
      });
      pwamacs = started;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }

  async function logOutHere() {
    if (await main.logOut(logOut)) onLoggedOut();
  }
</script>

{#snippet dock()}
  {#if main.notice}
    <div class="notice" role="alert">{main.notice}</div>
  {/if}
  {#if update.ready}
    <DockRow text="A new version is ready." action="Reload" onAction={() => void update.reload()} />
  {/if}
  {#if main.serverUnreachable}
    <DockRow
      text={unreachableSentence(main.status, now)}
      action="Retry"
      onAction={() => connection.reconnectNow()}
    />
  {/if}
{/snippet}

{#if pwamacs}
  <EditorScreen
    editor={pwamacs.editor}
    views={pwamacs.views}
    connection={{ label: connectionLabel(main.status), state: main.status.kind }}
    onLogOut={() => void logOutHere()}
    {dock}
  />
{:else}
  <div class="starting">
    <main class="start">
      <h1 class="name"><img src="/icon.svg" alt="" width="24" height="24" /> pwamacs</h1>
      {#if failure}
        <p role="alert">pwamacs did not start: {failure}</p>
        <button type="button" onclick={() => location.reload()}>Reload</button>
      {:else}
        <p data-testid="connection" data-state={main.status.kind}>{connectionLabel(main.status)}</p>
      {/if}
      <p class="build">Build {buildId}</p>
    </main>
    {@render dock()}
  </div>
{/if}

<style>
  .starting {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    background: var(--color-bg);
  }

  .start {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
    padding: calc(var(--space-4) + env(safe-area-inset-top))
      calc(var(--space-4) + env(safe-area-inset-right)) var(--space-4)
      calc(var(--space-4) + env(safe-area-inset-left));
    overflow: auto;
  }

  .name {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
  }

  .start p {
    margin: 0;
  }

  .build {
    color: var(--color-muted);
    font-size: 0.8125rem;
  }

  .start button {
    min-block-size: var(--size-tap);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
  }

  .notice {
    padding: var(--space-2) var(--space-3);
    border-block-start: 1px solid var(--color-border);
    background: var(--color-raised);
    font-size: 0.875rem;
  }
</style>
