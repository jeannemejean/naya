// Les vraies sources des cartes de chiffres (accueil v2). Chaque source rend null quand Naya n'a pas
// la donnée : la carte disparaît du catalogue au lieu d'afficher un 0 trompeur. Toute lecture porte
// le userId ; Metricool est lu, jamais écrit.
import { and, count, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db } from "../../db";
import { indicateursReleves, leads, reprisesTaches, socialAccounts, tasks } from "@shared/schema";
import { storage } from "../../storage";
import { lireConnexionMetricool } from "../metricool/store";
import { releveDuProjet } from "../metricool/releve";
import { sourcesIndicateurs } from "../fil/indicateurs-deps";
import { SOURCE_TACHE_RELANCE } from "../reponses/relance-etat";
import { budgetProductionActifPour } from "../fil/interrupteur";
import { budgetValide, sourcesDeLaSemaine } from "../campagne/budget/budget";
import { campagnesDeLaSemaine, placesRestantes } from "../campagne/budget/ecrire-semaine";
import { depsSemaine } from "../campagne/budget/ecrire-semaine-deps";
import { compteDuFavori, type SourcesCartes } from "./cartes";

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

export function sourcesCartes(userId: string, maintenant = new Date()): SourcesCartes {
  const releves = new Map<number, ReturnType<typeof releveDuProjet>>();
  const releve = (projectId: number) => {
    if (!releves.has(projectId)) releves.set(projectId, releveDuProjet(userId, projectId, maintenant, undefined, { cache: true }));
    return releves.get(projectId)!;
  };
  const aDesProspects = async () => {
    const [r] = await db.select({ n: count() }).from(leads).where(and(eq(leads.userId, userId), isNull(leads.archivedAt)));
    return Number(r?.n ?? 0) > 0;
  };
  return {
    async favoris() {
      const cx = await lireConnexionMetricool(userId);
      const relies = (cx?.marques ?? []).filter((m) => m.projectId != null);
      const vus = new Set<number>();
      const sortie = [];
      for (const m of relies) {
        if (vus.has(m.projectId!)) continue;
        vus.add(m.projectId!);
        const r = await releve(m.projectId!).catch(() => null);
        const reseaux = (r?.parReseau ?? []).filter((x) => x.publies28j > 0 || x.postsMesures > 0).map((x) => x.reseau);
        if (reseaux.length) sortie.push({ projectId: m.projectId!, nom: m.nom, reseaux });
      }
      return sortie;
    },
    async releve(projectId, reseau) {
      const r = await releve(projectId);
      const l = r?.parReseau.find((x) => x.reseau === reseau);
      return l ? { publies28j: l.publies28j, prevus7j: l.prevus7j, interactionsMoyennes: l.interactionsMoyennes, porteeMoyenne: l.porteeMoyenne } : null;
    },
    async meilleur(projectId, reseau) {
      const r = await releve(projectId);
      const m = (r?.meilleurs ?? []).filter((x) => x.reseau === reseau && x.interactions != null)
        .sort((a, b) => (b.interactions ?? 0) - (a.interactions ?? 0))[0];
      return m ? { texte: m.texte, interactions: m.interactions! } : null;
    },
    async abonnes(projectId, reseau) {
      const plateforme = reseau.startsWith("instagram") ? "instagram" : reseau;
      const comptes = await db.select({ id: socialAccounts.id, projectId: socialAccounts.projectId }).from(socialAccounts)
        .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.platform, plateforme), eq(socialAccounts.isActive, true)));
      // Le compte de la marque favorite seulement : jamais le relevé d'un autre compte du même réseau.
      const compte = compteDuFavori(comptes.map((c) => ({ id: c.id, projectId: c.projectId ?? null })), projectId);
      if (compte == null) return null;
      const cles = [`audience_abonnes_${compte}`];
      const lignes = await db.select({ cle: indicateursReleves.cle, valeur: indicateursReleves.valeur, le: indicateursReleves.releveLe })
        .from(indicateursReleves)
        .where(and(eq(indicateursReleves.userId, userId), inArray(indicateursReleves.cle, cles), isNull(indicateursReleves.indisponible)))
        .orderBy(desc(indicateursReleves.releveLe)).limit(60);
      const valides = lignes.filter((l) => l.valeur != null);
      const dernier = valides[0];
      if (!dernier) return null;
      const limite = plus(String(dernier.le), -7);
      const avant = valides.find((l) => l.cle === dernier.cle && String(l.le) <= limite);
      return { actuel: dernier.valeur!, ilYa7j: avant?.valeur ?? null };
    },
    async tachesSemaine(lundi) {
      const compter = async (debut: string) => {
        const rows = await db.select({ completed: tasks.completed }).from(tasks).where(and(
          eq(tasks.userId, userId), gte(tasks.scheduledDate, debut), lte(tasks.scheduledDate, plus(debut, 6)),
          isNull(tasks.archivedAt), ne(tasks.type, "milestone"),
        ));
        return { faites: rows.filter((r) => r.completed).length, prevues: rows.length };
      };
      const [cette, avant] = await Promise.all([compter(lundi), compter(plus(lundi, -7))]);
      return { ...cette, faitesAvant: avant.prevues ? avant.faites : null, prevuesAvant: avant.prevues || null };
    },
    async reprisesSemaine(lundi) {
      const [r] = await db.select({ n: count() }).from(reprisesTaches).where(and(
        eq(reprisesTaches.userId, userId), gte(reprisesTaches.createdAt, new Date(lundi + "T00:00:00Z")), isNull(reprisesTaches.annuleeAt),
      ));
      return Number(r?.n ?? 0);
    },
    async budget(lundi) {
      if (!budgetProductionActifPour(userId)) return null;
      const projets = (await storage.getProjects(userId)).filter((p: any) => budgetValide(p.budgetProduction));
      if (projets.length === 0) return null;
      let sources = 0, plafond = 0;
      for (const p of projets as any[]) {
        const [campagnes, posts] = await Promise.all([depsSemaine.campagnesActives(userId, p.id), depsSemaine.postsDeLaSemaine(userId, p.id, lundi)]);
        const s = sourcesDeLaSemaine(posts, lundi);
        sources += s;
        plafond += s + placesRestantes(p.budgetProduction, campagnesDeLaSemaine(campagnes, lundi), posts, lundi);
      }
      return { sources, plafond };
    },
    async prospects(debutMois) {
      if (!(await aDesProspects())) return null;
      return { interesses: (await sourcesIndicateurs.prospection(userId, debutMois)).interesses };
    },
    async tauxReponse(depuis) {
      const p = await sourcesIndicateurs.prospection(userId, depuis);
      return p.envois > 0 ? { reponses: p.reponses, envoyes: p.envois } : null;
    },
    async relancesEnAttente() {
      if (!(await aDesProspects())) return null;
      const [r] = await db.select({ n: count() }).from(tasks).where(and(
        eq(tasks.userId, userId), eq(tasks.source, SOURCE_TACHE_RELANCE), eq(tasks.completed, false), isNull(tasks.archivedAt),
      ));
      return Number(r?.n ?? 0);
    },
    async rendezVous() {
      const [l] = await db.select({ valeur: indicateursReleves.valeur, indisponible: indicateursReleves.indisponible }).from(indicateursReleves)
        .where(and(eq(indicateursReleves.userId, userId), eq(indicateursReleves.cle, "prospection_rdv_4s")))
        .orderBy(desc(indicateursReleves.releveLe)).limit(1);
      return l && l.valeur != null && !l.indisponible ? l.valeur : null;
    },
  };
}
