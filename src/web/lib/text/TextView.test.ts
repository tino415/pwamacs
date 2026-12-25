import { render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { createFakeEditor } from "./fake-editor";
import type { TextBuffer } from "./text-buffer.svelte";
import { createTextBuffer } from "./text-buffers";
import TextView from "./TextView.svelte";

describe("TextView", () => {
  it("attaches the buffer's text while shown and detaches on leaving", async () => {
    const fake = createFakeEditor();
    const buffer = await createTextBuffer(fake.editor, { name: "t", text: "hello" });
    const content = buffer.content as TextBuffer;
    const view = render(TextView, { editor: fake.editor, buffer });
    expect(content.editorView).toBeDefined();
    expect(view.getByTestId("text-view").textContent).toContain("hello");
    view.unmount();
    expect(content.editorView).toBeUndefined();
    expect(content.text()).toBe("hello");
  });

  it("makes the state read-only with the buffer", async () => {
    const fake = createFakeEditor();
    const buffer = await createTextBuffer(fake.editor, { name: "t", text: "x" });
    buffer.readOnly = true;
    render(TextView, { editor: fake.editor, buffer });
    expect((buffer.content as TextBuffer).state.readOnly).toBe(true);
  });
});
