import { currentAccount, type Account } from "./account";
import { pingFeature } from "./features/ping";
import { terminalFeature } from "./features/terminal";
import { addFileRoutes } from "./files/file-routes";
import { ApiRouter } from "./http/api/api-router";
import type { AnyFeature } from "./http/socket/feature";
import { addMachineRoutes } from "./machine/machine-routes";
import { addProcessRoutes } from "./process/process-routes";
import { addTerminalRoutes } from "./terminal/terminal-routes";
import { Terminals } from "./terminal/terminals";

export interface ServerParts {
  features: AnyFeature[];
  api: ApiRouter;
  stopParts(): Promise<void>;
}

export function composeServerParts(account: Account = currentAccount()): ServerParts {
  const terminals = new Terminals(account);
  const api = new ApiRouter();
  addMachineRoutes(api, account);
  addFileRoutes(api, account);
  addProcessRoutes(api, account);
  addTerminalRoutes(api, terminals);
  return {
    features: [pingFeature(), terminalFeature(terminals)],
    api,
    stopParts: () => terminals.endAll(),
  };
}
