import type { Feature } from "../http/socket/feature";

export function pingFeature(): Feature<"ping"> {
  return {
    handles: ["ping"],
    onMessage: (client) => client.send({ type: "pong" }),
    onClose: () => undefined,
  };
}
