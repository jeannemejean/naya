// Ce que les règles des suites ont besoin de savoir de chaque prospect. PUR : l'assemblage seul ;
// les lectures en base sont dans sequences-deps.ts, en une requête par table.
import type { Lead } from "@shared/schema";
import { estLeadTest } from "@shared/mode-test";
import type { Brouillon, CanalSuite } from "@shared/suites";
import { clesBlocage } from "../prospection-suppression";
import { clesPersonne, memePersonne } from "../reponses/rattachement";
import { jourDans } from "../reponses/relance-date";
import type { ProspectFini } from "./regles";

export interface SuiteDeTache { type: "autre_canal" | "reposer"; canal: CanalSuite; brouillon?: Brouillon | null }
export interface ProspectLu { leadId: number; nom: string; entreprise: string | null; campagneId: number | null; projectId: number | null; fini: ProspectFini }

export type FicheLue = Pick<Lead, "id" | "name" | "company" | "email" | "linkedinUrl" | "linkedinProviderId" | "instagramUrl"
  | "stage" | "archivedAt" | "prospectionCampaignId" | "projectId" | "tags">;

export interface DonneesSuites {
  /** TOUTES les fiches de l'utilisatrice, archivées comprises : la même personne peut en avoir plusieurs. */
  fiches: FicheLue[];
  /** Les fiches à rendre ; absent : toutes. */
  seulement?: Set<number>;
  etats: { leadId: number; status: string }[];
  envoyes: { leadId: number; canal: string; le: Date }[];
  /** Fiches dont la boîte contient une vraie réponse. */
  repondus: Set<number>;
  bloques: { emails: Set<string>; linkedinIds: Set<string> };
  taches: { id: number; leadId: number; completed: boolean; completedAt: Date | null; archivedAt: Date | null; suite: SuiteDeTache }[];
  fuseau?: string;
}

const CANAUX: readonly string[] = ["email", "linkedin", "instagram"];

function grouper<T extends { leadId: number }>(lignes: T[]): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const l of lignes) { const g = m.get(l.leadId); if (g) g.push(l); else m.set(l.leadId, [l]); }
  return m;
}

export function assemblerProspects(d: DonneesSuites): ProspectLu[] {
  const statuts = new Map(d.etats.map((e) => [e.leadId, e.status]));
  const cles = new Map(d.fiches.map((f) => [f.id, clesPersonne({ email: f.email, pid: f.linkedinProviderId, url: f.linkedinUrl })]));
  // Ce qui vaut pour une personne vaut pour toutes ses fiches.
  const clesDe = (garde: (f: FicheLue) => boolean) => d.fiches.filter(garde).map((f) => ({ id: f.id, cle: cles.get(f.id)! }));
  const desinscrits = clesDe((f) => statuts.get(f.id) === "unsubscribed");
  const ayantRepondu = clesDe((f) => d.repondus.has(f.id) || statuts.get(f.id) === "stopped_replied");
  const parmi = (f: FicheLue, liste: typeof desinscrits) => liste.some((x) => x.id === f.id || memePersonne(x.cle, cles.get(f.id)!));
  const bloque = (f: FicheLue) => {
    const c = clesBlocage(f);
    return (!!c.email && d.bloques.emails.has(c.email)) || c.linkedinIds.some((i) => d.bloques.linkedinIds.has(i));
  };
  const envoyes = grouper(d.envoyes);
  const taches = grouper(d.taches);

  const fuseau = d.fuseau ?? "Europe/Paris";
  const dernier = (id: number) => Math.max(...(envoyes.get(id) ?? []).map((m) => m.le.getTime()));

  return d.fiches.filter((f) => !d.seulement || d.seulement.has(f.id)).map((f) => ({
    leadId: f.id, nom: f.name, entreprise: f.company?.trim() || null, campagneId: f.prospectionCampaignId ?? null, projectId: f.projectId ?? null,
    fini: {
      email: f.email, linkedinUrl: f.linkedinUrl, instagramUrl: f.instagramUrl,
      stage: f.stage, sequence: statuts.get(f.id) ?? null, archive: !!f.archivedAt, test: estLeadTest(f as any),
      desinscrit: bloque(f) || parmi(f, desinscrits), aRepondu: parmi(f, ayantRepondu),
      canauxUtilises: [...new Set(
        [...(envoyes.get(f.id) ?? [])].sort((a, b) => b.le.getTime() - a.le.getTime()).map((m) => m.canal).filter((c) => CANAUX.includes(c)),
      )].reverse() as CanalSuite[], // une fois chacun, à la place de son dernier message
      dernierEnvoi: envoyes.has(f.id) ? jourDans(new Date(dernier(f.id)), fuseau) : null,
      suites: (taches.get(f.id) ?? []).map((t) => ({
        type: t.suite.type, canal: t.suite.canal, ouverte: !t.completed && !t.archivedAt,
        faiteLe: t.completed && t.completedAt ? jourDans(t.completedAt, fuseau) : null,
      })),
    },
  }));
}
