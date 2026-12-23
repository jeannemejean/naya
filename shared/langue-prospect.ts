// Dans quelle langue écrire à un prospect.
//
// Le 23 décembre 2026, Alistair McCallum (britannique, Londres), rangé dans une campagne en
// français, avait reçu cinq messages en français : seule la langue de la CAMPAGNE était lue. Or une
// campagne mélange des gens de pays différents. La langue suit donc la personne ; celle de la
// campagne ne sert que si l'on ne sait rien d'elle. Naya écrit en français ou en anglais : quelqu'un
// qui ne lit pas le français reçoit de l'anglais.
import { messageHorsLangue, normalizeLanguage, langueDeCampagne, type Language } from "./language";

/** D'où vient la langue retenue, pour le dire à l'utilisatrice. */
export type SourceLangue = "choix" | "profil" | "pays" | "campagne";
export interface LangueProspect { langue: Language | null; source: SourceLangue | null; pays?: string }

/** Clé de `leads.enriched_profile` où se garde la langue choisie à la main (ou par Claude avec elle). */
export const CLE_LANGUE = "langueMessages";

const sansAccent = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
// Le nom de la langue est écrit dans la langue du profil (« Francês », « Inglés », « Französisch »).
const FRANCAIS = /^(francais|french|frances|francese|franzosisch|frans)$/;
const ANGLAIS = /^(anglais|english|ingles|inglese|englisch|engels)$/;
const NATIF = /native|bilingu|matern|muttersprach|madrelingua/;

const PAYS_FRANCOPHONES = new Set([
  "FR", "MC", "LU", "RE", "GP", "MQ", "GF", "YT", "PM", "BL", "MF", "NC", "PF", "WF",
  "MA", "DZ", "TN", "SN", "CI", "ML", "BF", "BJ", "TG", "NE", "TD", "GN", "GA", "CG", "CD", "CF", "MG", "HT",
]);
/** Plusieurs langues, dont le français : le pays ne dit rien de la personne. */
const PAYS_PARTAGES = new Set(["CH", "BE", "CA", "CM"]);

function langueMaternelle(langues: unknown): Language | null {
  if (!Array.isArray(langues)) return null;
  const lues = langues.map((l: any) => ({ nom: sansAccent(l?.title), natif: NATIF.test(sansAccent(l?.subtitle)) })).filter((l) => l.nom);
  const natives = lues.filter((l) => l.natif);
  const fr = natives.some((l) => FRANCAIS.test(l.nom)), en = natives.some((l) => ANGLAIS.test(l.nom));
  if (fr !== en) return fr ? "fr" : "en";
  // Une autre langue maternelle, et le français cité nulle part : l'anglais.
  if (!fr && natives.length > 0 && !lues.some((l) => FRANCAIS.test(l.nom))) return "en";
  return null;
}

function paysDe(lead: any): string | null {
  const cc = lead?.enrichedProfile?.linkedin?.raw?.country_code;
  if (typeof cc === "string" && /^[a-z]{2}$/i.test(cc.trim())) return cc.trim().toUpperCase();
  const m = /^https?:\/\/([a-z]{2})\.linkedin\.com\//i.exec(String(lead?.linkedinUrl ?? ""));
  if (!m) return null;
  const sd = m[1].toUpperCase();
  return sd === "UK" ? "GB" : sd;
}

/** Langue des messages de ce prospect, et ce qui la fait retenir. PURE. */
export function langueDuProspect(lead: any, campagne: { langue?: unknown } | null | undefined): LangueProspect {
  const choix = normalizeLanguage(lead?.enrichedProfile?.[CLE_LANGUE]);
  if (choix) return { langue: choix, source: "choix" };
  const maternelle = langueMaternelle(lead?.enrichedProfile?.linkedin?.raw?.languages);
  if (maternelle) return { langue: maternelle, source: "profil" };
  const pays = paysDe(lead);
  if (pays && !PAYS_PARTAGES.has(pays)) return { langue: PAYS_FRANCOPHONES.has(pays) ? "fr" : "en", source: "pays", pays };
  const deCampagne = langueDeCampagne(campagne);
  return deCampagne ? { langue: deCampagne, source: "campagne" } : { langue: null, source: null };
}

/**
 * Langue d'un texte précis : `langue`, sauf s'il est clairement écrit dans l'autre. Sert à répondre
 * dans la langue où la personne vient d'écrire, et à accorder le pied d'un e-mail à son corps. PURE.
 */
export function langueDuTexte(texte: string | null | undefined, langue: Language | null): Language | null {
  if (!langue || !texte) return langue;
  return messageHorsLangue(texte, langue) ? (langue === "en" ? "fr" : "en") : langue;
}

/**
 * Un texte écrit par Naya dans une autre langue que celle du prospect : il ne se garde pas, il est
 * réécrit. Jamais un texte écrit à la main, ni celui d'un prospect validé (il partirait sans avoir
 * été relu), ni un texte déjà signalé pour sa langue (pas de réécriture en boucle). PURE.
 */
export function aReecrirePourLangue(
  message: { body?: string | null; edited?: boolean | null; defauts?: unknown } | null | undefined, lead: any, campagne: { langue?: unknown } | null | undefined,
): boolean {
  if (!message?.body || message.edited || lead?.validatedAt) return false;
  if (Array.isArray(message.defauts) && message.defauts.some((d: any) => d?.code === "langue")) return false;
  const { langue } = langueDuProspect(lead, campagne);
  return !!langue && messageHorsLangue(message.body, langue);
}

const NOM_LANGUE: Record<Language, string> = { fr: "français", en: "anglais" };

/** « on lui écrit en anglais (son pays : GB) », pour Claude. PURE. */
export function phraseLangue(l: LangueProspect): string {
  if (!l.langue) return "langue de ses messages : inconnue";
  const pourquoi = l.source === "choix" ? "langue choisie" : l.source === "profil" ? "les langues de son profil LinkedIn"
    : l.source === "pays" ? `son pays : ${l.pays}` : "la langue de la campagne, faute d'indice sur la personne";
  return `on lui écrit en ${NOM_LANGUE[l.langue]} (${pourquoi})`;
}
