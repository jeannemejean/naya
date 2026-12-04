// Budget de production par projet (spec 2026-12-04) : combien de contenus à produire par
// semaine, en temps normal et pendant un lancement. Visible seulement sous drapeau.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";

type Budget = { habituel: number; max: number };
type Reponse = { actif: boolean; projets: { id: number; nom: string; budget: Budget | null }[] };

const CLE = ["/api/campagnes/budget"];
const VALEURS = [0, 1, 2, 3, 4, 5, 6, 7];

export default function BudgetProduction() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [erreur, setErreur] = useState(false);
  const { data } = useQuery<Reponse>({ queryKey: CLE, queryFn: () => fetchJson("/api/campagnes/budget") });
  const regler = useMutation({
    mutationFn: ({ id, budget }: { id: number; budget: Budget | null }) =>
      apiRequest("PUT", `/api/projects/${id}/budget-production`, { budget }),
    onSuccess: () => { setErreur(false); qc.invalidateQueries({ queryKey: CLE }); },
    onError: () => setErreur(true),
  });
  if (!data?.actif || data.projets.length === 0) return null;
  const changer = (id: number, b: Budget | null, champ: keyof Budget, v: number) => {
    const base = b ?? { habituel: v, max: v };
    const suivant = { ...base, [champ]: v };
    // max jamais sous l'habituel
    if (champ === "habituel" && suivant.max < v) suivant.max = v;
    if (champ === "max" && suivant.habituel > v) suivant.habituel = v;
    regler.mutate({ id, budget: suivant });
  };
  const select = "rounded-md border border-border bg-card px-2 py-1 text-[14px] text-foreground";
  return (
    <section aria-label={t("campagnesBudget.reglage.titre")} className="border-b border-border bg-card px-4 py-4 sm:px-6">
      <p className="text-[13px] font-semibold text-muted-foreground">{t("campagnesBudget.reglage.titre")}</p>
      <p className="mt-1 text-[14px] leading-[1.5] text-muted-foreground">{t("campagnesBudget.reglage.intro")}</p>
      <ul className="mt-3 space-y-2">
        {data.projets.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-foreground">
            <span className="min-w-0 font-medium">{p.nom}</span>
            <label className="flex items-center gap-1">
              <select className={select} value={p.budget?.habituel ?? ""} disabled={regler.isPending}
                onChange={(e) => e.target.value === "" ? regler.mutate({ id: p.id, budget: null }) : changer(p.id, p.budget, "habituel", Number(e.target.value))}>
                <option value="">{t("campagnesBudget.reglage.aucun")}</option>
                {VALEURS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <span>{t("campagnesBudget.reglage.habituel")}</span>
            </label>
            {p.budget && (
              <label className="flex items-center gap-1">
                <select className={select} value={p.budget.max} disabled={regler.isPending}
                  onChange={(e) => changer(p.id, p.budget, "max", Number(e.target.value))}>
                  {VALEURS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <span>{t("campagnesBudget.reglage.max")}</span>
              </label>
            )}
          </li>
        ))}
      </ul>
      {erreur && <p role="alert" className="mt-2 text-[14px] text-destructive">{t("campagnesBudget.reglage.erreur")}</p>}
    </section>
  );
}
