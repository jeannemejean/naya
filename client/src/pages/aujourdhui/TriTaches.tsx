// Le tri des tâches qui traînent (spec 2026-12-17) : trois groupes, ce que Naya range, regroupe et
// garde, chacun avec sa raison. Décocher une ligne, c'est garder la tâche comme elle est.
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { DecisionTri, LigneTri } from "@shared/tri-taches";

const ORDRE: DecisionTri[] = ["ranger", "regrouper", "garder"];

export function TriTaches({ tri, lignes, onBasculer }: { tri: LigneTri[]; lignes: Set<number>; onBasculer: (i: number) => void }) {
  const { t } = useTranslation();
  const numerotees = tri.map((l, i) => ({ l, i }));
  return (
    <div className="mt-4 space-y-5">
      {ORDRE.map((decision) => {
        const groupe = numerotees.filter((x) => x.l.decision === decision);
        if (groupe.length === 0) return null;
        return (
          <section key={decision} aria-label={t(`triTaches.${decision}`)}>
            <h3 className="text-[13px] font-semibold text-muted-foreground">{t(`triTaches.${decision}`)} · {groupe.length}</h3>
            <ul className="mt-1 divide-y divide-border">
              {groupe.map(({ l, i }) => {
                const coche = lignes.has(i);
                const titre = l.nouveauTitre ?? l.titre;
                const corps = (
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] leading-[1.4] text-foreground">{titre}</span>
                    {decision === "regrouper" && (
                      <span className="block break-words text-[13px] leading-[1.45] text-muted-foreground">
                        {t("triTaches.remplace", { titres: [l, ...l.avec].map((x) => `«\u00a0${x.titre}\u00a0»`).join(", ") })}
                      </span>
                    )}
                    {l.objectif && <span className="block break-words text-[13px] text-muted-foreground">{t("triTaches.pour", { objectif: l.objectif.titre })}</span>}
                    {decision !== "garder" && (
                      <span className="block break-words text-[13px] leading-[1.45] text-muted-foreground">{coche ? l.raison : t("triTaches.laissee")}</span>
                    )}
                  </span>
                );
                return (
                  <li key={l.id}>
                    {decision === "garder" ? <div className="flex py-2">{corps}</div> : (
                      <label className={cn("flex min-h-[44px] cursor-pointer items-start gap-3 py-2.5", !coche && "opacity-60")}>
                        <input type="checkbox" checked={coche} onChange={() => onBasculer(i)} className="mt-0.5 h-5 w-5 shrink-0 accent-[color:var(--primary)]" />
                        {corps}
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
