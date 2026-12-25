import type { ApiErrorCode, ApiPath, ApiRoutes } from "../../../shared/protocol";

export type MachineErrorCode = ApiErrorCode | "logged-out" | "unreachable";

export class MachineError extends Error {
  override readonly name = "MachineError";

  constructor(
    readonly code: MachineErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface MachineClient {
  call<P extends ApiPath>(
    path: P,
    request: ApiRoutes[P]["request"],
  ): Promise<ApiRoutes[P]["response"]>;
}

export function createMachineClient(
  fetcher: typeof fetch = (...args) => fetch(...args),
): MachineClient {
  return {
    async call<P extends ApiPath>(path: P, request: ApiRoutes[P]["request"]) {
      const response = await post(fetcher, path, request);
      if (response.status === 401) throw loggedOut();
      const answer = await readJson(response);
      if (response.ok) {
        if (answer === unreadable) throw unreachable();
        return answer as ApiRoutes[P]["response"];
      }
      throw refusal(answer, response.status);
    },
  };
}

const unreadable = Symbol("unreadable");

async function post(fetcher: typeof fetch, path: string, request: unknown): Promise<Response> {
  try {
    return await fetcher(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      credentials: "same-origin",
    });
  } catch {
    throw unreachable();
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return unreadable;
  }
}

function refusal(answer: unknown, status: number): MachineError {
  if (isApiError(answer)) return new MachineError(answer.code, answer.error);
  return new MachineError("failed", `The machine answered with status ${status}.`);
}

function isApiError(answer: unknown): answer is { error: string; code: ApiErrorCode } {
  if (typeof answer !== "object" || answer === null) return false;
  const { error, code } = answer as { error?: unknown; code?: unknown };
  return typeof error === "string" && typeof code === "string";
}

function loggedOut(): MachineError {
  return new MachineError("logged-out", "You are logged out. Log in again.");
}

export function unreachable(): MachineError {
  return new MachineError(
    "unreachable",
    "The machine cannot be reached. Check the connection and try again.",
  );
}
