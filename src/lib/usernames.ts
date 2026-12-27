/** Parse "@a, b  c" into normalized, de-duplicated usernames (client & server safe). */
export function parseUsernames(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[\s,]+/)
        .map((s) => s.replace(/^@/, "").trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}
