// Ce que l'IA sait de la stratégie en cours (spec 2026-12-27, « Contexte de l'IA »). Pour les appels qui
// parlent à la personne seulement : naya-context.ts ne le lit pas pour un texte adressé à quelqu'un d'autre.
import type { StrategiePassee, VueStrategie } from "@shared/strategie/vue";
import { jourLong, nomMesure, VERDICT } from "./mots";

export type LeconPassee = Pick<StrategiePassee, "but" | "verdict" | "lecon">;
const NB_LECONS = 3;
/** Un texte écrit à la main tient sur une ligne : il ne peut pas ouvrir une section du contexte. */
const uneLigne = (s: string) => s.replace(/\s+/g, " ").trim();

/** PURE. `lecons` : la plus récente d'abord. Null : rien à dire. */
export function blocStrategie(vue: VueStrategie | null, lecons: readonly LeconPassee[]): string | null {
  const st = vue?.statut === "en_cours" ? vue.strategie : null;
  const apprises = lecons.filter((l) => l.lecon?.trim()).slice(0, NB_LECONS)
    .map((l) => `- « ${uneLigne(l.but)} »${l.verdict ? ` (${VERDICT[l.verdict]})` : ""} : ${uneLigne(l.lecon!)}`);
  const blocs: string[] = [];
  if (vue && st) {
    const mep = vue.miseEnPlace, r = vue.resultat, a = st.arret;
    const nom = uneLigne(nomMesure(st.mesure, st.unite)), dejaLa = st.mesure !== "clients" && st.depart ? ` (départ : ${st.depart})` : "";
    const lignes = [
      `But : ${uneLigne(st.but)}, d'ici le ${jourLong(st.echeance)}.`,
      st.facon ? `Façon : ${uneLigne(st.facon.titre)}.` : "",
      mep?.total ? `Mise en place : ${mep.faites} tâches faites sur ${mep.prevues} prévues à ce jour (${mep.total} en tout).` : "",
      !st.mesure ? "Résultat : pas encore de mesure choisie."
        : !r || r.valeur === null ? `Résultat : indisponible en ce moment (${nom}). Ne suppose aucun chiffre.`
          : `Résultat : ${r.valeur}${st.cible === null ? "" : ` sur ${st.cible}`} ${nom}${dejaLa}.`,
      a ? `Point d'arrêt : le ${jourLong(a.date)}, il faut au moins ${a.seuil} ${uneLigne(nomMesure(a.mesure, st.unite))}${a.valeur === null ? "" : ` (${a.valeur} aujourd'hui)`}, sinon elle est à revoir.` : "",
      "C'est la seule stratégie de ce projet : ce que tu proposes la sert, sans en ouvrir une autre à côté.",
    ];
    blocs.push(`## Stratégie en cours\n${lignes.filter(Boolean).join("\n")}`);
  }
  if (apprises.length) blocs.push(`## Ce que les stratégies passées ont appris\n${apprises.join("\n")}`);
  return blocs.length ? blocs.join("\n\n") : null;
}

export async function blocDuProjet(userId: string, projectId: number, maintenant: Date): Promise<string | null> {
  const { vueStrategie } = await import("./vue");
  const vue = await vueStrategie(userId, projectId, maintenant, undefined, { leger: true });
  return vue ? blocStrategie(vue, vue.passees) : null;
}
