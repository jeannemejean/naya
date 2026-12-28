// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectifs 2-5) : la journée, liste unique. PUR.
// Urgences d'abord, puis les questions et gestes de Naya, puis tout le reste à son heure ; chaque
// élément a sa raison et, quand il existe, son geste direct.
import type { LigneNaya } from "@shared/accueil";
import type { Vacances } from "@shared/vacances";
import type { TacheJour } from "../useActionsTaches";

export type TacheV2 = TacheJour & { urgent?: boolean | null; leadId?: number | null };
export type PublicationV2 = { id: number; titre: string; heure: string; reseau: string };
export type ActionElement = "repondre" | "valider" | "relancer" | "naya" | null;
export type ElementJournee = {
  cle: string; genre: "tache" | "agenda" | "ligne" | "publication"; heure: string | null; titre: string; raison: string;
  duree: number | null; urgent: boolean; cleDuJour: boolean; fait: boolean;
  tache?: TacheV2; ligne?: LigneNaya; publication?: PublicationV2; action: ActionElement;
};

export function dureeLisible(min: number): string {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** Le mot du bouton : une ligne qui mène ailleurs peut dire son vrai geste. */
export const motDe = (e: ElementJournee): string => (e.ligne?.action.kind === "lien" && e.ligne.action.mot) || String(e.action);

const estAgenda = (t: TacheV2) => t.source === "gcal" || t.type === "gcal_event";

function actionDe(t: TacheV2): ActionElement {
  if (t.source === "reponse_prospect") return "repondre";
  if (t.source === "accueil_urgence") return "valider";
  if (t.leadId != null && (t.source === "relance_prospect" || t.type === "outreach")) return "relancer";
  return null;
}

export function journeeV2(
  taches: TacheV2[], lignes: LigneNaya[], publications: PublicationV2[], tachesCles: number[], projets: Map<number, string>,
): ElementJournee[] {
  const cles = new Set(tachesCles);
  const vus = new Set<number>();
  const elements: ElementJournee[] = [];
  for (const t of taches) {
    if (t.type === "milestone" || t.source === "milestone" || vus.has(t.id)) continue;
    vus.add(t.id);
    const agenda = estAgenda(t);
    const duree = t.estimatedDuration ?? null;
    const raison = agenda ? "Google Agenda"
      : (t.pourquoi?.trim() || [t.projectId != null ? projets.get(t.projectId) : null, duree ? dureeLisible(duree) : null].filter(Boolean).join(" · "));
    elements.push({
      cle: `tache-${t.id}`, genre: agenda ? "agenda" : "tache", heure: t.scheduledTime ?? null, titre: t.title, raison,
      duree, urgent: !agenda && t.urgent === true, cleDuJour: cles.has(t.id), fait: t.completed === true, tache: t,
      action: agenda ? null : actionDe(t),
    });
  }
  for (const l of lignes) {
    elements.push({ cle: `ligne-${l.cle}`, genre: "ligne", heure: null, titre: l.titre, raison: l.raison, duree: l.duree, urgent: false, cleDuJour: false, fait: false, ligne: l, action: "naya" });
  }
  for (const p of publications) {
    elements.push({ cle: `publication-${p.id}`, genre: "publication", heure: p.heure, titre: p.titre, raison: "Publié par Naya · rien à faire", duree: null, urgent: false, cleDuJour: false, fait: false, publication: p, action: null });
  }
  const rang = (e: ElementJournee) => (e.urgent && !e.fait ? 0 : e.genre === "ligne" ? 1 : e.heure ? 2 : 3);
  return elements
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rang(a.e) - rang(b.e) || (a.e.heure ?? "").localeCompare(b.e.heure ?? "") || a.i - b.i)
    .map(({ e }) => e);
}

const NOMBRES = ["Zéro", "Une", "Deux", "Trois", "Quatre", "Cinq"];

const jourLong = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(" 1 ", " 1er ");

export function resumeJournee(elements: ElementJournee[], date: string, etat: "chargement" | "erreur" | "pret" = "pret", vacances: Vacances | null = null): string {
  const jour = jourLong(date);
  const titre = jour.charAt(0).toUpperCase() + jour.slice(1);
  // Tant que la journée n'est pas lue, on ne dit pas « rien de prévu » (faux le temps du chargement).
  if (etat !== "pret") return titre;
  if (vacances) return `${titre} : tu es en vacances${vacances.fin > date ? ` jusqu'au ${jourLong(vacances.fin)}` : ""}.`;
  const siennes = elements.filter((e) => e.genre === "tache" || e.genre === "ligne");
  const aFaire = siennes.filter((e) => !e.fait);
  if (aFaire.length === 0) return siennes.length > 0 ? `${titre} : tout est fait.` : `${titre} : rien de prévu.`;
  const minutes = aFaire.reduce((s, e) => s + (e.duree ?? 0), 0);
  const urgents = aFaire.filter((e) => e.urgent).length;
  const base = `${titre} : ${aFaire.length} tâche${aFaire.length > 1 ? "s" : ""}${minutes ? `, ${dureeLisible(minutes)}` : ""}.`;
  if (urgents === 0) return base;
  const n = NOMBRES[urgents] ?? String(urgents);
  return urgents === 1 ? `${base} Une chose urgente est placée en premier.` : `${base} ${n} choses urgentes sont placées en premier.`;
}
