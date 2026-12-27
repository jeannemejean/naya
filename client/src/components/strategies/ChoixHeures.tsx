// Le temps par semaine : trois choix, ou un autre nombre d'heures.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChampNombre } from "./ChampNombre";

const HEURES = [3, 5, 8];
const PASTILLE = "flex min-h-[44px] cursor-pointer items-center rounded-full border-[1.5px] border-[var(--contour)] bg-card px-5 has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2";
export function ChoixHeures({ id, heures, onHeures }: { id: string; heures: number | null; onHeures: (h: number | null, toutDeSuite?: boolean) => void }) {
  const { t } = useTranslation();
  const [autre, setAutre] = useState(heures !== null && !HEURES.includes(heures));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {[...HEURES, null].map((h) => (
        <label key={h ?? "autre"} className={PASTILLE}>
          <input type="radio" name={id} className="sr-only" checked={h === null ? autre : !autre && heures === h} onChange={() => { setAutre(h === null); if (h !== null) onHeures(h, true); }} />
          {h === null ? t("strategies.poser.temps.autre") : t("strategies.poser.temps.heures", { n: h })}
        </label>
      ))}
      {autre && <ChampNombre id={id} aria-label={t("strategies.poser.temps.combien")} className="max-w-[110px]" valeur={heures} onValeur={(n) => { if (n === null || (Number.isInteger(n) && n >= 1 && n <= 40)) onHeures(n); }} />}
    </div>
  );
}
