const YES_PHRASES = new Set([
  "yes",
  "y",
  "confirm",
  "place it",
  "place order",
  "haan",
  "ha",
  "hanji",
  "ok go ahead",
  "go ahead",
  "do it",
  "proceed",
]);

export function classifyYes(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes("?")) return false;
  const normalized = trimmed.toLowerCase().replace(/[!.,]+$/, "").trim();
  return YES_PHRASES.has(normalized);
}

export function extractSessionAllergens(text: string): string[] {
  const found = new Set<string>();
  const lower = text.toLowerCase();

  const patterns = [
    /\bno\s+([a-z_]+(?:\s+nuts?)?)\b/g,
    /\ballergic\s+to\s+([a-z_]+(?:\s+nuts?)?)\b/g,
    /\bavoid\s+([a-z_]+(?:\s+nuts?)?)\b/g,
    /\b([a-z_]+)-free\b/g,
  ];

  const stopWords = new Set([
    "thanks",
    "thank",
    "worries",
    "problem",
    "way",
    "more",
    "sugar",
    "spice",
    "spicy",
    "garlic",
    "onion",
  ]);

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      const term = m[1].trim();
      if (term && !stopWords.has(term)) {
        found.add(term === "nut" ? "nuts" : term);
      }
    }
  }

  return Array.from(found);
}
