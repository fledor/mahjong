import type { ClassicalEntry } from "@mahjong/rules-engine";

export function classicalEntryValue(entry: ClassicalEntry): string {
  if (entry.kind === "limit") return "Limit";
  if (entry.kind === "doubles") return `×${2 ** entry.value}`;
  return `${entry.value} points`;
}
