/** Langue donnée à Whisper : celle de l'interface (fr ou en), le français par défaut (app mobile). */
export function langueWhisper(v: unknown): "fr" | "en" {
  return typeof v === "string" && /^en\b/i.test(v.trim()) ? "en" : "fr";
}
