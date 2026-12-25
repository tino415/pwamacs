import { Hono, type Context } from "hono";
import type { ApiPath, ApiRoutes } from "../../../shared/protocol";
import type { AppEnv } from "../app";
import { failureOf, invalidRequest } from "./api-failure";
import { isFields, type Fields } from "./request-fields";

export interface ApiRoute<P extends ApiPath> {
  parse(fields: Fields): ApiRoutes[P]["request"];
  handle(request: ApiRoutes[P]["request"]): Promise<ApiRoutes[P]["response"]>;
  maxBodyBytes?: number;
}

export class ApiRouter {
  readonly routes = new Hono<AppEnv>();
  readonly bodyLimits = new Map<string, number>();

  add<P extends ApiPath>(path: P, route: ApiRoute<P>): this {
    if (route.maxBodyBytes !== undefined) this.bodyLimits.set(path, route.maxBodyBytes);
    this.routes.post(path, (c) => answer(c, route));
    return this;
  }
}

async function answer<P extends ApiPath>(c: Context<AppEnv>, route: ApiRoute<P>) {
  try {
    const request = route.parse(await bodyFields(c));
    return c.json(await route.handle(request));
  } catch (error) {
    const failure = failureOf(error);
    return c.json(failure.toBody(), failure.status);
  }
}

async function bodyFields(c: Context<AppEnv>): Promise<Fields> {
  let body: unknown;
  try {
    body = JSON.parse(await c.req.text());
  } catch {
    throw invalidRequest("The body must be JSON.");
  }
  if (!isFields(body)) throw invalidRequest("The body must be a JSON object.");
  return body;
}
