// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectif 4) : les questions de Naya et les gestes
// du matin deviennent des lignes de la journée, calculées (jamais en base) : elles disparaissent
// quand la proposition est traitée ou expire.
import type { LigneNaya } from "@shared/accueil";
import type { QuestionNaya } from "@shared/equipe";

type PropositionLue = { id: number; outil: string; changements: unknown; objectif?: { titre: string } | null; projetId?: number | null; portee?: "contenu" | "communaute" };
export interface EntreeLignes {
  propositions: PropositionLue[];
  allegementId: number | null;
  demanderProfil: boolean;
  cloture: unknown[] | null;
  /** Atelier v2 : les essais dont le bilan attend sa décision. */
  essaisEnBilan?: { id: number; titre: string }[];
  /** Équipe : la question du jour, choisie parmi tous les projets. */
  question?: QuestionNaya | null;
  /** Suivi des salons : datées, elles passent d'abord. */
  salons?: LigneNaya[];
}

/** Déjà trois choses à trancher : la question du jour attend demain. */
const PLACE_POUR_UNE_QUESTION = 3;

const RAISON_QUESTION = "Naya attend ta réponse · 2 min";
const apres = (p: PropositionLue) => {
  const c = Array.isArray(p.changements) ? (p.changements as { apres?: unknown }[])[0] : undefined;
  return typeof c?.apres === "string" ? c.apres : "";
};

function titreDe(p: PropositionLue): string | null {
  switch (p.outil) {
    case "proposer_etapes":
    case "proposer_plan": return `Répondre à Naya : les étapes de « ${p.objectif?.titre ?? "ton objectif"} »`;
    case "proposer_couche": return `Répondre à Naya : la prospection de « ${p.objectif?.titre ?? "ton objectif"} »`;
    case "rattacher_chaine": return "Répondre à Naya : rattacher une chaîne";
    case "corriger_profil": return "Répondre à Naya : ton profil";
    case "basculer_campagnes": return "Répondre à Naya : alléger tes campagnes";
    case "trier_taches": return "Répondre à Naya : trier ce qui traîne";
    case "retenir_regle": return `Répondre à Naya : retenir « ${apres(p)} »`;
    case "reprendre_regles": return "Répondre à Naya : ce que tu m'as déjà dit";
    default: return null;
  }
}

/** PURE. Questions d'abord (2 min), puis gestes (5 min). */
export function lignesNaya(e: EntreeLignes): LigneNaya[] {
  const lignes: LigneNaya[] = [...(e.salons ?? [])];
  for (const p of e.propositions) {
    const titre = titreDe(p);
    if (!titre) continue;
    lignes.push({ cle: `proposition-${p.id}`, genre: "question", titre, raison: RAISON_QUESTION, duree: 2, action: { kind: "proposition", id: p.id, outil: p.outil, ...(p.outil === "retenir_regle" ? { projetId: p.projetId ?? null, portee: p.portee ?? "contenu", changements: Array.isArray(p.changements) ? p.changements : [] } : {}) } });
  }
  if (e.allegementId != null) {
    lignes.push({ cle: `allegement-${e.allegementId}`, genre: "question", titre: "Répondre à Naya : alléger ta journée ?", raison: RAISON_QUESTION, duree: 2, action: { kind: "proposition", id: e.allegementId, outil: "alleger_journee" } });
  }
  for (const x of e.essaisEnBilan ?? []) {
    lignes.push({ cle: `essai-${x.id}`, genre: "question", titre: `Répondre à Naya : bilan de ton essai « ${x.titre} »`, raison: RAISON_QUESTION, duree: 2, action: { kind: "lien", href: "/atelier#envies" } });
  }
  if (e.demanderProfil) {
    lignes.push({ cle: "profil", genre: "question", titre: "Répondre à Naya : quand travailles-tu le mieux ?", raison: RAISON_QUESTION, duree: 2, action: { kind: "profil" } });
  }
  if (e.question && lignes.length < PLACE_POUR_UNE_QUESTION) {
    const q = e.question;
    lignes.push({ cle: `question-${q.projetId}-${q.cle}${q.objectifId ? `-${q.objectifId}` : ""}`, genre: "question", titre: q.question, raison: `${q.sert} · 1 min`, duree: 2, action: { kind: "repondre", question: q } });
  }
  if (e.cloture?.length) {
    lignes.push({ cle: "cloture", genre: "geste", titre: "Trancher la liste du vendredi", raison: `${e.cloture.length} tâche${e.cloture.length > 1 ? "s" : ""} ouverte${e.cloture.length > 1 ? "s" : ""} depuis longtemps · 5 min`, duree: 5, action: { kind: "cloture" } });
  }
  return lignes;
}

/** Les lignes de l'utilisatrice ; chaque source est lue à part : une panne n'efface que ses lignes. */
export async function chargerLignesNaya(userId: string, maintenant: Date): Promise<LigneNaya[]> {
  const [{ depot }, { outilsDuFil, objectifDe }, { construireMatin }, { aujourdhuiParis }, { storage }, { planReboursActifPour }] = await Promise.all([
    import("../agent/depot"), import("../fil/etapes"), import("../fil/matin"), import("../repack-from"), import("../../storage"), import("../fil/interrupteur"),
  ]);
  const prudent = async <T>(nom: string, f: () => Promise<T>, defaut: T): Promise<T> => {
    try { return await f(); } catch (e: any) { console.error(`[accueil] lignes (${nom}) :`, e?.message ?? e); return defaut; }
  };
  const propositionsP = prudent("propositions", async () => {
    const liste = await depot.propositionsEnAttente(userId, [...outilsDuFil(userId), "retenir_regle", "reprendre_regles"], maintenant);
    const pauses = await (await import("../strategie/garde")).projetsEnPause(userId);
    return (await Promise.all(liste.map(async (p) => {
      const o = ["proposer_etapes", "proposer_plan", "proposer_couche"].includes(p.outil) ? await objectifDe(userId, (p.arguments as any)?.objectifId).catch(() => undefined) : undefined;
      const args = (p.arguments ?? {}) as { projetId?: unknown; portee?: unknown };
      return {
        id: p.id, outil: p.outil, changements: p.changements, objectif: o ? { titre: o.objectif.title } : null,
        projetId: typeof args.projetId === "number" ? args.projetId : null,
        portee: args.portee === "communaute" ? "communaute" as const : "contenu" as const,
        attend: !!o && pauses.has(o.objectif.projectId),
      };
    }))).filter((p) => !p.attend);
  }, [] as PropositionLue[]);
  const matinP = prudent("matin", () => construireMatin(userId, aujourdhuiParis(maintenant), maintenant), null as any);
  const demanderProfilP = prudent("profil", async () => {
    if (!planReboursActifPour(userId)) return false;
    const prefs = await storage.getUserPreferences(userId);
    return (prefs as any)?.profilJournee == null;
  }, false);
  const essaisEnBilanP = prudent("essais", async () => {
    const { atelierV2ActifPour } = await import("../fil/interrupteur");
    if (!atelierV2ActifPour(userId)) return [];
    const { essaisAuStatut } = await import("../essais/stockage");
    return (await essaisAuStatut(userId, ["bilan"])).map((e) => ({ id: e.id, titre: e.titre }));
  }, [] as { id: number; titre: string }[]);
  const questionP = prudent("question du jour", async () => {
    const { filActifPour } = await import("../fil/interrupteur");
    if (!filActifPour(userId)) return null;
    const [{ chargerEtats }, { questionDuJour }, { masques }, { langueDuCompte }] = await Promise.all([
      import("../equipe/dossier-deps"), import("../equipe/informations"), import("../atelier/ce-qui-marche-deps"), import("../garde-langue"),
    ]);
    const [etats, m, langue] = await Promise.all([chargerEtats(userId), masques(userId), langueDuCompte(userId)]);
    return questionDuJour(etats, m, aujourdhuiParis(maintenant), maintenant, langue);
  }, null as QuestionNaya | null);
  const salonsP = prudent("salons", async () => {
    const { salonsActifsPour } = await import("../fil/interrupteur");
    return salonsActifsPour(userId) ? (await import("../salons/deps")).lignesAccueil(userId, aujourdhuiParis(maintenant)) : [];
  }, [] as LigneNaya[]);
  const [propositions, matin, demanderProfil, essaisEnBilan, question, salons] = await Promise.all([propositionsP, matinP, demanderProfilP, essaisEnBilanP, questionP, salonsP]);
  return lignesNaya({
    propositions, question, salons,
    essaisEnBilan,
    allegementId: matin?.allegement?.propositionId ?? null,
    demanderProfil,
    cloture: matin?.cloture ?? null,
  });
}
