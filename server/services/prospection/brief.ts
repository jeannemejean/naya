/**
 * Brief stratégique par prospect : rédigé UNE fois après l'enrichissement, il pilote toute
 * la séquence.
 *  - déclencheur : le fait réel et daté qui justifie d'écrire maintenant ;
 *  - preuve : au plus une preuve validée de la bibliothèque du projet ;
 *  - raison : pourquoi lui, pourquoi maintenant, pourquoi nous ;
 *  - proposition : ce qu'on apporte (une preuve, une idée, un échange) ;
 *  - angles : un angle par touche, décidé à l'avance (la variété est prévue, pas corrigée).
 *
 * Sans déclencheur réel, AUCUN message n'est rédigé : le prospect est « à compléter ».
 * Une note de l'utilisatrice sur le prospect (« vu au salon X ») sert alors de déclencheur.
 *
 * Les fonctions parse/lire/éditer sont PURES et testées ; genererBrief orchestre les appels.
 */
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { serpSearch, serpConfigured } from "../serp";
import { logProspectionUsage } from "../prospection-access";
import { normaliserTexte } from "../sequence-distinct";
import { texteDePreuve } from "./preuves";
import { noteUtilisatrice } from "./textes";
import type { ProjectProof } from "@shared/schema";
import { langueDeCampagne } from "@shared/language";
import { langueDuProspect } from "@shared/langue-prospect";

export interface Declencheur { fait: string; source: string; url?: string; date?: string }
export type TypeProposition = "preuve" | "idee" | "echange";

export interface BriefProspect {
  declencheur: Declencheur | null;
  preuveId: number | null;
  raison: string;
  proposition: { type: TypeProposition; contenu: string };
  angles: string[];
  langue: string;
  registre: "vous" | "tu";
  genereLe: string;
  edite: boolean;
}

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function lireDeclencheur(d: any): Declencheur | null {
  const fait = txt(d?.fait, 400);
  if (!fait || !noteUtilisatrice(fait)) return null;
  const out: Declencheur = { fait, source: txt(d?.source, 60) || "inconnue" };
  const url = txt(d?.url, 500);
  if (/^https?:\/\//i.test(url)) out.url = url;
  const date = txt(d?.date, 30);
  if (date) out.date = date;
  return out;
}

function lireAngles(a: unknown, nbTouches: number, repli: string): string[] {
  const vus = new Set<string>();
  const out: string[] = [];
  for (const x of Array.isArray(a) ? a : []) {
    const t = txt(x, 200);
    const k = normaliserTexte(t);
    if (!t || vus.has(k)) continue;
    vus.add(k);
    out.push(t);
    if (out.length >= Math.max(1, nbTouches)) break;
  }
  if (out.length === 0 && repli) out.push(repli);
  return out;
}

/**
 * Fraîcheur du déclencheur (30 nov. 2026, après des messages envoyés en novembre qui citaient
 * « le printemps 2025 » ou un post de 2021). Un fait n'est une raison d'écrire MAINTENANT que
 * s'il est daté et récent. Fenêtres reprises des pratiques de prospection relevées (actualité de
 * marque : 90 jours au plus ; post, nomination, observation du compte : 60 jours), à recalibrer
 * sur les réponses réelles. Date inconnue = périmé. La note de l'utilisatrice reste toujours
 * valable : c'est elle qui l'a vérifiée.
 */
export const FRAICHEUR_JOURS: Record<string, number> = { post: 60, profil: 60, observation: 60, actualite: 90, site: 90, notre_post: 30 };
const FRAICHEUR_DEFAUT = 90;
const JOUR_MS = 86_400_000;

const MOIS: Record<string, number> = {
  janv: 0, janvier: 0, jan: 0, january: 0, fevr: 1, fev: 1, fevrier: 1, feb: 1, february: 1, mars: 2, mar: 2, march: 2,
  avr: 3, avril: 3, apr: 3, april: 3, mai: 4, may: 4, juin: 5, jun: 5, june: 5, juil: 6, juillet: 6, jul: 6, july: 6,
  aout: 7, aug: 7, august: 7, sept: 8, sep: 8, septembre: 8, september: 8, oct: 9, octobre: 9, october: 9,
  nov: 10, novembre: 10, november: 10, dec: 11, decembre: 11, december: 11,
};
const UNITES: Record<string, number> = {
  h: 1 / 24, heure: 1 / 24, heures: 1 / 24, hour: 1 / 24, hours: 1 / 24, jour: 1, jours: 1, day: 1, days: 1,
  semaine: 7, semaines: 7, week: 7, weeks: 7, mois: 30, month: 30, months: 30, an: 365, ans: 365, year: 365, years: 365,
};

/** PURE : la date d'un déclencheur (ISO, « 18 juin 2025 », « janv. 2021 », « 2025 », « il y a 3 jours »), ou null. */
export function dateDuDeclencheur(brut: string | null | undefined, aujourdhui: Date): Date | null {
  const s = (brut ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!s.trim()) return null;
  const rel = s.match(/(?:il y a\s+)?(\d+)\s*(h|heures?|jours?|semaines?|mois|ans?|hours?|days?|weeks?|months?|years?)\b(?:\s+ago)?/);
  if (rel && (/il y a/.test(s) || /ago/.test(s))) return new Date(aujourdhui.getTime() - Number(rel[1]) * UNITES[rel[2]] * JOUR_MS);
  const iso = s.match(/\b(20\d{2}|19\d{2})-(\d{2})(?:-(\d{2}))?/);
  if (iso) {
    const [a, m] = [Number(iso[1]), Number(iso[2]) - 1];
    // Mois sans jour : le dernier jour du mois (lecture la plus favorable).
    return iso[3] ? new Date(Date.UTC(a, m, Number(iso[3]))) : new Date(Date.UTC(a, m + 1, 0));
  }
  const fr = s.match(/(?:\b(\d{1,2})(?:er)?\s+)?\b([a-z]+)\.?\s+(\d{4})\b/);
  if (fr && fr[2] in MOIS) {
    const [a, m] = [Number(fr[3]), MOIS[fr[2]]];
    return fr[1] ? new Date(Date.UTC(a, m, Number(fr[1]))) : new Date(Date.UTC(a, m + 1, 0));
  }
  const annee = s.match(/\b(20\d{2}|19\d{2})\b/);
  if (annee) return new Date(Date.UTC(Number(annee[1]), 11, 31));
  return null;
}

/** PURE : le déclencheur est-il une raison d'écrire aujourd'hui ? */
export function declencheurFrais(d: Declencheur | null | undefined, aujourdhui: Date): boolean {
  if (!d?.fait) return false;
  // La note de Jeanne, ou la campagne quand elle a gardé quelqu'un sans fait précis : sa décision.
  if (d.source === "note" || d.source === "campagne") return true;
  const date = dateDuDeclencheur(d.date, aujourdhui);
  if (!date) return false;
  const fenetre = FRAICHEUR_JOURS[d.source] ?? FRAICHEUR_DEFAUT;
  return (aujourdhui.getTime() - date.getTime()) / JOUR_MS <= fenetre;
}

/** PURE : un brief stocké dont le déclencheur a vieilli (sans déclencheur : rien à rafraîchir). */
export function briefPerime(b: BriefProspect | null | undefined, aujourdhui: Date): boolean {
  return !!b?.declencheur && !declencheurFrais(b.declencheur, aujourdhui);
}

/**
 * PURE : réponse de l'IA → brief, borné et vérifié (preuve uniquement parmi `preuvesValides`).
 * Avec `aujourdhui`, un déclencheur périmé est écarté (le prospect reste « à compléter »).
 */
export function parseBrief(raw: string, preuvesValides: number[], nbTouches: number, aujourdhui?: Date): BriefProspect {
  let o: any = {};
  try { o = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] || raw); } catch { o = {}; }
  let declencheur = lireDeclencheur(o?.declencheur);
  if (declencheur && aujourdhui && !declencheurFrais(declencheur, aujourdhui)) declencheur = null;
  const preuveId = Number.isInteger(o?.preuveId) && preuvesValides.includes(o.preuveId) ? o.preuveId : null;
  const type: TypeProposition = ["preuve", "idee", "echange"].includes(o?.proposition?.type) ? o.proposition.type : "echange";
  return {
    declencheur,
    preuveId,
    raison: txt(o?.raison, 400),
    proposition: { type: type === "preuve" && preuveId == null ? "idee" : type, contenu: txt(o?.proposition?.contenu, 400) },
    angles: lireAngles(o?.angles, nbTouches, declencheur?.fait ?? ""),
    langue: txt(o?.langue, 10) || "fr",
    registre: o?.registre === "tu" ? "tu" : "vous",
    genereLe: new Date().toISOString(),
    edite: false,
  };
}

/** PURE : brief stocké (jsonb ou chaîne) → brief, ou null. */
export function lireBrief(v: unknown): BriefProspect | null {
  let o: any = v;
  if (typeof v === "string") { try { o = JSON.parse(v); } catch { return null; } }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  if (!("angles" in o) && !("declencheur" in o)) return null;
  return {
    declencheur: lireDeclencheur(o.declencheur),
    preuveId: Number.isInteger(o.preuveId) ? o.preuveId : null,
    raison: txt(o.raison, 400),
    proposition: { type: ["preuve", "idee", "echange"].includes(o?.proposition?.type) ? o.proposition.type : "echange", contenu: txt(o?.proposition?.contenu, 400) },
    angles: lireAngles(o.angles, 12, ""),
    langue: txt(o.langue, 10) || "fr",
    registre: o.registre === "tu" ? "tu" : "vous",
    genereLe: txt(o.genereLe, 40),
    edite: o.edite === true,
  };
}

export function briefActionnable(b: BriefProspect | null | undefined): b is BriefProspect {
  return !!b?.declencheur?.fait;
}

export function angleDeTouche(b: BriefProspect, index: number): string {
  if (b.angles.length === 0) return b.declencheur?.fait ?? "";
  return b.angles[Math.min(Math.max(0, index), b.angles.length - 1)];
}

export type EditionBrief = Partial<Pick<BriefProspect, "raison" | "angles" | "preuveId" | "registre">> & {
  declencheur?: { fait: string; source?: string; url?: string; date?: string } | null;
  proposition?: { type?: string; contenu?: string };
};

/** PURE : modification par l'utilisatrice (route PATCH /api/leads/:id/brief). */
export function appliquerEditionBrief(
  actuel: BriefProspect | null, e: EditionBrief, preuvesValides: number[],
): { ok: true; brief: BriefProspect } | { ok: false; erreur: string } {
  const base: BriefProspect = actuel ?? {
    declencheur: null, preuveId: null, raison: "", proposition: { type: "echange", contenu: "" },
    angles: [], langue: "fr", registre: "vous", genereLe: new Date().toISOString(), edite: false,
  };
  const b: BriefProspect = { ...base, edite: true };
  if (e.declencheur !== undefined) b.declencheur = e.declencheur ? lireDeclencheur({ source: "note", ...e.declencheur }) : null;
  if (e.raison !== undefined) b.raison = txt(e.raison, 400);
  if (e.angles !== undefined) b.angles = lireAngles(e.angles, 12, "");
  if (e.registre !== undefined) b.registre = e.registre === "tu" ? "tu" : "vous";
  if (e.preuveId !== undefined) {
    if (e.preuveId !== null && !preuvesValides.includes(e.preuveId)) return { ok: false, erreur: "preuve_inconnue" };
    b.preuveId = e.preuveId;
  }
  if (e.proposition !== undefined) {
    const type = ["preuve", "idee", "echange"].includes(e.proposition.type as string) ? (e.proposition.type as TypeProposition) : b.proposition.type;
    b.proposition = { type, contenu: e.proposition.contenu !== undefined ? txt(e.proposition.contenu, 400) : b.proposition.contenu };
  }
  if (b.angles.length === 0 && b.declencheur) b.angles = [b.declencheur.fait];
  return { ok: true, brief: b };
}

/** Ce que l'IA écrit quand elle n'a rien trouvé : à ne pas redonner au rédacteur comme un angle. */
const AVEU = /d[ée]clencheur|aucune? (?:fait|[ée]v[ée]nement|actualit)|impossible|no (?:recent|verifiable) /i;

/**
 * PURE : Jeanne garde ou rajoute quelqu'un. Sa raison (`note`), ou la campagne quand elle n'en donne
 * pas, devient le fait de départ. `proteger` : profil pas encore lu, sa lecture ne doit pas l'écraser.
 */
export function deciderBrief(
  actuel: BriefProspect | null, d: { source: "note" | "campagne"; fait: string }, o: { raison?: string | null; proteger?: boolean; maintenant: Date },
): BriefProspect {
  const fait = txt(d.fait, 400);
  const gardes = (actuel?.angles ?? []).filter((a) => !AVEU.test(a));
  const angles = d.source === "note" ? [txt(fait, 200), ...gardes] : gardes.length ? gardes : [txt(fait, 200)];
  return {
    preuveId: null, langue: "fr", registre: "vous", ...actuel,
    declencheur: { fait, source: d.source },
    raison: txt(o.raison, 400) || (actuel && !AVEU.test(actuel.raison) ? actuel.raison : ""),
    proposition: actuel?.proposition ?? { type: "echange", contenu: "" },
    angles: lireAngles(angles, 12, ""),
    genereLe: o.maintenant.toISOString(),
    edite: o.proteger === true || actuel?.edite === true,
  };
}

/** Une recherche d'actualité sur l'entreprise du prospect (au plus un appel, jamais bloquant). */
async function actualiteEntreprise(
  userId: string, company: string, campaignId: number, leadId: number, marche: { langue: string; pays?: string },
): Promise<string> {
  if (!company || !serpConfigured()) return "";
  try {
    const res = await serpSearch(`"${company}"`, userId, { vertical: "news", freshness: "trimestre", ...marche });
    await logProspectionUsage(userId, "bright_data_search", { prospectId: leadId, campaignId }).catch(() => {});
    return res.slice(0, 5).map((r) => `- ${r.title}${r.publishedAtRaw ? ` (${r.publishedAtRaw})` : ""} ${r.link}${r.description ? `\n  ${r.description}` : ""}`).join("\n");
  } catch {
    return "";
  }
}

export async function genererBrief(userId: string, args: {
  lead: any; campaign: any; projectId: number | null; enrichText: string; audit: Record<string, string>;
  preuves: ProjectProof[]; nbTouches: number;
  /** Chantier C : l'idée d'un de nos posts (regard, coulisses) auquel la personne a réagi. */
  angleNotrePost?: string | null;
}): Promise<BriefProspect> {
  const { lead, campaign } = args;
  // Le brief porte la langue du prospect, jamais celle que le modèle devine. L'actualité de son
  // entreprise, elle, se cherche dans la langue et le pays de la campagne (son marché).
  const { langue } = langueDuProspect(lead, campaign);
  const pays = /^[a-z]{2}$/i.test(String(campaign?.marche ?? "")) ? String(campaign.marche).toLowerCase() : undefined;
  const actu = await actualiteEntreprise(userId, lead?.company || "", campaign?.id, lead?.id, { langue: langueDeCampagne(campaign) ?? "fr", ...(pays ? { pays } : {}) });
  const preuves = args.preuves.filter((p) => p.status === "validated");
  const note = noteUtilisatrice(lead?.notes);
  const aujourdhui = new Date();
  const jour = aujourdhui.toISOString().slice(0, 10);
  const collecte = lead?.enrichedAt ? new Date(lead.enrichedAt).toISOString().slice(0, 10) : jour;

  const prompt = `AUJOURD'HUI : ${jour}.
Tu prépares le BRIEF d'une prise de contact, pas le message. Tu décides : pourquoi écrire à cette personne MAINTENANT, avec quoi, et sous quels angles successifs.

PROSPECT : ${lead?.name || ""}, ${lead?.role || ""} chez ${lead?.company || "?"}
CAMPAGNE : ${campaign?.name || ""}
Objectif : ${campaign?.campaignBrief || "non précisé"}
Offre mise en avant : ${campaign?.offer || "non précisée"}

CE QU'ON SAIT DU PROSPECT
${args.enrichText || "(peu de données)"}

AUDIT
${Object.entries(args.audit || {}).map(([k, v]) => `${k} : ${v}`).join("\n") || "(aucun)"}

ACTUALITÉ RÉCENTE DE L'ENTREPRISE
${actu || "(rien trouvé)"}
${note ? `\nNOTE DE L'UTILISATRICE SUR CE PROSPECT (fait vérifié, utilisable comme déclencheur) : ${note}\n` : ""}${args.angleNotrePost ? `\nNOTRE POST : cette personne a réagi à l'un de nos posts, dont l'idée est : « ${args.angleNotrePost} ». Cette idée peut servir d'angle. Ne mentionne JAMAIS la réaction elle-même (like, commentaire, abonnement). Un fait du côté du prospect reste un meilleur déclencheur s'il existe.\n` : ""}
PREUVES DISPONIBLES (réalisations réelles de l'utilisatrice ; choisis-en au plus une, la plus proche de ce prospect, ou aucune)
${preuves.length ? preuves.map((p) => `[id ${p.id}]\n${texteDePreuve(p)}`).join("\n\n") : "(aucune preuve validée)"}

RÈGLES
- Le déclencheur est un fait RÉEL, précis, nommé et RÉCENT, présent ci-dessus. Par ordre de préférence :
  1. un événement daté : lancement, collection, campagne, ouverture, collaboration, nomination, publication (source "actualite", "post", "site" ou "profil") ;
  2. une observation précise et vérifiable sur l'état ACTUEL de sa présence (ce que montre son compte ou son site aujourd'hui), source "observation", datée du jour de la collecte (${collecte}) ;
  3. la note de l'utilisatrice (source "note").
- FRAÎCHEUR : un événement de plus de 90 jours (60 pour un post ou une nomination) ne compte pas, même s'il est intéressant. "date" est OBLIGATOIRE, au format AAAA-MM-JJ (ou AAAA-MM). Une date inconnue = pas de déclencheur.
- Ne prends jamais une saison, une année ou une campagne passée pour une actualité (en ${jour.slice(0, 4)}, « le printemps ${Number(jour.slice(0, 4)) - 1} » est du passé).
- Un intitulé de poste, un parcours, une année de création, un positionnement de marque NE SONT PAS des déclencheurs.
- Si rien ne remplit ces conditions, mets "declencheur": null. N'invente jamais.
- La raison tient en une phrase : pourquoi lui, pourquoi maintenant, pourquoi nous.
- La proposition est concrète : "preuve" (si une preuve est choisie), "idee" (une idée précise pour SA marque), ou "echange".
- Prévois ${args.nbTouches} angles DIFFÉRENTS, un par touche, dans l'ordre (le premier exploite le déclencheur).
- ${langue ? `Langue : "${langue}", celle du prospect.` : "Langue : celle du prospect."} Registre : "vous" sauf indice clair de tutoiement.

Réponds UNIQUEMENT avec ce JSON :
{"declencheur":{"fait":"...","source":"actualite|post|site|profil|observation|note","url":"...","date":"AAAA-MM-JJ"},"preuveId":null,"raison":"...","proposition":{"type":"preuve|idee|echange","contenu":"..."},"angles":["..."],"langue":"${langue ?? "fr"}","registre":"vous"}`;

  const raw = await callClaudeWithContext({
    userId, projectId: args.projectId, userMessage: prompt,
    model: CLAUDE_MODELS.smart, max_tokens: 1200, temperature: 0.3, destinataire: "tiers",
  });
  const brief = parseBrief(raw, preuves.map((p) => p.id), args.nbTouches, aujourdhui);
  if (langue) brief.langue = langue;
  // Filet : une note de l'utilisatrice est un déclencheur réel, même si le modèle l'a ignorée.
  if (!brief.declencheur && note) {
    brief.declencheur = { fait: note.slice(0, 400), source: "note" };
    if (brief.angles.length === 0) brief.angles = [brief.declencheur.fait];
  }
  return brief;
}
