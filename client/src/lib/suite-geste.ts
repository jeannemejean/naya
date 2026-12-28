// Après un geste sur le planning (déposer, étirer, reprogrammer) : ce que Naya a dû faire d'autre,
// en une phrase. `null` quand tout est là où elle l'a mis : rien à dire.
import type { TFunction } from "i18next";
import { jourAffiche } from "./date-affichee";

export interface ReponseGeste {
  title?: string; scheduledDate?: string | null; scheduledTime?: string | null;
  reportees?: Array<{ titre: string; jour: string | null }>;
  /** Le jour demandé tombe pendant ses vacances. */
  vacances?: boolean;
  /** L'heure demandée tombe dans la moitié de la journée où elle ne travaille pas. */
  demiJournee?: "half-am" | "half-pm";
}

const jourEnLettres = (jour: string, langue: string) => jourAffiche(jour, langue, { weekday: "long", day: "numeric", month: "long" });

export function suiteGeste(
  t: TFunction, langue: string, voulu: { jour?: string | null; heure?: string | null }, recu: ReponseGeste | null,
): string | null {
  if (!recu) return null;
  const phrases: string[] = [];
  const titre = recu.title ?? "";
  const demi = recu.demiJournee ? `planning.suite.demi.${recu.demiJournee}` : null;
  if (voulu.jour && recu.scheduledDate && recu.scheduledDate !== voulu.jour) {
    phrases.push(t(recu.vacances ? "planning.suite.vacances" : demi ? `${demi}.jour` : "planning.suite.autreJour", { titre, jour: jourEnLettres(recu.scheduledDate, langue) }));
  } else if (voulu.heure && !recu.scheduledTime) {
    phrases.push(t("planning.suite.aCaser", { titre }));
  } else if (voulu.heure && recu.scheduledTime !== voulu.heure) {
    phrases.push(t(demi ? `${demi}.heure` : "planning.suite.autreHeure", { titre, heure: recu.scheduledTime }));
  }
  const parties = (recu.reportees ?? []).filter((r) => r.jour);
  if (parties.length === 1) {
    phrases.push(t("planning.suite.reporteeUne", { titre: parties[0].titre, jour: jourEnLettres(parties[0].jour!, langue) }));
  } else if (parties.length > 1) {
    const premiers = parties.slice(0, 2).map((r) => t("planning.suite.citation", { titre: r.titre })).join(", ");
    phrases.push(t("planning.suite.reporteesPlusieurs", { n: parties.length, titres: parties.length > 2 ? `${premiers}…` : `${premiers}.` }));
  }
  return phrases.length > 0 ? phrases.join(" ") : null;
}
