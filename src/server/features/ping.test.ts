import { expect, test } from "vitest";
import type { ServerMessage } from "../../shared/protocol";
import { pingFeature } from "./ping";

test("a ping is answered with a pong to the client that sent it", () => {
  const sent: ServerMessage[] = [];
  const feature = pingFeature();

  feature.onMessage({ send: (message) => sent.push(message) }, { type: "ping" });

  expect(feature.handles).toEqual(["ping"]);
  expect(sent).toEqual([{ type: "pong" }]);
});
