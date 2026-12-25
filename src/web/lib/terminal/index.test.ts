import { describe, expect, it } from "vitest";
import type { MachineClient } from "../machine/client";
import { FakeTerminals } from "./fake-terminals";
import { terminalFeature } from "./index";

describe("terminalFeature", () => {
  it("names the feature and gives the terminal view", () => {
    const feature = terminalFeature({
      terminals: new FakeTerminals(),
      machine: {} as MachineClient,
    });
    expect(feature.name).toBe("terminal");
    expect(Object.keys(feature.views ?? {})).toEqual(["terminal"]);
  });
});
