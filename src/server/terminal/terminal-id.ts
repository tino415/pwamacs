const terminalIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

export function isTerminalId(value: unknown): value is string {
  return typeof value === "string" && terminalIdPattern.test(value);
}
