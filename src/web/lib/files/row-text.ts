const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const week = 7 * day;
const month = 30 * day;
const year = 365 * day;

export function timeAgo(modifiedMs: number, nowMs: number): string {
  const elapsed = Math.max(0, nowMs - modifiedMs);
  if (elapsed < minute) return "now";
  if (elapsed < hour) return `${Math.floor(elapsed / minute)} min`;
  if (elapsed < day) return `${Math.floor(elapsed / hour)} h`;
  if (elapsed < week) return `${Math.floor(elapsed / day)} d`;
  if (elapsed < month) return `${Math.floor(elapsed / week)} wk`;
  if (elapsed < year) return `${Math.floor(elapsed / month)} mo`;
  return `${Math.floor(elapsed / year)} yr`;
}

const units = ["KB", "MB", "GB", "TB"];

export function shortSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value < 10 ? value.toFixed(1) : Math.round(value).toString();
  return `${rounded} ${units[unit]}`;
}
