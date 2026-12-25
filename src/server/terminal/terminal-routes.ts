import { ApiFailure, invalidRequest } from "../http/api/api-failure";
import type { ApiRouter } from "../http/api/api-router";
import { stringField } from "../http/api/request-fields";
import { isTerminalId } from "./terminal-id";
import type { Terminals } from "./terminals";

export function addTerminalRoutes(router: ApiRouter, terminals: Terminals): ApiRouter {
  return router.add("/api/terminals/cwd", {
    parse: (fields) => {
      const id = stringField(fields, "id");
      if (!isTerminalId(id)) throw invalidRequest("id is not a terminal id.");
      return { id };
    },
    handle: async ({ id }) => {
      const cwd = await terminals.currentFolder(id);
      if (cwd === undefined) throw new ApiFailure(404, "not-found", "No such terminal.");
      return { cwd };
    },
  });
}
