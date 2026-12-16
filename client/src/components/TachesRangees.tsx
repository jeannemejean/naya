// Ce que « Redémarrer » a mis de côté : tout, ou une tâche, peut revenir. Rien de rangé : rien à l'écran.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ilYA, jourAffiche } from "@/lib/date-affichee";
import { apiRequest } from "@/lib/queryClient";

type Rangement = { id: number; le: string; taches: Array<{ id: number; titre: string; jour: string | null }> };

const CLE = ["/api/planning/rangements"];

function Ligne({ r }: { r: Rangement }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);

  const remettre = useMutation({
    mutationFn: async (ids: number[] | null): Promise<{ remises: number }> =>
      (await apiRequest("POST", `/api/planning/rangements/${r.id}/remettre`, ids ? { ids } : {})).json(),
    onSuccess: ({ remises }) => {
      queryClient.invalidateQueries(); // planning, retards, accueil : tout l'agenda a bougé
      toast({ title: t("rangement.remises", { count: remises }) });
    },
    onError: () => toast({ title: t("rangement.echec"), variant: "destructive" }),
  });
  const fermer = useMutation({
    mutationFn: () => apiRequest("POST", `/api/planning/rangements/${r.id}/fermer`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLE }),
    onError: () => toast({ title: t("rangement.echec"), variant: "destructive" }),
  });
  const occupe = remettre.isPending || fermer.isPending;

  return (
    <section className="mb-4 rounded-2xl border border-naya-olive-18 bg-card" data-testid="taches-rangees">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2">
        <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
          className="min-h-[44px] flex-1 min-w-[200px] flex items-center gap-2 text-left">
          <ChevronDown className={`h-4 w-4 flex-shrink-0 text-naya-olive-55 transition-transform ${ouvert ? "rotate-180" : ""}`} />
          <span className="text-sm text-foreground">{t("rangement.titre", { count: r.taches.length })}</span>
          <span className="text-xs text-naya-olive-55 whitespace-nowrap">{ilYA(r.le, i18n.language)}</span>
        </button>
        <Button size="sm" variant="outline" disabled={occupe} onClick={() => remettre.mutate(null)}>
          <Undo2 className="h-3.5 w-3.5 mr-1" /> {t("rangement.toutRemettre")}
        </Button>
        <button type="button" title={t("rangement.fermer")} aria-label={t("rangement.fermer")} disabled={occupe} onClick={() => fermer.mutate()}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-naya-olive-55 hover:bg-naya-olive-10 transition-colors disabled:opacity-40">
          <X className="h-4 w-4" />
        </button>
      </div>
      {ouvert && (
        <div className="px-3 pb-3 space-y-1.5">
          {r.taches.map((tache) => (
            <div key={tache.id} className="flex items-center gap-2 px-3 py-1 rounded-lg border border-naya-olive-18 bg-naya-olive-06">
              <div className="flex-1 min-w-0 md:flex md:items-baseline md:gap-3">
                <p className="text-sm text-foreground max-md:line-clamp-2 md:truncate">{tache.titre}</p>
                {tache.jour && <span className="flex-shrink-0 text-[11px] text-naya-olive-55">{jourAffiche(tache.jour, i18n.language)}</span>}
              </div>
              <Button size="sm" variant="ghost" disabled={occupe} onClick={() => remettre.mutate([tache.id])}>{t("rangement.remettre")}</Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function TachesRangees() {
  const { data = [] } = useQuery<Rangement[]>({ queryKey: CLE });
  if (!Array.isArray(data) || data.length === 0) return null;
  return <>{data.map((r) => <Ligne key={r.id} r={r} />)}</>;
}
