import { describe, expect, it } from "vitest";
import {
  expandFileName,
  fileNameDirectory,
  fileNameExtension,
  fileNameNondirectory,
  folderBufferName,
  folderForMinibuffer,
  pathChips,
  splitAtLastSegment,
} from "./file-paths";
import { shortSize, timeAgo } from "./row-text";

const home = "/home/user";

describe("expandFileName", () => {
  it.each([
    ["~", "/x", "/home/user"],
    ["~/src", "/x", "/home/user/src"],
    ["notes.txt", "/home/user/src", "/home/user/src/notes.txt"],
    ["../a", "/home/user/src", "/home/user/a"],
    ["./b/", "~/src", "/home/user/src/b"],
    ["/etc//hosts", "/x", "/etc/hosts"],
    ["/..", "/x", "/"],
    ["", "/etc", "/etc"],
  ])("expands %s from %s to %s", (name, directory, expected) => {
    expect(expandFileName(name, directory, home)).toBe(expected);
  });
});

describe("folder names", () => {
  it("names a folder buffer by its base name with a slash, the home folder as ~/", () => {
    expect(folderBufferName("/home/user/src", home)).toBe("src/");
    expect(folderBufferName("/home/user", home)).toBe("~/");
    expect(folderBufferName("/", home)).toBe("/");
  });

  it("writes a folder for the minibuffer with ~ and a trailing slash", () => {
    expect(folderForMinibuffer("/home/user/src", home)).toBe("~/src/");
    expect(folderForMinibuffer("/home/user", home)).toBe("~/");
    expect(folderForMinibuffer("/etc", home)).toBe("/etc/");
    expect(folderForMinibuffer("/", home)).toBe("/");
  });

  it("makes one chip per folder from ~ or / down", () => {
    expect(pathChips("/home/user/src/app", home)).toEqual([
      { label: "~", path: "/home/user" },
      { label: "src", path: "/home/user/src" },
      { label: "app", path: "/home/user/src/app" },
    ]);
    expect(pathChips("/etc/ssh", home)).toEqual([
      { label: "/", path: "/" },
      { label: "etc", path: "/etc" },
      { label: "ssh", path: "/etc/ssh" },
    ]);
    expect(pathChips("/", home)).toEqual([{ label: "/", path: "/" }]);
  });
});

describe("file name parts", () => {
  it("splits a path like Emacs does", () => {
    expect(fileNameDirectory("/a/b.txt")).toBe("/a/");
    expect(fileNameDirectory("b.txt")).toBeUndefined();
    expect(fileNameNondirectory("/a/b.txt")).toBe("b.txt");
    expect(fileNameNondirectory("/a/")).toBe("");
    expect(fileNameExtension("/a/b.tar.GZ")).toBe("GZ");
    expect(fileNameExtension("/a/.profile")).toBeUndefined();
    expect(fileNameExtension("/a/Makefile")).toBeUndefined();
  });

  it("splits the input at its last segment", () => {
    expect(splitAtLastSegment("~/sr")).toEqual({ folderPart: "~/", segment: "sr" });
    expect(splitAtLastSegment("notes")).toEqual({ folderPart: "", segment: "notes" });
    expect(splitAtLastSegment("/etc/")).toEqual({ folderPart: "/etc/", segment: "" });
  });
});

describe("row text", () => {
  const now = Date.UTC(2026, 0, 1);

  it.each([
    [now - 10_000, "now"],
    [now - 5 * 60_000, "5 min"],
    [now - 3 * 3_600_000, "3 h"],
    [now - 2 * 86_400_000, "2 d"],
    [now - 15 * 86_400_000, "2 wk"],
    [now - 70 * 86_400_000, "2 mo"],
    [now - 800 * 86_400_000, "2 yr"],
  ])("says how long ago %d was", (modifiedMs, expected) => {
    expect(timeAgo(modifiedMs, now)).toBe(expected);
  });

  it.each([
    [512, "512 B"],
    [1536, "1.5 KB"],
    [50 * 1024, "50 KB"],
    [3 * 1024 * 1024, "3.0 MB"],
  ])("writes %d bytes as %s", (bytes, expected) => {
    expect(shortSize(bytes)).toBe(expected);
  });
});
