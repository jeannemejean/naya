// Les stratégies conclues : ce qu'elles visaient, ce qu'elles ont donné, et ce qu'elles ont appris.
import { useTranslation } from "react-i18next";
import type { StrategiePassee } from "@shared/strategie/vue";
import { GRIS, LIEN } from "@/components/strategies/formes";
import { Repli } from "@/components/strategies/Repli";
import { toast } from "@/hooks/use-toast";
import { useGeste } from "@/lib/strategies-gestes";
import { jourLong, majuscule, texteFacon } from "@/lib/strategies-textes";
import { phraseBilan } from "./conclure-logique";

export default function Passees({ passees, ouvert }: { passees: StrategiePassee[]; ouvert?: boolean }) {
  const { t, i18n } = useTranslation(), l = i18n.language;
  const annuler = useGeste<number>((id) => ["POST", `/api/strategies/${id}/annuler`, { geste: "conclusion" }], () => toast({ title: t("strategies.gestes.annule") }));
  if (!passees.length) return null;
  const jour = (p: StrategiePassee, j: string) => jourLong(l, p.au ?? j, j);
  return (
    <Repli titre={t("strategies.passees.titre", { n: passees.length })} ouvert={ouvert}>
      <ul className="divide-y divide-[rgb(var(--naya-olive-rgb)/0.14)]">
        {passees.map((p) => {
          const verdict = p.verdict && majuscule(t(`strategies.verdicts.${p.verdict}`)), bilan = p.bilan && phraseBilan(t, l, p.bilan);
          return (
            <li key={p.id} className="space-y-1 py-4 first:pt-0 last:pb-0 [overflow-wrap:anywhere]">
              <p><span className="font-semibold">{p.but}</span>{p.du && p.au && <span className={GRIS}> {t("strategies.passees.dates", { du: jour(p, p.du), au: jour(p, p.au) })}</span>}</p>
              {(verdict || bilan) && <p>{verdict && bilan ? t("strategies.passees.ligne", { verdict, bilan }) : `${verdict || bilan}.`}</p>}
              {p.facon && <p className={GRIS}>{texteFacon(p.facon, l)}.</p>}
              {p.lecon && <p className="whitespace-pre-line">{p.lecon}</p>}
              {p.annulable && <button type="button" className={LIEN} disabled={annuler.isPending} onClick={() => annuler.mutate(p.id)}>{t("strategies.annulables.conclusion")}</button>}
            </li>
          );
        })}
      </ul>
    </Repli>
  );
}
