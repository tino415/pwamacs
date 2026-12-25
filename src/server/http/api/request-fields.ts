import { invalidRequest } from "./api-failure";

export type Fields = Record<string, unknown>;

export function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringField(fields: Fields, name: string): string {
  const value = fields[name];
  if (typeof value !== "string") throw invalidRequest(`${name} must be a string.`);
  return value;
}

export function optionalStringField(fields: Fields, name: string): string | undefined {
  return fields[name] === undefined ? undefined : stringField(fields, name);
}

export function booleanField(fields: Fields, name: string): boolean {
  const value = fields[name];
  if (typeof value !== "boolean") throw invalidRequest(`${name} must be true or false.`);
  return value;
}

export function optionalNumberField(fields: Fields, name: string): number | undefined {
  const value = fields[name];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw invalidRequest(`${name} must be a number.`);
  }
  return value;
}

export function stringArrayField(fields: Fields, name: string): string[] {
  const value = fields[name];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw invalidRequest(`${name} must be a list of strings.`);
  }
  return value;
}
