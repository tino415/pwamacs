import type { ITheme } from "@xterm/xterm";

export interface TerminalLook {
  theme: ITheme;
  fontFamily: string;
  fontSize: number;
}

const ansiNames = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const;

const fallbackFontSizePx = 13;

export function readTerminalLook(element: Element): TerminalLook {
  const style = getComputedStyle(element);
  const variable = (name: string) => style.getPropertyValue(name).trim();
  const theme: ITheme = {
    foreground: variable("--terminal-fg"),
    background: variable("--terminal-bg"),
    cursor: variable("--terminal-cursor"),
    cursorAccent: variable("--terminal-bg"),
    selectionBackground: variable("--terminal-selection"),
  };
  ansiNames.forEach((name, index) => (theme[name] = variable(`--ansi-${index}`)));
  return {
    theme,
    fontFamily: variable("--font-mono") || "monospace",
    fontSize: terminalFontSizePx(element),
  };
}

function terminalFontSizePx(element: Element): number {
  const probe = document.createElement("span");
  probe.style.fontSize = "var(--terminal-font-size)";
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  element.appendChild(probe);
  const size = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(size) && size > 0 ? size : fallbackFontSizePx;
}
