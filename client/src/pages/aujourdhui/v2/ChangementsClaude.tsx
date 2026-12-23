// « Claude a changé » (spec 2026-12-21-claude-modifie-tout-etape-1) : ce que Claude a fait dans
// Naya par le connecteur, 7 jours, avec « Annuler » pendant 24 h. Rien tant qu'il n'a rien fait.
// Les stories que Naya réécrit d'elle-même (spec 2026-12-22-stories-adaptees) s'y lisent aussi.
// Sur l'accueil, une ligne suffit (`LienChangements`) ; la liste s'ouvre à la demande (23 déc. 2026).
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ChangementClaude } from "@shared/agent";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { doitInvalider, raisonDeErreur } from "@/components/companion/companion-logique";
import { etatChangement, quandChangement } from "./changements-claude";

const CLE = "/api/agent/actions/connecteur";
const RAISONS = ["modifiee", "expiree", "deja_annulee", "introuvable"] as const;
// En plus de ce que l'agent touche : l'atelier, les campagnes, les listes.
const AUSSI = ["/api/atelier", "/api/campaigns", "/api/content", "/api/task-lists", CLE];
type Suivi = { statut: "envoi" } | { statut: "annule" } | { statut: "erreur"; cle: string };

const useChangements = () => useQuery<ChangementClaude[]>({ queryKey: [CLE], throwOnError: false }).data ?? [];

/** « Ce qui a changé (7) · voir » : la ligne de l'accueil. Rien s'il n'y a rien à montrer. */
export function LienChangements({ ouvert, onBasculer }: { ouvert: boolean; onBasculer: () => void }) {
  const { t } = useTranslation();
  const count = useChangements().length;
  if (count === 0) return null;
  return (
    <button type="button" data-testid="lien-changements" className="underline underline-offset-4 hover:text-foreground" onClick={onBasculer} aria-expanded={ouvert}>
      {t(ouvert ? "accueilV2.claude.masquer" : "accueilV2.claude.voir", { count })}
    </button>
  );
}

export function ChangementsClaude({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const liste = useChangements();
  const [suivi, setSuivi] = useState<Record<number, Suivi>>({});
  // La ligne est en bas de l'accueil : la liste qu'elle ouvre vient sous les yeux, et « masquer » y reste.
  const bloc = useRef<HTMLElement>(null);
  useEffect(() => { bloc.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  if (liste.length === 0) return null;

  const annuler = async (id: number) => {
    setSuivi((s) => ({ ...s, [id]: { statut: "envoi" } }));
    try {
      await apiRequest("POST", `/api/agent/actions/${id}/annuler`);
      setSuivi((s) => ({ ...s, [id]: { statut: "annule" } }));
      queryClient.invalidateQueries({
        predicate: (q) => doitInvalider(q.queryKey) || (typeof q.queryKey[0] === "string" && AUSSI.some((p) => (q.queryKey[0] as string).startsWith(p))),
      });
    } catch (err) {
      const raison = raisonDeErreur(err, RAISONS);
      setSuivi((s) => ({ ...s, [id]: { statut: "erreur", cle: `companion.annulation.${raison ?? "erreur"}` } }));
    }
  };

  const maintenant = new Date();
  const avecNaya = liste.some((c) => c.par === "naya");
  return (
    <section ref={bloc} aria-labelledby="claude-a-change" className={cn("scroll-mb-28 scroll-mt-14 rounded-carte bg-card p-5 shadow-cocon sm:p-6 md:scroll-mb-10", className)}>
      <h2 id="claude-a-change" className="text-[22px] font-semibold leading-tight text-foreground">{t(avecNaya ? "accueilV2.claude.titreAvecNaya" : "accueilV2.claude.titre")}</h2>
      <p className="mt-1 text-[14px] leading-[1.5] text-muted-foreground">{t(avecNaya ? "accueilV2.claude.aideAvecNaya" : "accueilV2.claude.aide")}</p>
      <ul className="mt-3 divide-y divide-border">
        {liste.map((c) => {
          const s = suivi[c.actionId];
          const etat = s?.statut === "annule" ? "annulee" : etatChangement(c, maintenant);
          return (
            <li key={c.actionId} className="flex items-baseline gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className={cn("break-words text-[16px] leading-[1.45]", etat === "annulee" ? "text-muted-foreground line-through" : "text-foreground")}>{c.resume}</p>
                <p className="mt-0.5 text-[13px] leading-[1.5] text-muted-foreground">
                  {quandChangement(c.le, i18n.language)}
                  {etat === "annulee" ? ` · ${t("accueilV2.claude.annule")}` : etat === "fige" ? ` · ${t("accueilV2.claude.fige")}` : ""}
                </p>
                {s?.statut === "erreur" && <p role="alert" className="mt-1 text-[14px] leading-[1.5] text-foreground">{t(s.cle)}</p>}
              </div>
              {etat === "annulable" && s?.statut !== "erreur" && (
                <button
                  type="button"
                  className="shrink-0 text-[14px] text-foreground underline underline-offset-4 disabled:opacity-50"
                  disabled={s?.statut === "envoi"}
                  onClick={() => annuler(c.actionId)}
                >
                  {t("accueilV2.claude.annuler")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
