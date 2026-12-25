import { pingFeature } from "./features/ping";
import type { Feature } from "./http/socket/feature";

export interface ServerParts {
  features: Feature[];
}

export function composeServerParts(): ServerParts {
  return { features: [pingFeature()] };
}
