export type DemoProfile = "parent" | "staff";

export function demoProfile(value: string | null | undefined): DemoProfile | null {
  return value === "parent" || value === "staff" ? value : null;
}
