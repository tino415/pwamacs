import type { Feature } from "../kernel/contract";
import { defineDiagramCommands, DIAGRAM_VIEW } from "./commands";
import DiagramView from "./DiagramView.svelte";
import diagramLisp from "./diagram.lisp?raw";

export function diagramFeature(): Feature {
  return {
    name: "diagram",
    views: { [DIAGRAM_VIEW]: DiagramView },
    async install(editor) {
      defineDiagramCommands(editor);
      await editor.load(diagramLisp, "diagram.lisp");
    },
  };
}
