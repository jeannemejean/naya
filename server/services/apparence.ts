import { normaliserApparence } from "@shared/saisons";
import { schemaProfilJournee } from "@shared/profil-journee";
import { choixAccueilValide } from "@shared/accueil";

// Les réglages que l'utilisatrice change elle-même. Tout le reste de la ligne (comptes d'envoi
// LinkedIn/Gmail, clé SendGrid, compteur de dépense IA, restriction LinkedIn, dates posées par
// Naya…) a ses propres routes ou n'est écrit que par le serveur : jamais par ce PATCH.
const CHAMPS_MODIFIABLES = new Set([
  "activeProjectId", "defaultView", "timezone", "language",
  "workDayStart", "workDayEnd", "workDays", "lunchBreakEnabled", "lunchBreakStart", "lunchBreakEnd",
  "bufferMin", "bufferAdjustedAt", "planningStartDate", "planningStatus",
  "currentEnergyLevel", "currentEmotionalContext", "energyUpdatedDate", "dailyBriefDismissed",
  "apparence", "profilJournee", "accueil", "constatsMasques", "messageInstructions",
]);

// Le corps du PATCH /api/preferences : champs modifiables seulement, et chacun des champs
// structurés doit être valide (saison connue, decor booléen…), jamais du libre.
export function assainirPatchPreferences(corps: unknown): Record<string, unknown> {
  if (typeof corps !== "object" || corps === null || Array.isArray(corps)) return {};
  const patch: Record<string, unknown> = Object.fromEntries(
    Object.entries(corps as Record<string, unknown>).filter(([k]) => CHAMPS_MODIFIABLES.has(k)),
  );
  // Le verrou hebdomadaire du tampon : l'écran ne peut que le lever (null), jamais poser une date.
  if (patch.bufferAdjustedAt !== undefined && patch.bufferAdjustedAt !== null) delete patch.bufferAdjustedAt;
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
