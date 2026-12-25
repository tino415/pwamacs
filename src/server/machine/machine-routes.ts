import { hostname, userInfo } from "node:os";
import type { Machine } from "../../shared/protocol";
import type { Account } from "../account";
import type { ApiRouter } from "../http/api/api-router";

export function addMachineRoutes(router: ApiRouter, account: Account): ApiRouter {
  return router.add("/api/machine", {
    parse: () => ({}),
    handle: async () => machineOf(account),
  });
}

function machineOf({ home, shell }: Account): Machine {
  return { home, user: userInfo().username, host: hostname(), shell };
}
