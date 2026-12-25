import { LispError } from "../lisp/contract";
import { intern, list, type LispValue } from "../lisp/values";
import { MachineError } from "../machine/client";

export function userError(message: string): LispError {
  return new LispError("user-error", message, list(message));
}

export async function onMachine<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof MachineError) throw userError(error.message);
    throw error;
  }
}

export function stringArgument(value: LispValue | undefined): string {
  if (typeof value === "string") return value;
  throw new LispError(
    "wrong-type-argument",
    "Wrong type argument: stringp",
    list(intern("stringp"), value ?? null),
  );
}

export function optionalString(value: LispValue | undefined): string | undefined {
  return value === undefined || value === null ? undefined : stringArgument(value);
}
