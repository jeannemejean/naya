// Les séquences finies sans réponse ont une suite (spec 2026-12-16 « suites de la prospection ») :
// calculée à la lecture, validée par l'utilisatrice, jamais envoyée par Naya.
import type {
  BilanSuites, Brouillon, CanalSuite, DemandeValidation, RaisonRefusSuite, SuiteAVenir, VueTacheSuite,
} from "@shared/suites";
import { prenomDe, titreRelance } from "../reponses/relance";
import { HORIZON_JOURS, premierJourTravaille } from "../reponses/relance-date";
import { SOURCE_TACHE_RELANCE } from "../reponses/relance-etat";
import type { Refus } from "../taches/ecrire-tache";
import { plusJours } from "@shared/atelier";
import { ProspectDesinscritError, type DemandeSuite } from "./brouillon";
import type { ProspectLu, SuiteDeTache } from "./lecture";
import { canalDeRepos, choisirSuite, dateDeRepos, etaler, joursTravaillesApres } from "./regles";

export type { ProspectLu };
export interface TacheSuite { id: number; leadId: number; ouverte: boolean; date: string | null; suite: SuiteDeTache }
export interface Envoi { leadId: number; canal: CanalSuite; sujet: string | null; texte: string }

export interface DepsSequences {
  actif(userId: string): boolean;
  maintenant(): Date;
  jours(userId: string, maintenant: Date): Promise<{ aujourdhui: string; joursTravail: Set<string> }>;
  prospects(userId: string, filtre: { campagneId?: number; leadIds?: number[] }): Promise<ProspectLu[]>;
  /** L'avis qui fait foi, relu juste avant d'écrire quoi que ce soit. */
  desinscrit(userId: string, leadId: number): Promise<boolean>;
  creerTache(userId: string, donnees: Record<string, unknown>): Promise<{ ok: true; tache: { id: number; scheduledDate: string | null } } | Refus>;
  /** Étape « Sans suite », réversible depuis la fiche. */
  clore(userId: string, leadId: number): Promise<boolean>;
  tache(userId: string, taskId: number): Promise<TacheSuite | undefined>;
  tachesOuvertes(userId: string, leadId: number): Promise<TacheSuite[]>;
  garderBrouillon(taskId: number, brouillon: Brouillon): Promise<unknown>;
  rediger(userId: string, leadId: number, demande: DemandeSuite): Promise<Brouillon>;
  iaBloquee(userId: string): Promise<boolean>;
  noterEnvoi(userId: string, envoi: Envoi, maintenant: Date): Promise<unknown>;
  cocher(taskId: number): Promise<unknown>;
}

/** Même borne que les réponses : au-delà, ce n'est plus un message. */
const LONGUEUR_MAX = 8000;
const PAR_CANAL: Record<CanalSuite, string> = { email: "par e-mail", linkedin: "sur LinkedIn", instagram: "sur Instagram" };
const erreurSure = (e: any) => String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160);

export async function suitesAVenir(
  userId: string, filtre: { campagneId?: number; leadIds?: number[] }, deps: DepsSequences,
): Promise<SuiteAVenir[]> {
  if (!deps.actif(userId)) return [];
  const [jours, prospects] = await Promise.all([deps.jours(userId, deps.maintenant()), deps.prospects(userId, filtre)]);
  return prospects.flatMap((p) => {
    const suite = choisirSuite(p.fini, jours);
    return suite ? [{ leadId: p.leadId, nom: p.nom, entreprise: p.entreprise, campagneId: p.campagneId, suite }] : [];
  });
}

function dateAcceptable(date: string, o: { aujourdhui: string; joursTravail: Set<string> }): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || plusJours(date, 0) !== date) return false;
  return date >= o.aujourdhui && date <= plusJours(o.aujourdhui, HORIZON_JOURS) && premierJourTravaille(date, o.joursTravail) === date;
}

/** Prospects en cours de validation : un double clic ne crée pas deux tâches. */
const enValidation = new Set<string>();

type Retenue = { p: ProspectLu; type: DemandeValidation["type"]; canal: CanalSuite | null; date: string | null };

export async function validerSuites(userId: string, demandes: DemandeValidation[], deps: DepsSequences): Promise<BilanSuites> {
  const bilan: BilanSuites = { faites: [], refus: [] };
  const refuser = (leadId: number, raison: RaisonRefusSuite) => { bilan.refus.push({ leadId, raison }); };
  const cle = (leadId: number) => `${userId}|${leadId}`;
  const miennes: DemandeValidation[] = [];
  for (const d of demandes) {
    if (enValidation.has(cle(d.leadId))) { refuser(d.leadId, "deja_decidee"); continue; }
    enValidation.add(cle(d.leadId));
    miennes.push(d);
  }
  try {
    const jours = await deps.jours(userId, deps.maintenant());
    const lus = new Map((miennes.length ? await deps.prospects(userId, { leadIds: miennes.map((d) => d.leadId) }) : []).map((p) => [p.leadId, p]));

    // D'abord ce qui est permis, pour étaler les dates sur les seules suites retenues.
    const retenues: Retenue[] = [];
    for (const d of miennes) {
      const p = lus.get(d.leadId);
      if (!p) { refuser(d.leadId, "introuvable"); continue; }
      if (p.fini.desinscrit) { refuser(d.leadId, "desinscrit"); continue; }
      const prevue = choisirSuite(p.fini, jours);
      if (!prevue) { refuser(d.leadId, "deja_decidee"); continue; }
      const canal = d.type === "reposer" ? canalDeRepos(p.fini) : prevue.type === "autre_canal" ? prevue.canal : null;
      if (d.type !== "clore" && !canal) { refuser(d.leadId, "pas_proposee"); continue; }
      if (d.type !== "clore" && d.date !== undefined && !dateAcceptable(d.date, jours)) { refuser(d.leadId, "date_invalide"); continue; }
      if (d.type !== "clore" && await deps.desinscrit(userId, d.leadId).catch(() => true)) { refuser(d.leadId, "desinscrit"); continue; }
      retenues.push({ p, type: d.type, canal, date: d.date ?? null });
    }
    const dater = (type: DemandeValidation["type"], depart: string | null | undefined) => {
      const sansDate = retenues.filter((r) => r.type === type && !r.date);
      if (!depart || !sansDate.length) return;
      etaler(sansDate.length, depart, jours.joursTravail).forEach((date, i) => { sansDate[i].date = date; });
    };
    dater("autre_canal", joursTravaillesApres(jours.aujourdhui, 1, jours.joursTravail)[0]);
    dater("reposer", dateDeRepos(jours.aujourdhui, jours.joursTravail));

    for (const r of retenues) {
      const { leadId } = r.p;
      try {
        if (r.type === "clore") {
          if (await deps.clore(userId, leadId)) bilan.faites.push({ leadId, type: "clore" });
          else refuser(leadId, "introuvable");
          continue;
        }
        if (!r.date) { refuser(leadId, "date_invalide"); continue; }
        const suite: SuiteDeTache = { type: r.type, canal: r.canal! };
        const personne = { name: r.p.nom, company: r.p.entreprise };
        const t = await deps.creerTache(userId, {
          title: r.type === "reposer" ? titreRelance(personne)
            : `Écrire à ${prenomDe(personne.name)}${personne.company ? ` (${personne.company})` : ""} ${PAR_CANAL[suite.canal]}`,
          type: "outreach", category: "conversion", leadId, projectId: r.p.projectId, scheduledDate: r.date, estimatedDuration: 10,
          source: SOURCE_TACHE_RELANCE, actionData: { lien: `/outreach?lead=${leadId}`, suite },
        });
        if (t.ok) bilan.faites.push({ leadId, type: r.type, date: t.tache.scheduledDate ?? r.date });
        else refuser(leadId, "tache_refusee");
      } catch (e) {
        console.error(`[suites] suite du prospect ${leadId} : ${erreurSure(e)}`);
        refuser(leadId, "echec");
      }
    }
    return bilan;
  } finally {
    for (const d of miennes) enValidation.delete(cle(d.leadId));
  }
}

/** La suite validée d'un prospect, telle que la fiche la montre. */
export async function tacheDuProspect(userId: string, leadId: number, deps: DepsSequences): Promise<VueTacheSuite | null> {
  const [t] = (await deps.tachesOuvertes(userId, leadId)).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  if (!t || await deps.desinscrit(userId, leadId).catch(() => true)) return null;
  const { aujourdhui } = await deps.jours(userId, deps.maintenant());
  return { id: t.id, type: t.suite.type, canal: t.suite.canal, date: t.date, prete: !t.date || t.date <= aujourdhui, brouillon: t.suite.brouillon ?? null };
}

export type RaisonBrouillon = "introuvable" | "deja_faite" | "trop_tot" | "limite_ia" | "desinscrit" | "echec";
type ResultatBrouillon = { ok: true; brouillon: Brouillon } | { ok: false; raison: RaisonBrouillon };
const enRedaction = new Map<number, Promise<ResultatBrouillon>>();

/** Le message du jour : écrit à la première ouverture, puis toujours le même. */
export async function brouillonDeSuite(userId: string, taskId: number, deps: DepsSequences): Promise<ResultatBrouillon> {
  const t = await deps.tache(userId, taskId);
  if (!t) return { ok: false, raison: "introuvable" };
  if (!t.ouverte) return { ok: false, raison: "deja_faite" };
  // Le prospect a pu se désinscrire depuis que le message est écrit.
  if (await deps.desinscrit(userId, t.leadId).catch(() => true)) return { ok: false, raison: "desinscrit" };
  if (t.suite.brouillon) return { ok: true, brouillon: t.suite.brouillon };
  const { aujourdhui } = await deps.jours(userId, deps.maintenant());
  if (t.date && t.date > aujourdhui) return { ok: false, raison: "trop_tot" };
  const deja = enRedaction.get(taskId);
  if (deja) return deja;
  const travail = (async (): Promise<ResultatBrouillon> => {
    try {
      if (await deps.iaBloquee(userId)) return { ok: false, raison: "limite_ia" };
      const brouillon = await deps.rediger(userId, t.leadId, { type: t.suite.type, canal: t.suite.canal });
      await deps.garderBrouillon(taskId, brouillon);
      return { ok: true, brouillon };
    } catch (e) {
      if (e instanceof ProspectDesinscritError) return { ok: false, raison: "desinscrit" };
      console.error(`[suites] message de la tâche ${taskId} : ${erreurSure(e)}`);
      return { ok: false, raison: "echec" };
    } finally {
      enRedaction.delete(taskId);
    }
  })();
  enRedaction.set(taskId, travail);
  return travail;
}

const enNote = new Set<number>();

/** « Je l'ai envoyé » : le message rejoint le fil du prospect et la tâche est cochée. Rien ne part d'ici. */
export async function suiteEnvoyee(
  userId: string, taskId: number, message: Brouillon, deps: DepsSequences,
): Promise<{ ok: true } | { ok: false; raison: "texte_vide" | "texte_trop_long" | "introuvable" | "deja_faite" }> {
  const texte = message.texte.trim();
  if (!texte) return { ok: false, raison: "texte_vide" };
  if (texte.length > LONGUEUR_MAX) return { ok: false, raison: "texte_trop_long" };
  if (enNote.has(taskId)) return { ok: false, raison: "deja_faite" };
  enNote.add(taskId);
  try {
    const t = await deps.tache(userId, taskId);
    if (!t) return { ok: false, raison: "introuvable" };
    if (!t.ouverte) return { ok: false, raison: "deja_faite" };
    await deps.noterEnvoi(userId, { leadId: t.leadId, canal: t.suite.canal, sujet: message.sujet?.trim() || null, texte }, deps.maintenant());
    await deps.cocher(taskId);
    return { ok: true };
  } finally {
    enNote.delete(taskId);
  }
}
