import type { Feature } from "../kernel/contract";
import { defineDiagramCommands, DIAGRAM_VIEW } from "./commands";
import DiagramView from "./DiagramView.svelte";
import diagramLisp from "./diagram.lisp?raw";
import { browserStyleStore, type StyleStore } from "./style-store";

export function diagramFeature({
  styles = browserStyleStore(),
}: { styles?: StyleStore } = {}): Feature {
  return {
    name: "diagram",
    views: { [DIAGRAM_VIEW]: DiagramView },
    async install(editor) {
      defineDiagramCommands(editor, styles);
      await editor.load(diagramLisp, "diagram.lisp");
    },
  };
}
