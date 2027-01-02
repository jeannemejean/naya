// Les étapes d'avant, pour les objectifs sans stratégie : elles retiennent leurs tâches, il faut pouvoir les valider.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ProjectMilestone } from "@shared/schema";
import type { ObjectifVue } from "@shared/strategie/vue";
import { BOUTON, GRIS } from "@/components/strategies/formes";
import { Repli } from "@/components/strategies/Repli";
import { useGeste } from "@/lib/strategies-gestes";

const OUVERTE = ["locked", "unlocked", "active"];
export default function EtapesEnPlace({ projectId, objectifs, saufObjectif }: { projectId: number; objectifs: ObjectifVue[]; saufObjectif: number | null }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery<ProjectMilestone[]>({ queryKey: [`/api/projects/${projectId}/milestones`], throwOnError: false });
  const valider = useGeste<number>((id) => ["POST", `/api/milestones/${id}/confirm`]);
  const ouvertes = data.filter((m) => OUVERTE.includes(m.status ?? "") && (m.goalId === null || m.goalId !== saufObjectif)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!ouvertes.length) return null;
  const groupes = [...new Set(ouvertes.map((m) => m.goalId))].map((id) => ({ id, titre: objectifs.find((g) => g.id === id)?.titre ?? t("strategies.enPlace.sansBut"), etapes: ouvertes.filter((m) => m.goalId === id) }));
  return (
    <Repli titre={t("strategies.enPlace.titre", { count: ouvertes.length })}>
      <p className={`text-[14px] ${GRIS}`}>{t("strategies.enPlace.aide")}</p>
      {groupes.map((g) => (
        <section key={g.id ?? 0} aria-label={g.titre}>
          <h4 className="font-semibold [overflow-wrap:anywhere]">{g.titre}</h4>
          <ul>
            {g.etapes.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[rgb(var(--naya-olive-rgb)/0.1)] py-2 first:border-t-0">
                <span className="min-w-0 [overflow-wrap:anywhere]">{m.title}{m.status === "locked" && <span className={`block text-[14px] ${GRIS}`}>{t("strategies.enPlace.attend")}</span>}</span>
                {m.status !== "locked" && <button type="button" className={BOUTON} disabled={valider.isPending} aria-label={t("strategies.enPlace.faitX", { titre: m.title })} onClick={() => valider.mutate(m.id)}>{t("strategies.enPlace.fait")}</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Repli>
  );
}
