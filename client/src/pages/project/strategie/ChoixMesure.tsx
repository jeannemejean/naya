// Ce que Naya regarde pour dire si ça marche : une mesure qu'elle relève seule, ou un chiffre que la personne donne.
import { useTranslation } from "react-i18next";
import type { Mesure } from "@shared/strategie/types";
import type { MesureProposee } from "@shared/strategie/vue";
import { CHAMP, GRIS } from "@/components/strategies/formes";

export type Choix = { mesure: Mesure | null; unite: string };
export default function ChoixMesure({ mesures, choix, onChange, erreur }: { mesures: MesureProposee[]; choix: Choix; onChange: (c: Choix) => void; erreur?: string | null }) {
  const { t } = useTranslation();
  const nom = (m: MesureProposee) => t(`strategies.poser.mesures.${m.mesure.startsWith("abonnes") ? "abonnes" : m.mesure}`, { unite: m.unite });
  return (
    <fieldset aria-describedby={erreur ? "erreur-mesure" : undefined}>
      <legend className="font-semibold">{t("strategies.poser.mesure")}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {mesures.map((m) => (
          <label key={m.mesure} className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-champ border-[1.5px] border-[var(--contour)] bg-card px-3.5 py-2 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
            <input type="radio" name="mesure" className="h-4 w-4 shrink-0 accent-[#3957A3]" checked={choix.mesure === m.mesure} onChange={() => onChange({ mesure: m.mesure, unite: m.mesure === "main" ? choix.unite : m.unite })} />
            <span className="min-w-0">{nom(m)}{m.nom && <span className={`block text-[14px] [overflow-wrap:anywhere] ${GRIS}`}>{m.nom}</span>}</span>
          </label>
        ))}
      </div>
      {choix.mesure === "main" && (
        <label className="mt-3 block font-semibold">{t("strategies.poser.unite")}
          <input className={`mt-1 font-normal ${CHAMP}`} value={choix.unite} maxLength={60} placeholder={t("strategies.poser.uniteExemple")} onChange={(e) => onChange({ mesure: "main", unite: e.target.value })} />
        </label>
      )}
      {erreur && <p id="erreur-mesure" role="alert" className="mt-2 text-destructive">{erreur}</p>}
    </fieldset>
  );
}
