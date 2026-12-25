import { abbreviateHome, asDirectory, baseName, expandHome, joinPath } from "../machine/paths";

export function expandFileName(name: string, directory: string, home: string): string {
  const withHome = expandHome(name, home);
  if (withHome.startsWith("/")) return normalized(withHome);
  return normalized(joinPath(expandHome(directory, home), withHome));
}

export function folderBufferName(folder: string, home: string): string {
  if (folder === "/") return "/";
  if (asDirectory(folder) === asDirectory(home)) return "~/";
  return `${baseName(folder)}/`;
}

export function folderForMinibuffer(folder: string, home: string): string {
  if (folder === "/") return "/";
  return asDirectory(abbreviateHome(folder, home));
}

export interface PathChip {
  label: string;
  path: string;
}

export function pathChips(folder: string, home: string): PathChip[] {
  const insideHome = folderForMinibuffer(folder, home).startsWith("~");
  const start: PathChip = insideHome ? { label: "~", path: home } : { label: "/", path: "/" };
  const rest = insideHome ? folder.slice(asDirectory(home).length) : folder;
  const chips = [start];
  for (const segment of rest.split("/").filter((part) => part !== "")) {
    const parent = chips[chips.length - 1]!.path;
    chips.push({ label: segment, path: joinPath(parent, segment) });
  }
  return chips;
}

export function fileNameDirectory(path: string): string | undefined {
  const lastSlash = path.lastIndexOf("/");
  return lastSlash < 0 ? undefined : path.slice(0, lastSlash + 1);
}

export function fileNameNondirectory(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function fileNameExtension(path: string): string | undefined {
  const name = fileNameNondirectory(path);
  const lastDot = name.lastIndexOf(".");
  return lastDot <= 0 ? undefined : name.slice(lastDot + 1);
}

export function splitAtLastSegment(input: string): { folderPart: string; segment: string } {
  const lastSlash = input.lastIndexOf("/");
  return { folderPart: input.slice(0, lastSlash + 1), segment: input.slice(lastSlash + 1) };
}

function normalized(absolutePath: string): string {
  const segments: string[] = [];
  for (const segment of absolutePath.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return `/${segments.join("/")}`;
}
