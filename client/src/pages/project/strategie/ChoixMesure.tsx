// Ce que Naya regarde pour dire si ça marche : une mesure qu'elle relève seule, ou un chiffre que la personne donne.
import { useTranslation } from "react-i18next";
import { nb } from "@/lib/strategies-textes";
import type { Mesure } from "@shared/strategie/types";
import type { MesureProposee } from "@shared/strategie/vue";
import { CHAMP, CHOIX, CONSEIL, GRIS, RADIO } from "@/components/strategies/formes";
import { choixDe } from "./poser-logique";

export type Choix = { mesure: Mesure | null; unite: string };
/** `detail` : d'où vient chaque chiffre, et celle que Naya conseille. */
export default function ChoixMesure({ mesures, choix, onChange, erreur, detail }: { mesures: MesureProposee[]; choix: Choix; onChange: (c: Choix) => void; erreur?: string | null; detail?: boolean }) {
  const { t, i18n } = useTranslation();
  const cle = (m: MesureProposee) => (m.mesure.startsWith("abonnes") ? "abonnes" : m.mesure);
  const nom = (m: MesureProposee) => t(`strategies.poser.mesures.${cle(m)}`, { unite: m.unite });
  const aide = (m: MesureProposee) => (cle(m) === "abonnes" && m.valeur === null ? t("strategies.poser.mesuresAide.sansChiffre") : t(`strategies.poser.mesuresAide.${cle(m)}`, { n: m.valeur === null ? "" : nb(m.valeur, i18n.language) }));
  return (
    <fieldset aria-describedby={erreur ? "erreur-mesure" : undefined}>
      <legend className="font-semibold">{t("strategies.poser.mesure")}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {mesures.map((m) => (
          <label key={m.mesure} className={CHOIX}>
            <input type="radio" name="mesure" className={RADIO} checked={choix.mesure === m.mesure} onChange={() => onChange(choixDe(m, choix))} />
            <span className="min-w-0">{nom(m)}{detail && m.conseillee && mesures.length > 1 && <span className={CONSEIL}>{t("strategies.poser.conseille")}</span>}{m.nom && <span className={`block text-[14px] [overflow-wrap:anywhere] ${GRIS}`}>{m.nom}</span>}{detail && <span className={`block text-[14px] ${GRIS}`}>{aide(m)}</span>}</span>
          </label>
        ))}
      </div>
      {choix.mesure === "main" && (
        <label className="mt-3 block font-semibold">{t("strategies.poser.unite")}
          <input id="poser-unite" className={`mt-1 font-normal ${CHAMP}`} value={choix.unite} maxLength={60} placeholder={t("strategies.poser.uniteExemple")} onChange={(e) => onChange({ mesure: "main", unite: e.target.value })} />
        </label>
      )}
      {erreur && <p id="erreur-mesure" role="alert" className="mt-2 text-destructive">{erreur}</p>}
    </fieldset>
  );
}
