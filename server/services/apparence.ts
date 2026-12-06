import { normaliserApparence } from "@shared/saisons";
import { schemaProfilJournee } from "@shared/profil-journee";
import { choixAccueilValide } from "@shared/accueil";

// Le corps du PATCH /api/preferences est écrit tel quel en base : on ne laisse
// passer qu'une apparence valide (saison connue, decor booléen), jamais du libre.
export function assainirPatchPreferences(corps: unknown): Record<string, unknown> {
  if (typeof corps !== "object" || corps === null || Array.isArray(corps)) return {};
  const patch: Record<string, unknown> = { ...(corps as Record<string, unknown>) };
  if ("apparence" in patch) patch.apparence = normaliserApparence(patch.apparence);
  // Profil de journée : seulement s'il est valide (lu par le rangement du matin).
  if ("profilJournee" in patch) {
    const p = schemaProfilJournee.safeParse(patch.profilJournee);
    if (p.success) patch.profilJournee = p.data; else delete patch.profilJournee;
  }
  // Choix de l'accueil (cartes de chiffres, plateforme favorite) : valide ou null (retour aux défauts).
  if ("accueil" in patch && patch.accueil !== null && !choixAccueilValide(patch.accueil)) delete patch.accueil;
  // Atelier v2 : constats « Pas maintenant » (clé → date ISO de fin de masquage).
  if ("constatsMasques" in patch && patch.constatsMasques !== null && !constatsMasquesValides(patch.constatsMasques)) delete patch.constatsMasques;
  return patch;
}

function constatsMasquesValides(v: unknown): v is Record<string, string> {
  return !!v && typeof v === "object" && !Array.isArray(v)
    && Object.entries(v as Record<string, unknown>).every(([k, d]) => k.length <= 120 && typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d));
}
