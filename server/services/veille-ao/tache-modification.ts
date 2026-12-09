// Rectificatifs BOAMP (spec 2026-12-09) : la tâche qui prévient Jeanne qu'un acheteur a modifié,
// annulé ou attribué un appel d'offres sur lequel elle travaille. Pur.
import type { LigneModifiee } from "./pipeline";

const OBJET_MAX = 50;
const LIBELLE = { rectificatif: "Rectificatif", annulation: "Annulation", attribution: "Avis d'attribution" } as const;

const jourCourt = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }).format(new Date(iso));

export function tacheModification(l: LigneModifiee, aujourdhui: string) {
  const o = l.objet.replace(/\s+/g, " ").trim();
  const objet = o.length > OBJET_MAX ? `${o.slice(0, OBJET_MAX).trimEnd()}…` : o;
  const m = l.modif;
  const title = m.type === "annulation" ? `L'appel d'offres « ${objet} » est annulé`
    : m.type === "attribution" ? `L'appel d'offres « ${objet} » est attribué`
    : `L'acheteur a modifié l'appel d'offres « ${objet} »${m.nouvelleDateLimite ? ` : date limite le ${jourCourt(m.nouvelleDateLimite)}` : ""}`;
  return {
    title,
    type: "planning", category: "planning",
    priority: m.type !== "rectificatif" || m.nouvelleDateLimite ? 1 : 2,
    projectId: l.projectId, scheduledDate: aujourdhui, estimatedDuration: 10, source: "veille_ao",
    pourquoi: `${LIBELLE[m.type]} publié${m.type === "annulation" ? "e" : ""} au BOAMP (${m.avisId})${m.resume ? ` : ${m.resume}` : "."}`,
    actionData: { lien: `/appels-offres?ao=${l.id}`, appelOffresId: l.id },
  };
}
