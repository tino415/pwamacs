import type { Editor } from "../kernel/contract";

export interface AppActions {
  buildId: string;
  reload(): void | Promise<void>;
  reconnect(): void;
}

export function defineAppCommands(editor: Editor, app: AppActions): void {
  editor.lisp.defineVariable({
    name: "pwamacs-build",
    doc: "The build of pwamacs this page runs.",
    get: () => app.buildId,
  });
  editor.lisp.defineFunction({
    name: "pwamacs-version",
    doc: "Show the build of pwamacs this page runs.",
    parameters: [],
    interactive: true,
    label: "Version",
    category: "App",
    run: () => editor.message(`pwamacs build ${app.buildId}`),
  });
  editor.lisp.defineFunction({
    name: "reload-app",
    doc: "Load the page again, with the new version when one is ready.",
    parameters: [],
    interactive: true,
    label: "Reload",
    category: "App",
    run: () => app.reload(),
  });
  editor.lisp.defineFunction({
    name: "reconnect",
    doc: "Connect to the server again now.",
    parameters: [],
    interactive: true,
    label: "Reconnect",
    category: "App",
    run: () => app.reconnect(),
  });
}
