// Le week-end décidé le vendredi (spec 2026-12-29) : lecture, gestes, et l'écran à montrer.
// Le serveur dit quelle carte montrer (heure de Paris) ; ici, seulement où elle en est dans cette carte.
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Carte, Choix, Idee, Weekend } from "@shared/weekend";
import { estCleListeTaches } from "./cochage-optimiste";
import { jourAffiche } from "./date-affichee";
import { apiRequest } from "./queryClient";
import { rafraichir } from "./strategies";
import { heureAffichee, type Langue } from "./strategies-textes";

export interface Moment { jour: string; heure: string }
export interface VueWeekend {
  actif: true; carte: Carte; weekend: Weekend | null; joursLibres: string[]; derniersBouger: string[];
  rappel: { titre: string; reponse: "fait" | "flemme" } | null; flemmeDabord: boolean;
  aPublier: Moment[]; courses: Moment | null; projetCuisine: number | null;
}
export type ReponseWeekend = { actif: false } | VueWeekend;
export type Refus = "introuvable" | "trop_tard" | "invalide" | "prise" | "passee" | "panne";
/** Un appel : la vue relue, et la raison si le geste n'est pas passé. */
export interface Issue { erreur: Refus | null; proposition: Moment | null; vue: VueWeekend | null }

export const CLE_WEEKEND = ["/api/weekend"];
const RELECTURE_MS = 3000;

// ─── L'écran à montrer ───────────────────────────────────────────────────────────────────

/** Ce que l'écran retient seul, le temps de la visite. */
export interface Local {
  /** Un choix ouvert dans la question, pas encore décidé. */
  choix?: Exclude<Choix, "rien">;
  recette?: boolean;
  retire?: "pas_maintenant" | "pas_cette_fois";
  apres?: "bravo" | "pourquoi" | "note";
  /** Le serveur propose de sortir le projet de cuisine de la semaine. */
  proposer?: boolean;
  vientDeDecider?: boolean;
  /** Le dernier geste refusé : dit en une phrase. */
  avis?: Refus;
}
export type Ecran =
  | { nom: "question" | Exclude<Choix, "rien"> | "projet" | "attente" | "decide" | "rien" | "retire" | "flemme" | "recette" | "bilan" | "bravo" | "pourquoi" | "note" | "avis" }
  | { nom: "jour"; principale: "recette" | "flemme" | "fait" };

export function prochainEcran(vue: ReponseWeekend | null | undefined, local: Local): Ecran | null {
  if (!vue?.actif) return null;
  const { carte, weekend: w } = vue;
  if (carte === "question") return { nom: local.choix ?? "question" };
  if (!carte || !w) {
    if (local.apres && w?.reponse) return { nom: local.apres };
    if (local.retire && w?.statut === local.retire) return { nom: "retire" };
    return local.avis ? { nom: "avis" } : null;
  }
  if (carte === "rien" || carte === "bilan") return { nom: carte };

  const cuisine = w.choix === "cuisiner";
  // Avant « décidé », une fois le choix gardé ; jamais devant le premier geste du jour venu.
  if (cuisine && local.proposer && (carte === "decide" || local.vientDeDecider)) return { nom: "projet" };
  if (carte === "jour" && w.detail.flemme) return { nom: "flemme" };
  if (cuisine && local.recette) return { nom: "recette" };
  if (carte === "decide") return { nom: cuisine && w.detail.preparation === "en_cours" ? "attente" : "decide" };
  return { nom: "jour", principale: !cuisine ? "fait" : vue.flemmeDabord ? "flemme" : "recette" };
}

/** Tant que Naya écrit, on relit ; sinon jamais tout seul. */
export const intervalleWeekend = (vue: ReponseWeekend | null | undefined): number | false =>
  vue?.actif && vue.weekend?.detail.preparation === "en_cours" ? RELECTURE_MS : false;

// ─── Dire ────────────────────────────────────────────────────────────────────────────────

/** « samedi » : lu sur la date seule, jamais sur l'heure du navigateur. */
export const jourDit = (langue: Langue, jour: string) => jourAffiche(jour, langue, { weekday: "long" });
export const quandDit = (langue: Langue, m: Moment) => ({ jour: jourDit(langue, m.jour), heure: heureAffichee(langue, m.heure) });
/** « 25 min », « 1 h 15 ». */
export function dureeDite(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}
export const lienDepot = (projet: number | null) => (projet ? `/deposer?projet=${projet}` : "/deposer");

// ─── Lire ────────────────────────────────────────────────────────────────────────────────

/** Une lecture ratée ne se voit pas : pas de carte, ou la dernière connue. */
export function useWeekend() {
  return useQuery<ReponseWeekend | null>({
    queryKey: CLE_WEEKEND, staleTime: 0, refetchOnWindowFocus: true, throwOnError: false,
    refetchInterval: (q) => intervalleWeekend(q.state.data),
  });
}

/** Après une tâche cochée ailleurs : la carte suit. Sans l'option, aucune requête. */
export const relireWeekend = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: CLE_WEEKEND, predicate: (q) => (q.state.data as ReponseWeekend | undefined)?.actif === true });

// ─── Agir ────────────────────────────────────────────────────────────────────────────────

const REFUS = ["introuvable", "trop_tard", "invalide", "prise", "passee"];
/** Un refus (4xx avec sa raison) est une réponse ; une panne lève. */
async function poster(chemin: string, corps: unknown): Promise<Issue> {
  const res = await fetch(`/api/weekend${chemin}`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
  });
  const lu = await res.json().catch(() => null);
  if (res.ok && lu?.vue) return { erreur: null, proposition: null, vue: lu.vue };
  if (!REFUS.includes(lu?.erreur)) throw new Error(`${res.status}: weekend`);
  return { erreur: lu.erreur, proposition: lu.proposition ?? null, vue: lu.vue ?? null };
}

/** Les gestes de la carte, un à la fois : un double appui n'en envoie qu'un (`null` pour le second). */
export function useGesteWeekend() {
  const qc = useQueryClient();
  const verrou = useRef(false);
  const m = useMutation({ mutationFn: (x: { chemin: string; corps: unknown }) => poster(x.chemin, x.corps), meta: { erreurGeree: true } });
  const envoyer = async (chemin: "/decider" | "/geste" | "/reponse", corps: unknown): Promise<Issue | null> => {
    if (verrou.current) return null;
    verrou.current = true;
    try {
      // Une lecture partie avant le geste écraserait sa réponse.
      await qc.cancelQueries({ queryKey: CLE_WEEKEND });
      const r = await m.mutateAsync({ chemin, corps });
      if (r.vue) qc.setQueryData(CLE_WEEKEND, r.vue);
      else void qc.invalidateQueries({ queryKey: CLE_WEEKEND });
      // Des créneaux ont pu être posés, cochés ou retirés.
      void qc.invalidateQueries({ predicate: (q) => estCleListeTaches(q.queryKey) });
      return r;
    } catch {
      // Le geste est peut-être passé quand même : on relit.
      void qc.invalidateQueries({ queryKey: CLE_WEEKEND });
      return { erreur: "panne", proposition: null, vue: null };
    } finally { verrou.current = false; }
  };
  return { envoyer, occupe: m.isPending };
}

/** Une course cochée se voit tout de suite, et revient si le serveur refuse. */
export function useCocherCourse(onEchec: () => void) {
  const qc = useQueryClient();
  const poser = (index: number, coche: boolean) => qc.setQueryData<ReponseWeekend | null>(CLE_WEEKEND, (v) => {
    if (!v?.actif || !v.weekend) return v;
    const reste = (v.weekend.detail.coches ?? []).filter((x) => x !== index);
    return { ...v, weekend: { ...v.weekend, detail: { ...v.weekend.detail, coches: coche ? [...reste, index] : reste } } };
  });
  const cle = ["weekend-courses"];
  return useMutation({
    mutationKey: cle,
    // L'une après l'autre : cocher puis décocher vite n'arrive jamais dans le désordre.
    scope: { id: "weekend-courses" },
    mutationFn: async (x: { index: number; coche: boolean }) => {
      if ((await poster("/courses", x)).erreur) throw new Error("409: weekend");
    },
    onMutate: async (x) => { await qc.cancelQueries({ queryKey: CLE_WEEKEND }); poser(x.index, x.coche); },
    onError: (_e, x) => { poser(x.index, !x.coche); onEchec(); },
    // Relire avant la dernière ferait « décocher » un instant les suivantes.
    onSettled: () => { if (qc.isMutating({ mutationKey: cle }) <= 1) void qc.invalidateQueries({ queryKey: CLE_WEEKEND }); },
  });
}

// ─── Les idées de cuisine ────────────────────────────────────────────────────────────────

export interface Fournee { idees: Idee[]; restantes: number }
export function useIdees() {
  const qc = useQueryClient();
  const cle = ["/api/weekend/idees"];
  const demander = async (autres: boolean): Promise<Fournee> => {
    const { vue, ...f } = await (await apiRequest("POST", "/api/weekend/idees", { autres })).json() as Fournee & { vue: VueWeekend };
    await qc.cancelQueries({ queryKey: CLE_WEEKEND });
    qc.setQueryData(CLE_WEEKEND, vue);
    return f;
  };
  // Rouvrir l'écran relit les idées gardées par le serveur : elles ne sont écrites qu'une fois.
  const lecture = useQuery({ queryKey: cle, queryFn: () => demander(false), staleTime: Infinity, gcTime: 0, retry: false, throwOnError: false });
  const autres = useMutation({ mutationFn: () => demander(true), onSuccess: (f) => qc.setQueryData(cle, f), meta: { erreurGeree: true } });
  return { lecture, autres };
}

// ─── « Ce projet se fait le week-end » ───────────────────────────────────────────────────

export interface EtatProjet {
  seFaitLeWeekend: boolean; proposer: boolean;
  taches: { id: number; titre: string }[]; rituels: { id: number; titre: string; jours: string; heure: string }[];
}
export type ActionProjet = "allumer" | "eteindre" | "refuser";

export function useProjetWeekend(id: number | null, actif: boolean) {
  const qc = useQueryClient();
  const cle = [`/api/weekend/projet/${id}`];
  const lecture = useQuery<EtatProjet>({ queryKey: cle, enabled: actif && id !== null, staleTime: 0, retry: false, throwOnError: false });
  const regler = useMutation({
    mutationFn: async (action: ActionProjet) => (await apiRequest("POST", `/api/weekend/projet/${id}`, { action })).json() as Promise<EtatProjet>,
    // L'état affiché est celui que le serveur a relu, jamais celui qu'on espère.
    onSuccess: (etat) => { qc.setQueryData(cle, etat); },
    onError: () => { void qc.invalidateQueries({ queryKey: cle }); },
    onSettled: () => rafraichir(qc),
  });
  return { etat: lecture.data, regler };
}
