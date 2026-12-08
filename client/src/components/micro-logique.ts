// Micro du navigateur (chantier B) : le format d'enregistrement que Whisper sait lire, et
// l'ajout d'une dictée au texte déjà saisi. PUR.
const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

export function formatEnregistrement(supporte: (type: string) => boolean): string | null {
  return FORMATS.find((f) => { try { return supporte(f); } catch { return false; } }) ?? null;
}

export function ajouterDictee(actuel: string, dicte: string): string {
  const a = actuel.trim(), d = dicte.trim();
  if (!d) return a;
  return a ? `${a} ${d}` : d;
}
