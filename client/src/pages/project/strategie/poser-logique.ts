// PUR. Les réponses d'une stratégie qui se prépare : ce qui manque, ce qui change, la phrase qui les résume.
import type { TFunction } from "i18next";
import { faconChoisie } from "@shared/strategie/brouillon";
import { arretPropose, rythmeNecessaire, seuilPropose } from "@shared/strategie/rythme";
import type { Arret, Brouillon, JourISO } from "@shared/strategie/types";
import { validerArret, validerBut, type CodeArret, type CodeBut } from "@shared/strategie/valider";
import type { MesureProposee } from "@shared/strategie/vue";
import { ceQueCaDonne, jourLong, nb, texteFacon, type Langue } from "@/lib/strategies-textes";

export type Contexte = { aujourdhui: JourISO; mesures: MesureProposee[] };
export type CodePose = CodeBut | CodeArret | "facon_manque";
/** Le champ où corriger. */
export const CHAMP_DE: Record<CodePose, string> = {
  but_vide: "poser-but", mesure_manque: "poser-mesure", unite_manque: "poser-unite", cible_manque: "poser-cible", cible_atteinte: "poser-cible", date_manque: "poser-date", date_passee: "poser-date",
  facon_manque: "poser-facon", arret_date: "poser-arret-date", arret_seuil: "poser-arret-seuil",
};

const CHAMPS = ["etape", "goalId", "but", "mesure", "unite", "depart", "cible", "echeance", "choix", "idee", "heures", "retirees", "arret", "attente"] as const;
type Champs = Partial<Pick<Brouillon, (typeof CHAMPS)[number]>>;
const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Le chiffre du jour, d'où part la stratégie. Clients, rendez-vous et réponses se comptent à partir de la pose. */
export function valeurDuJour(b: Brouillon, mesures: MesureProposee[]): number | null {
  if (b.mesure === "main") return b.depart ?? 0;
  return b.mesure?.startsWith("abonnes:") ? mesures.find((m) => m.mesure === b.mesure)?.valeur ?? null : 0;
}

/** Ce qui manque pour quitter l'étape ouverte, ou null. */
export function manqueA(b: Brouillon, ctx: Contexte): CodePose | null {
  if (b.etape === 1) return validerBut({ ...b, valeur: valeurDuJour(b, ctx.mesures), aujourdhui: ctx.aujourdhui });
  if (b.etape === 2) return faconChoisie(b) ? null : "facon_manque";
  return b.echeance && b.arret?.seuil ? validerArret(b.arret, { aujourdhui: ctx.aujourdhui, echeance: b.echeance, mesure: b.mesure, cible: b.cible }) : null;
}

/** Le point d'arrêt à écrire en arrivant au plan, ou null s'il tient. Un nombre effacé exprès (0) ne revient pas. */
export function arretEnArrivant(b: Brouillon, ctx: Contexte): Arret | null {
  if (!b.echeance || !b.mesure || !b.cible) return null;
  const efface = !!b.arret && !b.arret.seuil;
  const code = b.arret ? validerArret(b.arret, { aujourdhui: ctx.aujourdhui, echeance: b.echeance, mesure: b.mesure, cible: b.cible }) : "arret_date";
  if (!code || (efface && code === "arret_seuil")) return null;
  return { date: arretPropose(ctx.aujourdhui, b.echeance), mesure: b.mesure, seuil: efface ? 0 : seuilPropose(valeurDuJour(b, ctx.mesures) ?? 0, b.cible) };
}

/** « Autre chose » ne reprend pas l'unité d'une mesure connue. */
export const choixDe = (m: Pick<MesureProposee, "mesure" | "unite">, choix: Pick<Brouillon, "mesure" | "unite">): Pick<Brouillon, "mesure" | "unite"> =>
  ({ mesure: m.mesure, unite: m.mesure !== "main" ? m.unite : choix.mesure === "main" ? choix.unite : "" });
/** 3 clients ne devient pas 3 abonnés : une autre mesure repart d'un nombre vide. */
export function changerMesure(b: Brouillon, c: Pick<Brouillon, "mesure" | "unite">): Champs {
  return c.mesure === b.mesure ? { unite: c.unite } : { ...c, cible: null, depart: null, arret: null };
}
/** La mesure conseillée, ou la seule possible, est déjà choisie. */
export function premieresReponses(b: Brouillon, mesures: MesureProposee[]): Brouillon {
  const m = b.mesure ? null : mesures.find((x) => x.conseillee) ?? (mesures.length === 1 ? mesures[0] : null);
  return m ? { ...b, mesure: m.mesure, unite: m.unite } : b;
}

export function corpsPatch(avant: Brouillon, apres: Brouillon): Champs {
  return Object.fromEntries(CHAMPS.filter((k) => !pareil(avant[k], apres[k])).map((k) => [k, apres[k]]));
}
/** En quittant la page : rien, tant que la personne n'a rien répondu. La mesure choisie d'avance ne compte pas. */
export const corpsEnPartant = (avant: Brouillon, apres: Brouillon, repondu: boolean): Champs => (repondu ? corpsPatch(avant, apres) : {});
/** La réponse du serveur, sauf ce que la personne a changé depuis `base`. */
export function fusionner(local: Brouillon, base: Brouillon, recu: Brouillon): Brouillon {
  return { ...recu, ...corpsPatch(base, local) };
}

export function phraseResume(t: TFunction, langue: Langue, aujourdhui: JourISO, b: Brouillon): string {
  if (!b.mesure || !b.cible) return t("strategies.poser.resume.vide");
  const jour = (j: JourISO) => jourLong(langue, aujourdhui, j), quoi = ceQueCaDonne(t, langue, b.mesure, b.unite, b.cible), facon = b.etape > 1 ? faconChoisie(b) : null;
  return [
    b.echeance ? t("strategies.poser.resume.but", { quoi, jour: jour(b.echeance) }) : t("strategies.poser.resume.sansDate", { quoi }),
    facon && t("strategies.poser.resume.facon", { facon: texteFacon(facon, langue, true) }),
    b.etape > 1 && b.heures && t("strategies.poser.resume.heures", { n: nb(b.heures, langue) }),
    b.etape > 2 && !!b.arret?.seuil && t("strategies.poser.resume.arret", { jour: jour(b.arret.date), seuil: ceQueCaDonne(t, langue, b.arret.mesure, b.unite, b.arret.seuil) }),
  ].filter(Boolean).join(" ");
}

/** Combien il en faut par semaine, face au rythme actuel quand Naya le connaît. */
export function phraseRythme(t: TFunction, langue: Langue, b: Brouillon, ctx: Contexte): string | null {
  const valeur = valeurDuJour(b, ctx.mesures);
  if (!b.cible || !b.echeance || valeur === null) return null;
  const r = rythmeNecessaire({ valeur, cible: b.cible, aujourdhui: ctx.aujourdhui, echeance: b.echeance });
  if (!r) return null;
  const actuel = ctx.mesures.find((m) => m.mesure === b.mesure)?.parSemaine ?? 0, semaines = Math.floor(1 / r);
  return [
    semaines > 1 ? t("strategies.poser.rythme.semaines", { n: nb(semaines, langue) }) : t("strategies.poser.rythme.parSemaine", { n: nb(Math.ceil(r), langue) }),
    actuel > 0 && t("strategies.poser.rythme.actuel", { n: nb(actuel, langue) }),
  ].filter(Boolean).join(" ");
}
