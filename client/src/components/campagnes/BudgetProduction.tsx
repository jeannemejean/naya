// Budget de production par projet (spec 2026-12-04) : combien de contenus à produire par
// semaine, en temps normal et pendant un lancement. Visible seulement sous drapeau.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, Minus, Plus, X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { pasBudget, resumeBudgets, BUDGET_MAX, type Budget } from "./budget-pas";

type Reponse = { actif: boolean; projets: { id: number; nom: string; budget: Budget | null }[] };

const CLE = ["/api/campagnes/budget"];
const CLE_OUVERT = "naya.budgetProduction.ouvert";
const lireOuvert = () => { try { return localStorage.getItem(CLE_OUVERT) === "1"; } catch { return false; } };

function Cran({ valeur, onPas, libelle }: { valeur: number; onPas: (d: number) => void; libelle: string }) {
  const { t } = useTranslation();
  const bouton = "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={libelle} className="inline-flex items-center rounded-full border border-border bg-background p-0.5">
      <button type="button" className={bouton} disabled={valeur <= 0} onClick={() => onPas(-1)} aria-label={t("campagnesBudget.reglage.moins")}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-7 text-center text-[16px] font-semibold tabular-nums text-foreground" aria-live="polite">{valeur}</span>
      <button type="button" className={bouton} disabled={valeur >= BUDGET_MAX} onClick={() => onPas(1)} aria-label={t("campagnesBudget.reglage.plus")}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export default function BudgetProduction() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [erreur, setErreur] = useState(false);
  const [ouvert, setOuvert] = useState(lireOuvert);
  const basculer = () => setOuvert((o) => { try { localStorage.setItem(CLE_OUVERT, o ? "0" : "1"); } catch { /* sans stockage */ } return !o; });
  const { data } = useQuery<Reponse>({ queryKey: CLE, queryFn: () => fetchJson("/api/campagnes/budget") });
  const regler = useMutation({
    mutationFn: ({ id, budget }: { id: number; budget: Budget | null }) =>
      apiRequest("PUT", `/api/projects/${id}/budget-production`, { budget }),
    // Le chiffre bouge tout de suite, sans attendre le serveur.
    onMutate: ({ id, budget }) => {
      qc.setQueryData<Reponse>(CLE, (d) => d && { ...d, projets: d.projets.map((p) => (p.id === id ? { ...p, budget } : p)) });
    },
    onSuccess: () => setErreur(false),
    onError: () => setErreur(true),
    onSettled: () => qc.invalidateQueries({ queryKey: CLE }),
  });
  if (!data?.actif || data.projets.length === 0) return null;
  const pas = (id: number, b: Budget, champ: keyof Budget, d: number) => regler.mutate({ id, budget: pasBudget(b, champ, d) });
  const unite = t("campagnesBudget.reglage.unite");
  const entete = "text-[12px] font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <section aria-label={t("campagnesBudget.reglage.titre")} className="border-b border-border bg-card px-4 sm:px-6">
      <button type="button" onClick={basculer} aria-expanded={ouvert} aria-controls="budget-production-detail"
        className="flex w-full items-center gap-3 py-3 text-left">
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${ouvert ? "" : "-rotate-90"}`} />
        <span className="shrink-0 text-[15px] font-semibold text-foreground">{t("campagnesBudget.reglage.titre")}</span>
        {!ouvert && (
          <span className="min-w-0 truncate text-[14px] text-muted-foreground">
            {resumeBudgets(data.projets) || t("campagnesBudget.reglage.aucun")}
          </span>
        )}
        <span className="ml-auto shrink-0 text-[13px] text-muted-foreground">
          {ouvert ? t("campagnesBudget.reglage.replier") : t("campagnesBudget.reglage.regler")}
        </span>
      </button>
      {ouvert && (
      <div id="budget-production-detail" className="pb-5">
      <p className="max-w-[640px] text-[14px] leading-[1.5] text-muted-foreground">{t("campagnesBudget.reglage.intro")}</p>

      <div className="mt-4 max-w-[720px] overflow-hidden rounded-xl border border-border">
        <div className="hidden grid-cols-[minmax(0,1fr)_170px_170px_36px] items-end gap-3 border-b border-border bg-muted/40 px-4 py-2 sm:grid">
          <span className={entete}>{t("campagnesBudget.reglage.colProjet")}</span>
          <span className={entete}>{t("campagnesBudget.reglage.colNormal")}<span className="block font-normal normal-case tracking-normal">{unite}</span></span>
          <span className={entete}>{t("campagnesBudget.reglage.colLancement")}<span className="block font-normal normal-case tracking-normal">{unite}</span></span>
          <span />
        </div>
        <ul className="divide-y divide-border">
          {data.projets.map((p) => (
            <li key={p.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_170px_170px_36px]">
              <span className="col-span-2 min-w-0 truncate text-[15px] font-medium text-foreground sm:col-span-1">{p.nom}</span>
              {p.budget ? (
                <>
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-[12px] text-muted-foreground sm:hidden">{t("campagnesBudget.reglage.colNormal")}</span>
                    <Cran valeur={p.budget.habituel} libelle={`${p.nom} — ${t("campagnesBudget.reglage.colNormal")}`} onPas={(d) => pas(p.id, p.budget!, "habituel", d)} />
                  </div>
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-[12px] text-muted-foreground sm:hidden">{t("campagnesBudget.reglage.colLancement")}</span>
                    <Cran valeur={p.budget.max} libelle={`${p.nom} — ${t("campagnesBudget.reglage.colLancement")}`} onPas={(d) => pas(p.id, p.budget!, "max", d)} />
                  </div>
                  <button type="button" onClick={() => regler.mutate({ id: p.id, budget: null })}
                    className="col-span-2 justify-self-start text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline sm:col-span-1 sm:flex sm:h-8 sm:w-8 sm:items-center sm:justify-center sm:rounded-full sm:no-underline sm:hover:bg-muted"
                    aria-label={`${t("campagnesBudget.reglage.retirer")} — ${p.nom}`} title={t("campagnesBudget.reglage.retirer")}>
                    <span className="sm:hidden">{t("campagnesBudget.reglage.retirer")}</span>
                    <X className="hidden h-4 w-4 sm:block" />
                  </button>
                </>
              ) : (
                <div className="col-span-2 flex flex-wrap items-center gap-3 sm:col-span-3">
                  <span className="text-[14px] text-muted-foreground">{t("campagnesBudget.reglage.aucun")}</span>
                  <button type="button" onClick={() => regler.mutate({ id: p.id, budget: { habituel: 1, max: 1 } })}
                    className="rounded-full border border-border px-3 py-1 text-[13px] font-medium text-foreground transition hover:bg-muted">
                    {t("campagnesBudget.reglage.fixer")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      </div>
      )}
      {erreur && <p role="alert" className="pb-3 text-[14px] text-destructive">{t("campagnesBudget.reglage.erreur")}</p>}
    </section>
  );
}
