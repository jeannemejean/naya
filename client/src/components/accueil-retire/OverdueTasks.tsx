// Tâches passées jamais planifiées : déplacé tel quel de l'ancien dashboard vers la tête du Planning.
import { useTranslation } from "react-i18next";
import { jourAffiche } from "@/lib/date-affichee";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatLocalDate } from "@/lib/dateUtils";
import { Button } from "@/components/ui/button";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { useState } from "react";

// Section « Non planifiées » : tâches en retard (scheduled_date < aujourd'hui, non complétées,
// non archivées) qui n'apparaissent plus nulle part. Surface PASSIVE + 2 actions par tâche.
// Invisible s'il n'y a aucune tâche orpheline.
export default function OverdueTasks() {
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  // Au téléphone, la liste repliée laisse la place au calendrier ; le compteur reste visible.
  const [ouvert, setOuvert] = useState(() => window.innerWidth >= 768);
  const queryClient = useQueryClient();
  const today = formatLocalDate(new Date());

  const { data: tasks = [] } = useQuery<any[]>({
    queryKey: ["/api/tasks/overdue", today],
    queryFn: async () => { const r = await apiRequest("GET", `/api/tasks/overdue?clientToday=${today}`); return r.json(); },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/tasks/overdue"] });
    queryClient.invalidateQueries({ queryKey: ["/api/tasks/range"] });
    queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
  };

  const defer = useMutation({
    mutationFn: (id: number) => {
      const now = new Date();
      const clientTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      return apiRequest("POST", `/api/tasks/${id}/defer-to-today`, { clientToday: today, clientTime });
    },
    onSuccess: () => { invalidate(); toast({ title: t("nonPlanifiees.reportee") }); },
    onError: () => toast({ title: t("nonPlanifiees.echecReport"), variant: "destructive" }),
  });

  const archive = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/tasks/${id}/archive`, {}),
    onSuccess: () => { invalidate(); toast({ title: t("nonPlanifiees.ignoree") }); },
    onError: () => toast({ title: t("nonPlanifiees.echec"), variant: "destructive" }),
  });

  if (tasks.length === 0) return null; // condition 4 : section invisible quand aucune orpheline

  return (
    <section className="mb-4 rounded-2xl border border-naya-olive-18 bg-card" data-testid="non-planifiees">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
        className="w-full min-h-[44px] flex items-center gap-2 px-4 py-2 text-left">
        <span className="text-sm font-semibold text-foreground">{t("nonPlanifiees.titre")}</span>
        <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{tasks.length}</span>
        <span className="hidden md:block flex-1 min-w-0 truncate text-xs text-naya-olive-55">{t("nonPlanifiees.aide")}</span>
        <ChevronDown className={`ml-auto h-4 w-4 flex-shrink-0 text-naya-olive-55 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className="px-3 pb-3 space-y-1.5">
          {tasks.map((tk: any) => (
            <div key={tk.id} className="flex items-center gap-2 px-3 py-1 rounded-lg border border-naya-olive-18 bg-naya-olive-06">
              <div className="flex-1 min-w-0 md:flex md:items-baseline md:gap-3">
                <p className="text-sm text-foreground max-md:line-clamp-2 md:truncate">{tk.title}</p>
                <span className="flex-shrink-0 text-[11px] text-naya-olive-55">{jourAffiche(tk.scheduledDate, i18n.language)}</span>
              </div>
              <Button size="sm" variant="outline" disabled={defer.isPending} onClick={() => defer.mutate(tk.id)}>
                <ArrowRight className="h-3.5 w-3.5 mr-1" /> {t("common.today")}
              </Button>
              <button
                type="button"
                title={t("nonPlanifiees.ignorer")}
                aria-label={t("nonPlanifiees.ignorer")}
                disabled={archive.isPending}
                onClick={() => archive.mutate(tk.id)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-naya-olive-55 hover:bg-naya-olive-10 transition-colors disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
