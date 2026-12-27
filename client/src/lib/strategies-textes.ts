// Les phrases des écrans Projets et Stratégie. Le serveur donne une clé et des valeurs, jamais un texte :
// tout ce qui se lit est écrit ici, dans la langue de la personne.
import type { TFunction } from "i18next";
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { Etat } from "@shared/strategie/etat";
import type { Facon, JourISO, Mesure } from "@shared/strategie/types";
import type { EtapeAvant, LigneProjet, Phrase, QuandTache, Tableau } from "@shared/strategie/vue";
import { jourAffiche } from "./date-affichee";

export type Langue = string | undefined;
const anglais = (l: Langue) => !!l?.startsWith("en");
/** Un nom dans une phrase, avec les guillemets de la langue. */
export const citer = (t: TFunction, nom: string) => t("strategies.citer", { nom, interpolation: { escapeValue: false } });
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « 1er mars » : le navigateur écrit « 1 mars ». */
const premier = (s: string, l: Langue) => (anglais(l) ? s : s.replace(/(^|\s)1 (?=\p{L})/u, "$11er "));

export const nb = (n: number, langue: Langue) => new Intl.NumberFormat(anglais(langue) ? "en-GB" : "fr-FR", { maximumFractionDigits: 1 }).format(n);

/** « 8 mars », avec l'année seulement à plus de six mois d'une autre année : « 4 mars » lu en décembre est clair. */
export function jourLong(langue: Langue, aujourdhui: JourISO, jour: JourISO, semaine = false): string {
  const autreAnnee = jour.slice(0, 4) !== aujourdhui.slice(0, 4) && Math.abs(ecart(aujourdhui, jour)) > 183;
  return premier(jourAffiche(jour, langue, { ...(semaine ? { weekday: "long" } : {}), day: "numeric", month: "long", ...(autreAnnee ? { year: "numeric" } : {}) }).replace(",", ""), langue);
}
/** « aujourd'hui », « demain », « lundi » dans les six jours, sinon « lundi 8 février ». */
export function jourProche(t: TFunction, langue: Langue, aujourdhui: JourISO, jour: JourISO): string {
  if (jour === aujourdhui) return t("strategies.quand.aujourdhui");
  if (jour === jourPlus(aujourdhui, 1)) return t("strategies.quand.demain");
  const dans = ecart(aujourdhui, jour);
  return dans > 0 && dans < 7 ? jourAffiche(jour, langue, { weekday: "long" }) : jourLong(langue, aujourdhui, jour, true);
}
/** « 10 h », « 14 h 30 » ; en anglais, « 14:30 ». */
export function heureAffichee(langue: Langue, heure: string): string {
  const [h, m] = heure.split(":");
  return anglais(langue) ? `${h}:${m}` : `${Number(h)} h${m && m !== "00" ? ` ${m}` : ""}`;
}
export function quand(t: TFunction, langue: Langue, aujourdhui: JourISO, q: QuandTache): string {
  if (q.semaine) return t("strategies.quand.semaine", { jour: jourLong(langue, aujourdhui, q.semaine) });
  if (!q.jour) return "";
  const jour = jourProche(t, langue, aujourdhui, q.jour);
  return q.heure ? t("strategies.quand.avecHeure", { jour, heure: heureAffichee(langue, q.heure) }) : jour;
}
export const avantLe = (t: TFunction, langue: Langue, aujourdhui: JourISO, jour: JourISO) => t("strategies.quand.avantLe", { jour: jourLong(langue, aujourdhui, jour) });

/** « 4 h 45 » ; en anglais, « 4 h 45 min ». Au quart d'heure : c'est une estimation. */
export function dureeSemaine(langue: Langue, minutes: number): string {
  const m = Math.max(15, Math.round(minutes / 15) * 15), h = Math.floor(m / 60), reste = m % 60;
  return !h ? `${reste} min` : !reste ? `${h} h` : `${h} h ${reste}${anglais(langue) ? " min" : ""}`;
}
/** « avec des messages courts » : le complément se lit après « avec » (« with »), sans le répéter. */
export function complementFacon(f: Pick<Facon, "complement">, langue: Langue): string {
  const c = f.complement.trim().replace(/[.,\s]+$/, "");
  return !c || /^(avec|with|en|sur|par|dans|chez|pour|sans|by|through|on|for|without)\s/i.test(c) ? c : `${anglais(langue) ? "with" : "avec"} ${c}`;
}
/** « Écrire à des marques, avec des messages aux marques que tu vises ». */
export function texteFacon(f: Pick<Facon, "titre" | "complement">, langue: Langue, dansUnePhrase = false): string {
  const net = (s: string) => s.trim().replace(/[.,\s]+$/, ""), titre = net(f.titre), c = complementFacon(f, langue);
  const debut = dansUnePhrase && !anglais(langue) && /^\p{Lu}\p{Ll}/u.test(titre) ? titre.charAt(0).toLowerCase() + titre.slice(1) : titre;
  return c ? `${debut}, ${c}` : debut;
}
/** « 3 rendez-vous », « 1 240 abonnés Instagram », « 6 personnes ». */
export function ceQueCaDonne(t: TFunction, langue: Langue, mesure: Mesure | null, unite: string, valeur: number): string {
  const cle = mesure?.startsWith("abonnes") ? "abonnes" : mesure ?? "main";
  return t(`strategies.mesures.${cle}`, { count: valeur, n: nb(valeur, langue), unite }).trim();
}
export function texteResultat(t: TFunction, langue: Langue, r: NonNullable<LigneProjet["resultat"]>, aujourdhui: JourISO = r.le ?? ""): string {
  if (r.valeur !== null) {
    const valeur = ceQueCaDonne(t, langue, r.mesure, r.unite, r.valeur);
    return r.cible === null ? valeur : t("strategies.chiffre.surCible", { valeur, cible: nb(r.cible, langue) });
  }
  if (r.indisponible === "agenda_non_relie") return t("strategies.chiffre.agenda");
  if (r.indisponible) return r.le ? t("strategies.chiffre.depuis", { jour: jourLong(langue, aujourdhui || r.le, r.le) }) : t("strategies.chiffre.indisponible");
  return t("strategies.chiffre.pasEncore");
}
export const signeAvant = (t: TFunction, langue: Langue, a: EtapeAvant) => t(`strategies.avant.${a.cle}`, { count: a.valeur ?? 0, n: nb(a.valeur ?? 0, langue) });

export function phraseTete(t: TFunction, langue: Langue, tb: Tableau): string {
  const jour = majuscule(jourLong(langue, tb.aujourdhui, tb.aujourdhui, true));
  if (!tb.projets.length) return jour;
  return tb.besoins ? t("strategies.tete.besoins", { count: tb.besoins, jour }) : t("strategies.tete.avance", { jour });
}

export const libelleEtat = (t: TFunction, e: Etat) => t(`strategies.etats.${e.code}`, { count: e.jours ?? 0 });

const JOURS = ["jusquau", "echeance", "depuis"];
export function phraseEtat(t: TFunction, langue: Langue, aujourdhui: JourISO, p: Phrase): string {
  const v: Record<string, string | number> = { ...p.valeurs };
  for (const k of JOURS) if (typeof v[k] === "string") v[k] = jourLong(langue, aujourdhui, v[k] as string);
  if (p.cle === "prochaine") {
    v.jour = majuscule(jourProche(t, langue, aujourdhui, v.jour as string));
    v.titre = String(v.titre).trim().replace(/[.…]+$/, "");
  } else if (typeof v.jour === "string") v.jour = jourLong(langue, aujourdhui, v.jour);
  if (p.cle === "arret_atteint") {
    v.seuil = ceQueCaDonne(t, langue, v.mesure as Mesure, String(v.unite ?? ""), v.seuil as number);
  }
  for (const k of ["valeur", "cible"]) if (typeof v[k] === "number") v[k] = nb(v[k] as number, langue);
  return t(`strategies.phrases.${p.cle}`, { ...v, ...(typeof p.valeurs.n === "number" ? { count: p.valeurs.n } : {}) });
}
