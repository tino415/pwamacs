import type { Editor } from "../kernel/contract";

export function keepSessionWhenPageLeaves(editor: Pick<Editor, "keepSession">): () => void {
  const keep = () => editor.keepSession();
  const keepWhenHidden = () => {
    if (document.visibilityState === "hidden") keep();
  };
  window.addEventListener("pagehide", keep);
  document.addEventListener("visibilitychange", keepWhenHidden);
  return () => {
    window.removeEventListener("pagehide", keep);
    document.removeEventListener("visibilitychange", keepWhenHidden);
  };
}
