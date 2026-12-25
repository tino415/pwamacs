import type { Feature } from "../http/socket/feature";
import type { Terminals } from "../terminal/terminals";

const terminalMessageTypes = [
  "terminal.open",
  "terminal.input",
  "terminal.resize",
  "terminal.detach",
  "terminal.close",
  "terminal.list",
] as const;

type TerminalMessageType = (typeof terminalMessageTypes)[number];

export function terminalFeature(terminals: Terminals): Feature<TerminalMessageType> {
  return {
    handles: terminalMessageTypes,
    async onMessage(client, message) {
      switch (message.type) {
        case "terminal.open":
          return terminals.open(client, message);
        case "terminal.input":
          return terminals.input(client, message.id, message.data);
        case "terminal.resize":
          return terminals.resize(client, message.id, message.size);
        case "terminal.detach":
          return terminals.detach(client, message.id);
        case "terminal.close":
          return terminals.close(message.id);
        case "terminal.list":
          return client.send({ type: "terminal.list", terminals: await terminals.list() });
      }
    },
    onClose: (client) => terminals.detachEverywhere(client),
  };
}
