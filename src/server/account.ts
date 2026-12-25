import { homedir } from "node:os";
import { resolve } from "node:path";
import type { Environment } from "./config";

export interface Account {
  home: string;
  shell: string;
}

export function currentAccount(environment: Environment = process.env): Account {
  return {
    home: resolve(homedir()),
    shell: environment.SHELL || "/bin/bash",
  };
}
