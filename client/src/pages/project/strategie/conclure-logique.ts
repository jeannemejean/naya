// PUR. Les phrases de la conclusion : des chiffres comptés par Naya, jamais une explication inventée.
import type { TFunction } from "i18next";
import { departDeBarre } from "@shared/strategie/rythme";
import type { Bilan } from "@shared/strategie/types";
import type { Conclusion, EtapeAvant } from "@shared/strategie/vue";
import { ceQueCaDonne, citer, nb, signeAvant, texteResultat, type Langue } from "@/lib/strategies-textes";

export const cleConclusion = (id: number) => [`/api/strategies/${id}/conclusion`];
const C = "strategies.conclure";

/** « 80 messages envoyés pour 2 clients, en 12 semaines. » ; vide quand il n'y a rien à dire. */
export function phraseLecon(t: TFunction, langue: Langue, c: Pick<Conclusion, "bilan" | "avant" | "semaines">): string {
  const { bilan: b } = c, abonnes = !!b.mesure?.startsWith("abonnes:"), fait = (cle: EtapeAvant["cle"]) => c.avant.find((a) => a.cle === cle && (a.valeur ?? 0) > 0);
  const envoi = abonnes ? fait("posts") : fait("messages") ?? fait("posts");
  const effort = envoi ? signeAvant(t, langue, envoi) : b.faites ? t(`${C}.tachesFaites`, { count: b.faites, n: nb(b.faites, langue) }) : "";
  const depart = departDeBarre(b.mesure ?? null, b.depart ?? null), gagne = b.valeur === null || !b.mesure ? null : b.valeur - depart, enPlus = abonnes || depart > 0;
  const obtenu = gagne === null ? "" : gagne <= 0 && enPlus ? t(`${C}.${abonnes ? "aucunAbonne" : "rienDePlus"}`)
    : t(`${C}.${effort ? "pour" : "obtenu"}`, { quoi: `${ceQueCaDonne(t, langue, b.mesure!, b.unite, gagne)}${enPlus ? t(`${C}.dePlus`) : ""}` });
  if (!effort && !(gagne && gagne > 0)) return "";
  return t(`${C}.lecon`, { quoi: `${effort}${obtenu}`, count: c.semaines });
}

/** « 2 clients sur 3, 30 tâches sur 34 ». */
export function phraseBilan(t: TFunction, langue: Langue, b: Bilan): string {
  const chiffre = b.valeur !== null ? texteResultat(t, langue, { valeur: b.valeur, cible: b.cible, unite: b.unite, mesure: b.mesure ?? null, le: null, indisponible: null, part: 0 }) : b.mesure ? t("strategies.passees.sansChiffre") : "";
  return [chiffre, b.total ? t("strategies.chiffre.taches", { count: b.faites, total: b.total }) : ""].filter(Boolean).join(", ");
}

/** Ce qui vient d'être fait, avec les vrais nombres. */
export function phraseFaite(t: TFunction, r: { retirees: number; campagnes: number; echecs: string[] }): string {
  return [
    t(`${C}.faite`), r.retirees > 0 && t(`${C}.retirees`, { count: r.retirees }), r.campagnes > 0 && t(`${C}.arretees`, { count: r.campagnes }),
    r.echecs.length > 0 && t(`${C}.echecs`, { count: r.echecs.length, noms: r.echecs.map((n) => citer(t, n)).join(", ") }),
  ].filter(Boolean).join(" ");
}

/** Ce que la part faite du plan dit, avant de juger le résultat. */
export const motMiseEnPlace = (b: Bilan): "vraiment" | "moitie" | "peu" | "rien" =>
  !b.prevues ? "rien" : b.faites >= b.prevues * 0.8 ? "vraiment" : b.faites >= b.prevues / 2 ? "moitie" : "peu";
