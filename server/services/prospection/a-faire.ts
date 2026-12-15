// « À toi de jouer » (spec 2026-12-14 « prospection lisible ») : l'état de chaque prospect, une
// seule fonction pour le bandeau ET les filtres de la liste, et les actions qui attendent
// l'utilisatrice, campagne par campagne. Pur : la route GET /api/prospection/a-faire charge.
import { estValide } from "../prospection-validation";

export type EtatListe = "a_preparer" | "a_valider" | "prets" | "en_cours" | "ont_repondu" | "termines" | "ecartes" | "autres";
export const ETATS_LISTE: EtatListe[] = ["a_preparer", "a_valider", "prets", "en_cours", "ont_repondu", "termines", "ecartes", "autres"];

const TERMINES = new Set(["completed", "bounced", "failed", "unsubscribed"]);
const EN_COURS = new Set(["active", "awaiting_linkedin", "paused"]);

/** États exclusifs, dans cet ordre de priorité. */
export function etatProspect(p: {
  stage: string | null; validatedAt: Date | null; archivedAt: Date | null;
  sequence: string | null; conversationATraiter: boolean;
}): EtatListe {
  if (p.archivedAt) return "autres";
  if (p.stage === "no_follow" || p.sequence === "excluded_audience") return "ecartes";
  if (p.conversationATraiter || p.sequence === "stopped_replied") return "ont_repondu";
  if (p.sequence && TERMINES.has(p.sequence)) return "termines";
  if (p.sequence && EN_COURS.has(p.sequence)) return "en_cours";
  const valide = estValide(p.validatedAt);
  if (p.stage === "messages_ready" && !valide) return "a_valider";
  // Même barrière que l'envoi (peutEtreContacte) : validé ET toujours à « messages prêts ».
  if (valide && !p.sequence && p.stage === "messages_ready") return "prets";
  // Trouvé (recherche automatique, ajout) mais pas encore préparé : ni audit ni messages.
  if (!valide && !p.sequence && (p.stage === "identified" || !p.stage)) return "a_preparer";
  return "autres";
}

export type TypeAFaire = "a_valider" | "linkedin_a_envoyer" | "reponses_a_traiter" | "retenus_sans_validation" | "prets_pour_salve" | "a_preparer";
const ORDRE: TypeAFaire[] = ["a_valider", "linkedin_a_envoyer", "reponses_a_traiter", "retenus_sans_validation", "prets_pour_salve", "a_preparer"];

export interface LigneAFaire { type: TypeAFaire; campagneId: number; campagneNom: string; nombre: number; prospectIds: number[] }
export interface SalveEnCours { campagneId: number; campagneNom: string; salveId: number; parJour: number; enAttente: number; prochainEnvoi: string | null }
export interface AFaire {
  lignes: LigneAFaire[];
  comptes: Record<number, Record<EtatListe, number>>;
  etats: Record<number, EtatListe>;
  salvesEnCours: SalveEnCours[];
  sansCampagne: number;
}

export interface EntreeAFaire {
  campagnes: { id: number; nom: string; active: boolean }[];
  prospects: {
    id: number; campagneId: number | null; stage: string | null; validatedAt: Date | null; archivedAt: Date | null;
    test: boolean; sequence: string | null; conversationATraiter: boolean;
  }[];
  linkedinAEnvoyer: { leadId: number; campagneId: number; bloquant: boolean }[];
  salves: { id: number; campagneId: number; parJour: number; enAttente: number; prochainEnvoi: Date | null }[];
}

const comptesVides = (): Record<EtatListe, number> =>
  Object.fromEntries(ETATS_LISTE.map((e) => [e, 0])) as Record<EtatListe, number>;

export function construireAFaire(e: EntreeAFaire): AFaire {
  const etats: Record<number, EtatListe> = {};
  const comptes: Record<number, Record<EtatListe, number>> = {};
  const ids = new Map<string, number[]>();
  const ajouter = (type: TypeAFaire, campagneId: number, id: number) => {
    const k = `${type}|${campagneId}`;
    ids.set(k, [...(ids.get(k) ?? []), id]);
  };
  const campagnes = new Map(e.campagnes.map((c) => [c.id, c]));
  const bloquants = new Set(e.linkedinAEnvoyer.filter((x) => x.bloquant).map((x) => x.leadId));

  for (const p of e.prospects) {
    const etat = etatProspect(p);
    etats[p.id] = etat;
    if (p.test || p.campagneId == null || !campagnes.has(p.campagneId) || p.archivedAt) continue;
    const c = p.campagneId;
    (comptes[c] ??= comptesVides())[etat]++;
    if (etat === "a_valider") ajouter("a_valider", c, p.id);
    if (bloquants.has(p.id)) ajouter("linkedin_a_envoyer", c, p.id);
    if (p.conversationATraiter) ajouter("reponses_a_traiter", c, p.id);
    if (p.sequence && EN_COURS.has(p.sequence) && p.stage !== "no_follow" && !estValide(p.validatedAt)) ajouter("retenus_sans_validation", c, p.id);
    if (etat === "prets" && campagnes.get(c)!.active) ajouter("prets_pour_salve", c, p.id);
    if (etat === "a_preparer") ajouter("a_preparer", c, p.id);
  }

  const lignes: LigneAFaire[] = [];
  for (const type of ORDRE) {
    for (const c of e.campagnes) {
      const liste = ids.get(`${type}|${c.id}`);
      if (liste?.length) lignes.push({ type, campagneId: c.id, campagneNom: c.nom, nombre: liste.length, prospectIds: liste });
    }
  }

  return {
    lignes, comptes, etats,
    salvesEnCours: e.salves.filter((s) => s.enAttente > 0 && campagnes.has(s.campagneId)).map((s) => ({
      campagneId: s.campagneId, campagneNom: campagnes.get(s.campagneId)!.nom, salveId: s.id, parJour: s.parJour, enAttente: s.enAttente,
      prochainEnvoi: s.prochainEnvoi ? s.prochainEnvoi.toISOString() : null,
    })),
    sansCampagne: e.prospects.filter((p) => p.campagneId == null && !p.archivedAt).length,
  };
}
