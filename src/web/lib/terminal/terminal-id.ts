export function newTerminalId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return "t-" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
