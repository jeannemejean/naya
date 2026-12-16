// La séance de tournage : dans la tâche « Tournage Reels », les scripts des prochains Reels à
// tourner (3 par séance). « Tourné » coche le Reel : il sort de la liste et passe au montage.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { REELS_PAR_SEANCE } from "@shared/tournage";

type ReelVu = { id: number; titre: string; projet: string | null; scheduledFor: string | null; script: string };

const jour = (iso: string | null, langue: string) =>
  iso ? new Intl.DateTimeFormat(langue, { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(new Date(iso)) : null;

export default function ReelsATourner({ tacheId }: { tacheId: number }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const cle = ["/api/tournage/reels", tacheId];
  const { data, isLoading, isLoadingError: isError } = useQuery<{ reels: ReelVu[] }>({
    queryKey: cle,
    queryFn: async () => (await apiRequest("GET", `/api/tournage/reels?tache=${tacheId}`)).json(),
    staleTime: 0,
  });
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [tournes, setTournes] = useState<string[]>([]);
  const tourne = useMutation({
    meta: { erreurGeree: true }, // écrite sous la liste
    mutationFn: (r: ReelVu) => apiRequest("POST", `/api/tournage/reels/${r.id}/tourne`),
    onSuccess: (_x, r) => {
      setTournes((l) => [...l, r.titre]);
      qc.invalidateQueries({ queryKey: cle });
      qc.invalidateQueries({ queryKey: ["/api/tasks"] });
    },
  });

  if (isLoading) return <p className="text-xs text-muted-foreground">{t("tournage.chargement")}</p>;
  if (isError) return <p className="text-xs text-destructive">{t("tournage.erreur")}</p>;
  const reels = data?.reels ?? [];
  const premier = ouvert ?? reels[0]?.id ?? null;

  return (
    <section aria-label={t("tournage.titre")} className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{t("tournage.titre", { count: REELS_PAR_SEANCE })}</h3>
      {tournes.map((titre) => (
        <p key={titre} role="status" className="text-xs text-muted-foreground"><Check className="inline h-3 w-3 mr-1" />{t("tournage.fait", { titre })}</p>
      ))}
      {reels.length === 0 && <p className="text-xs text-muted-foreground">{t("tournage.aucun")}</p>}
      {reels.length > 0 && reels.length < REELS_PAR_SEANCE && (
        <p className="text-xs text-muted-foreground">{t("tournage.peu", { count: reels.length })}</p>
      )}
      <ol className="space-y-2">
        {reels.map((r, i) => {
          const deplie = premier === r.id;
          const quand = jour(r.scheduledFor, i18n.language);
          return (
            <li key={r.id} className="rounded-lg border border-naya-olive-18 bg-card">
              <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left" aria-expanded={deplie}
                onClick={() => setOuvert(deplie ? -1 : r.id)}>
                {deplie ? <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-foreground">{i + 1}. {r.titre}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {[r.projet, quand ? t("tournage.sortie", { jour: quand }) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
              {deplie && (
                <div className="px-3 pb-3 space-y-2">
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">{r.script}</p>
                  <button type="button" disabled={tourne.isPending} onClick={() => tourne.mutate(r)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted disabled:opacity-50">
                    <Check className="h-3.5 w-3.5" />{t("tournage.tourne")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {tourne.isError && <p role="alert" className="text-xs text-destructive">{t("tournage.erreur")}</p>}
    </section>
  );
}
