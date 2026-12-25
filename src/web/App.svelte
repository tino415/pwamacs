<script lang="ts">
  import { onMount } from "svelte";
  import type { AppUpdate } from "./lib/app/app-update.svelte";
  import { fetchAuthState } from "./lib/auth/auth-api";
  import EnrollPage from "./lib/auth/EnrollPage.svelte";
  import LoginPage from "./lib/auth/LoginPage.svelte";
  import MainScreen from "./lib/main/MainScreen.svelte";

  let { buildId, update }: { buildId: string; update: AppUpdate } = $props();

  type Screen =
    | { kind: "checking" }
    | { kind: "enroll"; code: string }
    | { kind: "login"; hasPasskeys: boolean }
    | { kind: "main" };

  let screen = $state<Screen>({ kind: "checking" });

  onMount(() => {
    if (location.pathname === "/enroll") {
      screen = { kind: "enroll", code: new URLSearchParams(location.search).get("code") ?? "" };
      history.replaceState(null, "", "/enroll");
    } else {
      void checkLogin();
    }
  });

  async function checkLogin() {
    try {
      const state = await fetchAuthState();
      screen = state.loggedIn
        ? { kind: "main" }
        : { kind: "login", hasPasskeys: state.hasPasskeys };
    } catch {
      screen = { kind: "main" };
    }
  }

  function enterMain() {
    history.replaceState(null, "", "/");
    screen = { kind: "main" };
  }
</script>

{#if screen.kind === "enroll"}
  <EnrollPage initialCode={screen.code} onEnrolled={enterMain} />
{:else if screen.kind === "login"}
  <LoginPage hasPasskeys={screen.hasPasskeys} onLoggedIn={enterMain} />
{:else if screen.kind === "main"}
  <MainScreen {buildId} {update} onLoggedOut={() => void checkLogin()} />
{/if}
