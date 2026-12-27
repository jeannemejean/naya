// Les stratégies conclues : ce qu'elles visaient, et le verdict.
import { useTranslation } from "react-i18next";
import type { StrategiePassee } from "@shared/strategie/vue";
import { Repli } from "@/components/strategies/Repli";

export default function Passees({ passees }: { passees: StrategiePassee[] }) {
  const { t } = useTranslation();
  if (!passees.length) return null;
  return (
    <Repli titre={t("strategies.passees.titre", { n: passees.length })}>
      <ul className="space-y-1">{passees.map((p) => <li key={p.id} className="[overflow-wrap:anywhere]">{p.but}{p.verdict ? ` : ${t(`strategies.verdicts.${p.verdict}`)}` : ""}</li>)}</ul>
    </Repli>
  );
}
