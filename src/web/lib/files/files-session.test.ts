import { describe, expect, it } from "vitest";
import { fakeHome } from "./fake-machine";
import { filesContentOf } from "./files-workspace";
import { currentContent, installedFeature } from "./installed-feature";

describe("files buffer kind", () => {
  it("saves the folder, the hidden switch and the sort, and restores them", async () => {
    const { fake, editor } = await installedFeature();
    await editor.runCommand("open-directory", [`${fakeHome}/src`]);
    await editor.runCommand("files-toggle-hidden");
    await editor.runCommand("files-sort");
    const kind = fake.kinds.get("files")!;
    const saved = kind.saved!(fake.current!);
    expect(saved).toEqual({ folder: `${fakeHome}/src`, showHidden: true, sort: "modified" });

    const restored = await kind.restore!(JSON.parse(JSON.stringify(saved)));
    expect(restored).toMatchObject({ kind: "files", name: "src/<2>", mode: "files-mode" });
    const content = filesContentOf(restored)!;
    expect(content).toMatchObject({
      folder: `${fakeHome}/src`,
      showHidden: true,
      sort: "modified",
    });
    expect(content.visible.map((entry) => entry.name)).toEqual(["app"]);
  });

  it("restores nothing for a folder that is gone or a saved value it does not know", async () => {
    const { fake } = await installedFeature();
    const kind = fake.kinds.get("files")!;
    expect(
      await kind.restore!({ folder: "/gone", showHidden: false, sort: "name" }),
    ).toBeUndefined();
    expect(await kind.restore!({ folder: 3 })).toBeUndefined();
    expect(fake.buffers).toEqual([]);
  });

  it("takes no key a button sends", async () => {
    const { fake, editor } = await installedFeature();
    await editor.runCommand("open-directory", [fakeHome]);
    expect(fake.kinds.get("files")!.receiveKey!(fake.current!, "x")).toBe(false);
    expect(currentContent(fake).cursor).toBe(0);
  });
});
