import { expect, test } from "vitest";
import { composeServerParts } from "./composition";

test("the socket answers pings", () => {
  const handled = composeServerParts().features.flatMap((feature) => feature.handles);

  expect(handled).toEqual(["ping"]);
});
