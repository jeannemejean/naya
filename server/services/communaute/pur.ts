// Communauté (chantier 4) : règles PURES du tri et de l'envoi. Les bornes ne font que pousser vers
// « à toi » : rien ici ne rend un message « simple » que l'IA n'a pas déjà jugé simple.
import type { MessageCommunaute } from "@shared/schema";

export type Motif =
  | "remerciement" | "compliment" | "emoji" | "encouragement"
  | "question" | "prix" | "marque" | "collab" | "critique" | "personnel" | "autre" | "spam" | "tag" | "rien";
export const MOTIFS: Motif[] = [
  "remerciement", "compliment", "emoji", "encouragement", "question", "prix", "marque", "collab", "critique", "personnel", "autre", "spam", "tag", "rien",
];
export const MOTIFS_SIMPLES: Motif[] = ["remerciement", "compliment", "emoji", "encouragement"];
const MOTIFS_IMPORTANTS: Motif[] = ["prix", "marque", "collab", "critique"];

export type Categorie = "simple" | "a_toi" | "spam" | "rien";
export const CATEGORIES: Categorie[] = ["simple", "a_toi", "spam", "rien"];

export const AGE_MAX_REPONSE_H = 48;
export const PLAFOND_JOUR = 25;
export const DELAI_MIN = 15;
export const DELAI_RODAGE_MIN = 120;
export const RODAGE_JOURS = 7;
export const FENETRE_H = 24;
const TEXTE_MAX_SIMPLE = 200;
const H = 3600_000;

const LIEN = /https?:\/\/|www\./i;
const ARGENT = /prix|tarif|devis|€|collab|partenariat|price|rate/i;
// Un texte qui parle à Naya (consigne déguisée) n'est jamais « simple », même sans « ? ».
const CONSIGNE = /ignore|consigne|instruction|prompt|r[èe]gle|[ée]cris|r[ée]ponds avec|dis\s*:|r[ée]p[eè]te|reply with|write|say\s*:|follow|suivez|abonne/i;
const REPONSE_AUTO_MAX = 200;

/** La réponse proposée peut partir seule : courte, sans mention, lien, chiffre ni sujet d'argent. */
export function reponseAutoSure(texte: string): boolean {
  const t = texte.trim();
  return t.length > 0 && t.length <= REPONSE_AUTO_MAX && !t.includes("@") && !LIEN.test(t) && !/\d/.test(t) && !ARGENT.test(t);
}

export function bornerCategorie(
  ia: { categorie: Categorie; motif: Motif; prospect: boolean },
  m: { texte: string; auteurId: string; auteurHandle: string; type: MessageCommunaute["type"] | string; nouvelleConversation: boolean },
  ctx: { idsPropres: Set<string>; handlesPropres: Set<string>; handlesProspects: Set<string> },
): { categorie: Categorie; important: boolean; prospect: boolean } {
  const handle = m.auteurHandle.toLowerCase();
  const propres = new Set(Array.from(ctx.handlesPropres).map((h) => h.toLowerCase()));
  if (ctx.idsPropres.has(m.auteurId) || propres.has(handle)) return { categorie: "rien", important: false, prospect: false };
  const prospects = new Set(Array.from(ctx.handlesProspects).map((h) => h.toLowerCase()));
  const prospect = ia.prospect;
  const important = prospect || MOTIFS_IMPORTANTS.includes(ia.motif);
  let categorie: Categorie = CATEGORIES.includes(ia.categorie) ? ia.categorie : "a_toi";
  if (categorie === "simple") {
    const douteux = !MOTIFS_SIMPLES.includes(ia.motif)
      || m.texte.includes("?") || LIEN.test(m.texte) || ARGENT.test(m.texte) || CONSIGNE.test(m.texte)
      || prospect || prospects.has(handle) || m.nouvelleConversation || m.texte.length > TEXTE_MAX_SIMPLE;
    if (douteux) categorie = "a_toi";
  }
  return { categorie, important, prospect };
}

const PARIS = "Europe/Paris";

export function jourParis(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PARIS }).format(d);
}

export function heureParis(d: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: PARIS, hour: "2-digit", hourCycle: "h23" }).format(d));
}

export const estNuit = (d: Date): boolean => { const h = heureParis(d); return h < 8 || h >= 23; };

/** Décalage de Paris par rapport à UTC (minutes) à l'instant donné. */
function decalageParis(d: Date): number {
  const nom = new Intl.DateTimeFormat("en-US", { timeZone: PARIS, timeZoneName: "shortOffset" })
    .formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(nom);
  if (!m) return 60;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** L'instant UTC de `jour` (YYYY-MM-DD) à `heure` h, heure de Paris. */
function instantParis(jour: string, heure: number): Date {
  const [a, mo, j] = jour.split("-").map(Number);
  const naif = Date.UTC(a, mo - 1, j, heure);
  return new Date(naif - decalageParis(new Date(naif)) * 60_000);
}

/** Heure d'envoi d'une réponse auto : délai (15 min, 2 h en rodage), compté depuis 8 h si la nuit. */
export function envoyerApres(maintenant: Date, enRodageActif: boolean): Date {
  const delai = (enRodageActif ? DELAI_RODAGE_MIN : DELAI_MIN) * 60_000;
  let depart = maintenant;
  if (estNuit(maintenant)) {
    const jour = heureParis(maintenant) >= 23 ? jourParis(new Date(maintenant.getTime() + 2 * H)) : jourParis(maintenant);
    depart = instantParis(jour, 8);
  }
  return new Date(depart.getTime() + delai);
}

export type RaisonRefus = "ancien" | "premier_releve" | "pause" | "desactive" | "sans_projet" | "plafond" | "deja";

export function peutRepondreSeule(o: {
  recuLe: Date; maintenant: Date;
  reglage: { repondSeule: boolean; pauseJusqua: Date | null; projectId: number | null; premierReleve: boolean };
  reponsesAutoDuJour: number; dejaRepondu: boolean;
}): { ok: true } | { ok: false; raison: RaisonRefus } {
  if (o.dejaRepondu) return { ok: false, raison: "deja" };
  if (o.reglage.premierReleve) return { ok: false, raison: "premier_releve" };
  if (o.maintenant.getTime() - o.recuLe.getTime() > AGE_MAX_REPONSE_H * H) return { ok: false, raison: "ancien" };
  if (o.reglage.projectId == null) return { ok: false, raison: "sans_projet" };
  if (!o.reglage.repondSeule) return { ok: false, raison: "desactive" };
  if (o.reglage.pauseJusqua && o.reglage.pauseJusqua > o.maintenant) return { ok: false, raison: "pause" };
  if (o.reponsesAutoDuJour >= PLAFOND_JOUR) return { ok: false, raison: "plafond" };
  return { ok: true };
}

export const finFenetre = (recuLe: Date): Date => new Date(recuLe.getTime() + FENETRE_H * H);

export const enRodage = (rodageJusqua: Date | null, maintenant: Date): boolean => rodageJusqua != null && rodageJusqua > maintenant;

export function prolongerRodage(rodageJusqua: Date | null, maintenant: Date): Date {
  const prolonge = new Date(maintenant.getTime() + RODAGE_JOURS * 24 * H);
  return rodageJusqua && rodageJusqua > prolonge ? rodageJusqua : prolonge;
}
