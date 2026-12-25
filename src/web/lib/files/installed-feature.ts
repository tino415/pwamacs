import { FakeEditor } from "./fake-editor";
import { fakeHome, FakeMachine } from "./fake-machine";
import { filesContentOf } from "./files-workspace";
import { filesFeature } from "./index";
import type { FilesContent } from "./files-content.svelte";

export async function installedFeature() {
  const machine = new FakeMachine()
    .addFolder(`${fakeHome}/src`)
    .addFolder(`${fakeHome}/src/app`)
    .addFile(`${fakeHome}/src/app/main.ts`, "main")
    .addFile(`${fakeHome}/notes.txt`, "hello", 2000)
    .addFile(`${fakeHome}/big.bin`, "x".repeat(5000), 1000)
    .addFile(`${fakeHome}/.profile`, "export A=1")
    .addFolder("/etc")
    .addFile("/etc/hosts", "localhost");
  const fake = new FakeEditor();
  await filesFeature({ machine }).install(fake.editor);
  return { machine, fake, editor: fake.editor };
}

export function currentContent(fake: FakeEditor): FilesContent {
  const content = filesContentOf(fake.current);
  if (!content) throw new Error("The current buffer shows no folder.");
  return content;
}

export function visibleNames(content: FilesContent): string[] {
  return content.visible.map((entry) => entry.name);
}
