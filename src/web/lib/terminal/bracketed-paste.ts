const pasteStart = "\x1b[200~";
const pasteEnd = "\x1b[201~";

export function pastedBytes(text: string, bracketed: boolean): string {
  const lines = text.replace(/\r?\n/g, "\r");
  if (!bracketed) return lines;
  return pasteStart + lines.replaceAll(pasteStart, "").replaceAll(pasteEnd, "") + pasteEnd;
}
