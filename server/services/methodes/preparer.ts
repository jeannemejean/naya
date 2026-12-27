/**
 * Préparer le plan à rebours d'un objectif (spec 2026-12-02, §2 ; décisions 3 et 9).
 *  1. Choisir la méthode de la bibliothèque, ou en construire une provisoire (non sourcée).
 *  2. Lire dans le contexte de la personne son point de départ et ses leviers propres
 *     (prise de parole, créneaux réguliers…), toujours marqués non sourcés.
 *  3. Fixer l'échéance : celle de l'objectif, sinon celle que propose la méthode.
 * Le résultat (`PlanPrepare`) est sérialisable : ce sont les arguments de la proposition, et la
 * frise s'en recalcule à l'identique (`friseDuPlan`).
 */
import { z } from "zod";
import { db } from "../../db";
import { and, eq } from "drizzle-orm";
import { recurringRituals } from "@shared/schema";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { aujourdhuiParis } from "../repack-from";
import type { Facon } from "@shared/strategie/types";
import { jsonDe } from "../fil/json-ia";
import { BIBLIOTHEQUE } from "./bibliotheque";
import { choisirMethode, depsChoix, type DepsChoix } from "./choisir";
import { adapterAuPointDeDepart } from "./adapter";
import { appliquerReglages, construireFrise, echeanceProposee, retirerEtapes, type Frise, type Reglage } from "./frise";
import { validerMethode } from "./valider";
import { CONDITIONS, FAMILLES, MODULES, schemaLevier, schemaMethode, type Famille, type Levier, type Methode, type PointDeDepart } from "./types";

export interface ObjectifAPlanifier {
  userId: string; projectId: number; objectifId: number;
  titre: string; description: string | null; dueDate: Date | null;
}

export interface PlanPrepare {
  methodeId: string; methodeVersion: number; provisoire: boolean; methode: Methode | null;
  pointDeDepart: PointDeDepart; ajouts: Levier[]; reglages: Reglage[];
  echeance: string; echeanceProposee: boolean; aujourdhui: string;
  /** Tâches de méthode retirées par la personne : jamais créées. */
  retirees?: string[];
}

export type DepsPreparer = DepsChoix & {
  demanderJSON: (a: { userId: string; projectId: number; consigne: string }) => Promise<string>;
  ritualsActifs: (userId: string) => Promise<{ titre: string; indispensable: boolean }[]>;
};

/** Une stratégie (spec 2026-12-27) : une seule façon d'y arriver, choisie par la personne, et les heures qu'elle y met. */
export interface OptionsPlan { facon?: Facon; famille?: Famille | null; heures?: number; /** Rien que cette façon : aucun geste ajouté d'après le contexte. */ sansAjouts?: boolean }

const ESSAIS_PROVISOIRE = 2;

/** PURE : la méthode du plan (bibliothèque, ou provisoire enregistrée dans le plan). */
export function methodeDuPlan(p: Pick<PlanPrepare, "methodeId" | "methode">): Methode | null {
  return p.methode ?? BIBLIOTHEQUE.find((m) => m.id === p.methodeId) ?? null;
}

/** PURE : la frise du plan, recalculée. */
export function friseDuPlan(p: PlanPrepare): Frise {
  const m = methodeDuPlan(p);
  if (!m) throw new Error(`méthode introuvable : ${p.methodeId}`);
  const adaptee = appliquerReglages(adapterAuPointDeDepart(m, p.pointDeDepart, p.ajouts), p.reglages);
  return retirerEtapes(construireFrise(adaptee, p.echeance, p.aujourdhui), p.retirees ?? []);
}

/** PURE : les gestes de la méthode qu'une façon n'utilise pas, éteints. */
export function reglagesDeFacon(m: Methode, facon: Pick<Facon, "noeuds">): Reglage[] {
  return facon.noeuds ? m.leviers.filter((l) => !facon.noeuds!.includes(l.id)).map((l) => ({ id: l.id, actif: false })) : [];
}

/** PURE : efface toute prétention de source (méthode provisoire ou ajout de l'IA). */
function nonSourcee<T extends { sources: string[]; nonSource?: boolean }>(v: T): T {
  return { ...v, sources: [], nonSource: true };
}

function rendreProvisoire(m: Methode, famille: Famille): Methode {
  const phases = [...new Set(m.etapes.map((e) => e.phase))].sort((a, b) => a - b);
  return {
    ...m, id: `provisoire-${famille}`, version: 1, famille, sources: [],
    etapes: m.etapes.map((e) => ({ ...nonSourcee(e), phase: phases.indexOf(e.phase) + 1, dureeNonSourcee: true })),
    leviers: m.leviers.map((l) => ({ ...nonSourcee(l), declenche: l.declenche.map((d) => ({ ...d, nonSource: true })) })),
    debloque: m.debloque.map(nonSourcee), echoue: m.echoue.map(nonSourcee), delais: m.delais.map(nonSourcee),
  };
}

/** Une façon choisie : le plan ne contient qu'elle, en tâches faisables et dans les heures annoncées. */
function lignesDeFacon(o: ObjectifAPlanifier, options: OptionsPlan, aujourdhui: string): string[] {
  const { facon, heures } = options;
  if (!facon) return [];
  const semaines = o.dueDate ? Math.floor((Date.parse(aujourdhuiParis(o.dueDate)) - Date.parse(aujourdhui)) / (7 * 86_400_000)) : null;
  return [
    "", `UNE SEULE FAÇON D'Y ARRIVER, choisie par la personne : ${[facon.titre, facon.complement].filter(Boolean).join(" ; ")}`,
    ...(facon.detail ? [`Pourquoi : ${facon.detail}`] : []),
    "Ne propose rien qui sorte de cette façon : ni autre canal, ni autre pari.",
    "Chaque étape est UNE tâche concrète, faisable en une séance d'environ 45 minutes ; son titre commence par un verbe à l'infinitif. 2 à 4 étapes par phase.",
    "Chaque levier est un geste régulier, nommé par un verbe à l'infinitif ; 1 à 3 leviers en tout.",
    ...(heures ? [`Temps disponible : ${heures} heures par semaine, tout compris. Une fois d'un levier compte 45 minutes.`] : []),
    ...(semaines ? [`La somme des durées minimales des phases tient en ${semaines} semaines.`] : []),
  ];
}

async function methodeProvisoire(o: ObjectifAPlanifier, famille: Famille | null, deps: DepsPreparer, precisions: string[] = []): Promise<Methode | null> {
  const consigne = [
    "MÉTHODE PROVISOIRE. Aucune méthode sourcée n'existe pour cet objectif. Propose, d'après des pratiques",
    "connues, comment des gens atteignent ce type d'objectif. Réponds UNIQUEMENT par un objet JSON :",
    '{ "famille": un de ' + FAMILLES.join(" | ") + ', "titre", "etapes": [{ "id", "titre", "phase" (1, 2, 3…),',
    '"dureeSemaines": { "min", "max" }, "dependDe": [ids], "critique": bool }], "leviers": [{ "id", "nom",',
    '"cadence": { "min", "max", "par": jour|semaine|deux_semaines|mois, "unite" } ou null, "dependDe": [ids],',
    '"declenche": [{ "cible": id, "delaisJours": [n] }], "critique": bool }], "debloque": [{ "texte" }],',
    '"echoue": [{ "texte" }], "delais": [{ "texte" }] }.',
    'Chaque étape et chaque levier peut porter "nature" : prospection | creation | reflexion | admin.',
    "3 à 5 phases. Les fondations dont tout dépend sont critiques. Ids en kebab-case, uniques, liens vers des ids existants, sans boucle.",
    famille ? `Famille : ${famille}.` : "", "", `OBJECTIF : ${o.titre}`, o.description ? `PRÉCISIONS : ${o.description}` : "",
    ...precisions,
  ].filter((l) => l !== "").join("\n");
  for (let i = 0; i < ESSAIS_PROVISOIRE; i++) {
    try {
      const brut = jsonDe(await deps.demanderJSON({ userId: o.userId, projectId: o.projectId, consigne })) as any;
      if (!brut || typeof brut !== "object") continue;
      const fam: Famille | null = famille ?? (FAMILLES.includes(brut.famille) ? brut.famille : null);
      if (!fam) continue;
      const complet = {
        ...brut, id: `provisoire-${fam}`, version: 1, famille: fam, sources: [],
        etapes: (brut.etapes ?? []).map((e: any) => ({ ...e, sources: [] })),
        leviers: (brut.leviers ?? []).map((l: any) => ({ ...l, sources: [] })),
        debloque: (brut.debloque ?? []).map((c: any) => ({ ...c, sources: [] })),
        echoue: (brut.echoue ?? []).map((c: any) => ({ ...c, sources: [] })),
        delais: (brut.delais ?? []).map((c: any) => ({ ...c, sources: [] })),
      };
      const p = schemaMethode.safeParse(complet);
      if (!p.success) continue;
      const m = rendreProvisoire(p.data, fam);
      const v = validerMethode(m);
      if (v.ok && m.etapes.length) return v.methode;
    } catch (e: any) {
      console.warn("[methodes/preparer] méthode provisoire indisponible :", e?.message);
    }
  }
  return null;
}

const SortieDepart = z.object({
  pointDeDepart: z.record(z.unknown()).optional(),
  ajouts: z.array(z.unknown()).optional(),
});

const PAR = ["jour", "semaine", "deux_semaines", "mois"];

/**
 * L'IA écrit parfois un ajout à peu près juste (3 déc. 2026 : le rythme dans « unite » avec
 * « par »: 1, des déclenchements en simples ids) : on le remet en forme au lieu de le perdre.
 */
function normaliserAjout(a: unknown): Record<string, unknown> {
  const x: Record<string, any> = a && typeof a === "object" ? { ...(a as Record<string, unknown>) } : {};
  const c = x.cadence;
  if (c && typeof c === "object" && typeof c.min === "number" && typeof c.max === "number") {
    const unite = typeof c.unite === "string" && c.unite.trim() ? c.unite : "fois";
    x.cadence = PAR.includes(c.par) ? { min: c.min, max: c.max, par: c.par, unite: PAR.includes(unite) ? "fois" : unite }
      : PAR.includes(c.unite) ? { min: c.min, max: c.max, par: c.unite, unite: "fois" }
      : null;
  } else x.cadence = null;
  x.declenche = (Array.isArray(x.declenche) ? x.declenche : []).flatMap((d: any) =>
    typeof d === "string" && d ? [{ cible: d }] : d && typeof d === "object" && typeof d.cible === "string" ? [d] : []);
  if (x.module !== undefined && !(MODULES as readonly unknown[]).includes(x.module)) delete x.module;
  return { dependDe: [], critique: false, ...x, sources: [] };
}

async function lireDepart(o: ObjectifAPlanifier, m: Methode, deps: DepsPreparer): Promise<{ pointDeDepart: PointDeDepart; ajouts: Levier[] }> {
  const rituels = await deps.ritualsActifs(o.userId).catch(() => []);
  const consigne = [
    "Adapte une méthode au point de départ de cette personne, d'après SON contexte uniquement.",
    `OBJECTIF : ${o.titre}${o.description ? ` (${o.description})` : ""}`,
    "LEVIERS DE LA MÉTHODE (id : nom [exige]) :",
    ...m.leviers.map((l) => `- ${l.id} : ${l.nom}${l.requiert?.length ? ` [exige ${l.requiert.join(", ")}]` : ""}`),
    "CRÉNEAUX RÉGULIERS ACTIFS :",
    ...(rituels.length ? rituels.map((r) => `- ${r.titre}${r.indispensable ? " (indispensable)" : ""}`) : ["- aucun"]),
    "",
    `1. pointDeDepart : pour chaque condition parmi ${CONDITIONS.join(", ")}, true ou false SEULEMENT si le contexte le montre ; sinon omets-la.`,
    "2. ajouts : les leviers propres à cette personne que son contexte montre (formats de prise de parole,",
    "créneaux réguliers comme un tournage). Un levier qui en bloque d'autres est critique. Un créneau régulier",
    'existant porte "module": "rituels". Relie-les par dependDe aux ids existants. Un ajout de même id qu\'un',
    "levier de la méthode le remplace. N'invente rien que le contexte ne montre pas.",
    'Réponds UNIQUEMENT par un objet JSON : { "pointDeDepart": {…}, "ajouts": [{ "id", "nom", "cadence": { "min": n, "max": n,',
    '"par": jour | semaine | deux_semaines | mois, "unite": ce qui est compté (ex. "réel") } ou null, "dependDe": [ids],',
    '"declenche": [{ "cible": id, "delaisJours": [n] }], "critique": bool, "module"?: prospection | envois | campagnes | rituels | ao }] }',
  ].join("\n");
  try {
    const sortie = SortieDepart.safeParse(jsonDe(await deps.demanderJSON({ userId: o.userId, projectId: o.projectId, consigne })));
    if (!sortie.success) return { pointDeDepart: {}, ajouts: [] };
    const pointDeDepart: PointDeDepart = {};
    for (const c of CONDITIONS) {
      const v = sortie.data.pointDeDepart?.[c];
      if (typeof v === "boolean") pointDeDepart[c] = v;
    }
    const ajouts: Levier[] = [];
    for (const a of sortie.data.ajouts ?? []) {
      const r = schemaLevier.safeParse(normaliserAjout(a));
      if (r.success) ajouts.push(nonSourcee(r.data as Levier));
      else console.warn(`[methodes/preparer] ajout écarté (${(a as any)?.id ?? "?"}) :`, r.error.issues.map((i) => i.path.join(".")).join(", "));
    }
    return { pointDeDepart, ajouts };
  } catch (e: any) {
    console.warn("[methodes/preparer] point de départ indisponible :", e?.message);
    return { pointDeDepart: {}, ajouts: [] };
  }
}

export async function preparerPlan(
  o: ObjectifAPlanifier, maintenant: Date, deps: DepsPreparer, options: OptionsPlan = {},
): Promise<PlanPrepare | { erreur: "methode_indisponible" | "ia_indisponible" }> {
  const aujourdhui = aujourdhuiParis(maintenant), { facon } = options;
  // La façon documentée porte sa méthode : rien à demander à l'IA.
  const documentee = facon?.noeuds ? BIBLIOTHEQUE.find((m) => m.facons?.some((f) => f.titre === facon.titre)) ?? null : null;
  if (!documentee && (await deps.iaBloquee(o.userId))) return { erreur: "ia_indisponible" };
  // Sa propre façon n'est jamais remplacée par une méthode de la bibliothèque.
  const choix = facon ? { famille: options.famille ?? null, methode: documentee }
    : await choisirMethode({ userId: o.userId, projectId: o.projectId, titre: o.titre, description: o.description }, deps);
  let methode = choix?.methode ?? null;
  let provisoire = false;
  if (!methode) {
    methode = await methodeProvisoire(o, choix?.famille ?? null, deps, lignesDeFacon(o, options, aujourdhui));
    if (!methode) return { erreur: "methode_indisponible" };
    provisoire = true;
  }
  const reglages = facon ? reglagesDeFacon(methode, facon) : [], eteints = new Set(reglages.map((r) => r.id));
  // Sans ajouts, le contexte ne sert qu'aux gestes qui exigent une condition ; aucun d'allumé, aucun appel.
  const aLire = !options.sansAjouts || methode.leviers.some((l) => l.requiert?.length && !eteints.has(l.id));
  const { pointDeDepart, ajouts: trouves } = aLire ? await lireDepart(o, methode, deps) : { pointDeDepart: {}, ajouts: [] };
  const ajouts = options.sansAjouts ? [] : trouves;
  const echeance = o.dueDate
    ? aujourdhuiParis(o.dueDate)
    : echeanceProposee(adapterAuPointDeDepart(methode, pointDeDepart, ajouts), aujourdhui);
  return {
    methodeId: methode.id, methodeVersion: methode.version, provisoire, methode: provisoire ? methode : null,
    pointDeDepart, ajouts, reglages, echeance, echeanceProposee: !o.dueDate, aujourdhui,
  };
}

export const depsPreparer: DepsPreparer = {
  ...depsChoix,
  demanderJSON: ({ userId, projectId, consigne }) => callClaudeWithContext({
    userId, projectId, userMessage: consigne, model: CLAUDE_MODELS.smart, max_tokens: 3000, temperature: 0.3,
  }),
  ritualsActifs: async (userId) => {
    const lignes = await db.select({ titre: recurringRituals.title, indispensable: recurringRituals.indispensable })
      .from(recurringRituals).where(and(eq(recurringRituals.userId, userId), eq(recurringRituals.active, true)));
    return lignes;
  },
};
