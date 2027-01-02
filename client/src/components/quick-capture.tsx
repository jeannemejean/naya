// Capture rapide (« Une idée, une note pour Naya… ») : extraite du dashboard telle quelle,
// pour servir aussi à l'accueil « Aujourd'hui ».
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useProject } from "@/lib/project-context";
import { usePageVisible } from "@/hooks/usePageVisible";
import { apiRequest } from "@/lib/queryClient";
import { nombreDeTachesCreees, rythmeCapture } from "@/lib/capture";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Zap, Plus, X, ChevronDown } from "lucide-react";
import type { QuickCaptureEntry, MilestoneTrigger } from "@shared/schema";

const CLASSIFIED_TYPE_CONFIG: Record<string, { icon: string; colorClass: string; noteKey?: string }> = {
  task:               { icon: "✓",  colorClass: "bg-naya-olive-10 text-naya-olive border-naya-olive-18" },
  idea:               { icon: "◆",  colorClass: "bg-[rgb(var(--ton-jaune-rgb)/0.18)] text-[color:var(--sulphur-texte)] border-[rgb(var(--ton-jaune-rgb)/0.35)]" },
  note:               { icon: "—",  colorClass: "bg-naya-olive-06 text-naya-olive-70 border-naya-olive-10" },
  reminder:           { icon: "○",  colorClass: "bg-[rgb(var(--ton-jaune-rgb)/0.12)] text-[color:var(--sulphur-texte)] border-[rgb(var(--ton-jaune-rgb)/0.25)]" },
  unknown:            { icon: "?",  colorClass: "bg-naya-olive-06 text-naya-olive-55 border-naya-olive-10" },
  emotional_signal:   { icon: "♥",  colorClass: "bg-[rgb(var(--ton-rose-rgb)/0.18)] text-[color:var(--mauve-texte)] border-[rgb(var(--ton-rose-rgb)/0.35)]", noteKey: "nayaNotedEmotional" },
  behavioral_insight: { icon: "◈",  colorClass: "bg-[rgb(var(--ton-bleu-rgb)/0.18)] text-[color:var(--salvia-texte)] border-[rgb(var(--ton-bleu-rgb)/0.35)]", noteKey: "nayaLoggedPattern" },
  milestone_trigger:  { icon: "⬡",  colorClass: "bg-naya-olive-10 text-naya-olive border-naya-olive-18", noteKey: "nayaCreatedRule" },
};

// « carte » : le bloc complet de l'ancien dashboard (champ + boîte de réception).
// « pilule » : le champ discret de l'accueil, suivi de la boîte de réception repliée
// (« Tes notes (n) »), qui n'apparaît que s'il reste des notes à traiter.
// « brouillon » : le texte en cours, tenu par la page quand sa mise en page peut changer (fenêtre agrandie ou réduite).
export default function QuickCapture({ variante = "carte", brouillon }: { variante?: "carte" | "pilule"; brouillon?: [string, (texte: string) => void] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { activeProjectId } = useProject();
  const pageVisible = usePageVisible();
  const interne = useState("");
  const [content, setContent] = brouillon ?? interne;
  const [classifyingIds, setClassifyingIds] = useState<Set<number>>(new Set());
  const [expandedMilestones, setExpandedMilestones] = useState<Set<number>>(new Set());
  const [notesOuvertes, setNotesOuvertes] = useState(false);

  const { data: entries = [], isSuccess: notesLues } = useQuery<QuickCaptureEntry[]>({
    queryKey: ["/api/capture"],
    // Une panne de la capture ne doit pas faire tomber la page qui l'héberge (l'accueil).
    throwOnError: false,
    // Poll rapide UNIQUEMENT tant qu'il reste des captures en cours de classification IA ;
    // sinon poll lent. ET en pause totale quand l'onglet n'est pas visible.
    refetchInterval: (q) => rythmeCapture(q.state.data as QuickCaptureEntry[] | undefined, pageVisible),
  });

  // Une note est devenue une tâche : la journée se relit à ce moment-là (avant : 4,5 s après l'envoi,
  // à l'aveugle, et sans la liste du jour).
  const nbTaches = nombreDeTachesCreees(entries);
  const tachesVues = useRef<number | null>(null);
  useEffect(() => {
    if (!notesLues) return;
    if (tachesVues.current !== null && nbTaches > tachesVues.current) {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/range"] });
    }
    tachesVues.current = nbTaches;
  }, [notesLues, nbTaches, queryClient]);

  const { data: milestoneTriggers = [] } = useQuery<MilestoneTrigger[]>({
    queryKey: ["/api/milestone-triggers"],
    enabled: entries.some((e) => e.classifiedType === "milestone_trigger"), // seules ces notes s'en servent
    refetchInterval: pageVisible ? 30000 : false, // en pause quand l'onglet n'est pas visible
    throwOnError: false,
  });

  const createMutation = useMutation({
    mutationFn: async (data: { content: string; projectId?: number }) => {
      const res = await apiRequest("POST", "/api/capture", { ...data, captureType: "note" });
      return res.json();
    },
    onSuccess: (entry: QuickCaptureEntry) => {
      setContent("");
      setClassifyingIds(prev => new Set(prev).add(entry.id));
      queryClient.invalidateQueries({ queryKey: ["/api/capture"] });
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/capture"] });
        setClassifyingIds(prev => { const s = new Set(prev); s.delete(entry.id); return s; });
      }, 4500);
    },
  });

  // La note s'en va au clic ; refusé par le serveur, elle revient et on le dit.
  const retirer = async (garder: (e: QuickCaptureEntry) => boolean) => {
    await queryClient.cancelQueries({ queryKey: ["/api/capture"] });
    const avant = queryClient.getQueryData<QuickCaptureEntry[]>(["/api/capture"]);
    if (avant) queryClient.setQueryData(["/api/capture"], avant.filter(garder));
    return { avant };
  };
  const remettre = (_e: unknown, _v: unknown, ctx: { avant?: QuickCaptureEntry[] } | undefined) => {
    if (ctx?.avant) queryClient.setQueryData(["/api/capture"], ctx.avant);
    toast({ title: t("common.gesteRate"), variant: "destructive" });
  };
  const relireNotes = () => queryClient.invalidateQueries({ queryKey: ["/api/capture"] });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/capture/${id}`),
    onMutate: (id: number) => retirer((e) => e.id !== id),
    onError: remettre,
    onSettled: relireNotes,
  });

  const clearRoutedMutation = useMutation<unknown, Error, void, { avant?: QuickCaptureEntry[] }>({
    mutationFn: () => apiRequest("POST", "/api/capture/clear-routed", {}),
    onMutate: () => retirer((e) => e.routingStatus !== "routed"),
    onSuccess: () => toast({ title: t("dashboard.inboxCleared") }),
    onError: remettre,
    onSettled: relireNotes,
  });

  const handleSubmit = () => {
    if (!content.trim()) return;
    createMutation.mutate({
      content: content.trim(),
      ...(activeProjectId ? { projectId: activeProjectId } : {}),
    });
  };

  const inboxEntries = entries.filter((e: any) => e.routingStatus !== "dismissed");
  const routedCount = inboxEntries.filter((e: any) => e.routingStatus === "routed").length;

  // Ce que Naya a fait des notes, et de quoi les écarter : rendu par les deux variantes.
  const listeNotes = (
    <div className="space-y-1.5 max-h-48 overflow-y-auto">
      {inboxEntries.slice(0, 8).map((entry: any) => {
        const isClassifying = classifyingIds.has(entry.id);
        const ct = entry.classifiedType;
        const config = ct ? CLASSIFIED_TYPE_CONFIG[ct] : undefined;
        const isRouted = entry.routingStatus === "routed";
        const isMilestone = ct === "milestone_trigger";
        const milestoneId = isMilestone && entry.routedTo?.startsWith("milestone:")
          ? parseInt(entry.routedTo.split(":")[1])
          : null;
        const linkedTrigger = milestoneId
          ? milestoneTriggers.find((t: MilestoneTrigger) => t.id === milestoneId)
          : null;
        type UnlockedTask = { title: string; estimatedDuration?: number };
        const tasksToUnlockList: UnlockedTask[] = linkedTrigger
          ? (linkedTrigger.tasksToUnlock as UnlockedTask[]) || []
          : [];
        const unlockCount = tasksToUnlockList.length;
        const isExpanded = expandedMilestones.has(entry.id);

        return (
          <div
            key={entry.id}
            className={`flex items-start gap-2 p-2 rounded-champ text-[13px] border transition-colors ${
              isMilestone
                ? "bg-naya-olive-10 border-naya-olive-18"
                : isRouted
                  ? "bg-naya-olive-06 border-naya-olive-10"
                  : "bg-naya-olive-06 border-naya-olive-10"
            }`}
          >
            <span aria-hidden="true" className="flex-shrink-0 mt-0.5 font-mono text-muted-foreground">
              {isClassifying ? "…" : config?.icon || "—"}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-foreground line-clamp-2">
                {entry.aiSummary || entry.content}
              </p>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {isClassifying ? (
                  <span className="text-[13px] text-muted-foreground italic">{t("dashboard.classifying")}</span>
                ) : config ? (
                  <span className={`text-[13px] px-1.5 py-0.5 rounded-pill border ${config.colorClass}`}>
                    {t(`typesNote.${CLASSIFIED_TYPE_CONFIG[entry.classifiedType ?? ""] ? entry.classifiedType : "unknown"}`)}
                  </span>
                ) : null}
                {isMilestone && unlockCount > 0 && (
                  <>
                    <span className="text-[13px] px-1.5 py-0.5 rounded-pill bg-naya-olive-10 text-naya-olive border border-naya-olive-18">
                      {t("dashboard.tasksWillUnlock", { count: unlockCount })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedMilestones(prev => {
                        const next = new Set(prev);
                        if (next.has(entry.id)) next.delete(entry.id);
                        else next.add(entry.id);
                        return next;
                      })}
                      className="text-[13px] text-foreground underline-offset-2 hover:underline font-semibold cursor-pointer"
                    >
                      {isExpanded ? t("dashboard.hideTasks") : t("dashboard.viewTasks")}
                    </button>
                  </>
                )}
                {isRouted && !isMilestone && (
                  <span className="text-[13px] text-muted-foreground">{t("dashboard.addedToBoard")}</span>
                )}
              </div>
              {isMilestone && isExpanded && tasksToUnlockList.length > 0 && (
                <div className="mt-1.5 pl-1 space-y-1 border-l border-naya-olive-18 ml-1">
                  {tasksToUnlockList.map((task, idx) => (
                    <div key={idx} className="text-[13px] text-muted-foreground flex items-start gap-1">
                      <span aria-hidden="true" className="mt-0.5">·</span>
                      <div>
                        <span className="font-semibold text-foreground">{task.title}</span>
                        {task.estimatedDuration && (
                          <span className="ml-1">({t("common.dureeMin", { n: task.estimatedDuration })})</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {config?.noteKey && !isMilestone && !isRouted && (
                <p className="text-[13px] text-muted-foreground italic mt-0.5">{t(`dashboard.${config.noteKey}`)}</p>
              )}
              {isMilestone && config?.noteKey && (
                <p className="text-[13px] text-muted-foreground italic mt-0.5">{t(`dashboard.${config.noteKey}`)}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => deleteMutation.mutate(entry.id)}
              // Cible de 44 px, rognée par des marges négatives pour ne pas grossir la ligne.
              className="-my-2.5 -mr-2 inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={t("common.dismiss")}
              aria-label={t("common.dismiss")}
            >
              <X aria-hidden="true" style={{ width: 14, height: 14 }} />
            </button>
          </div>
        );
      })}
    </div>
  );

  if (variante === "pilule") {
    return (
      <form
        className="space-y-2"
        onSubmit={e => { e.preventDefault(); handleSubmit(); }}
      >
        <div className="capture-pilule flex items-center gap-2 rounded-full bg-card p-1.5 pl-5 shadow-cocon focus-within:ring-2 focus-within:ring-ring">
          <input
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder={t("accueil.capture.placeholder")}
            aria-label={t("accueil.capture.placeholder")}
            className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-[16px] text-foreground shadow-none placeholder:text-muted-foreground placeholder:opacity-100 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!content.trim() || createMutation.isPending}
            aria-label={t("accueil.capture.envoyer")}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity duration-150 disabled:opacity-40 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p aria-live="polite" className="min-h-[1.25rem] pl-5 text-[13px] text-muted-foreground">
          {classifyingIds.size > 0 ? t("accueil.capture.notee") : null}
        </p>
        {/* Discret et fermé par défaut ; n'existe que s'il reste des notes à traiter. */}
        {inboxEntries.length > 0 && (
          <Collapsible open={notesOuvertes} onOpenChange={setNotesOuvertes} className="pl-5">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <CollapsibleTrigger className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${notesOuvertes ? "rotate-180" : ""}`}
                />
                {t("accueil.capture.tesNotes", { count: inboxEntries.length })}
              </CollapsibleTrigger>
              {notesOuvertes && routedCount > 0 && (
                <button
                  type="button"
                  onClick={() => clearRoutedMutation.mutate()}
                  className="inline-flex min-h-11 items-center rounded-full px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("dashboard.clearRouted", { count: routedCount })}
                </button>
              )}
            </div>
            <CollapsibleContent className="pt-1">{listeNotes}</CollapsibleContent>
          </Collapsible>
        )}
      </form>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap style={{ width: 13, height: 13, strokeWidth: 1.5 }} className="text-naya-olive-55" />
            <span className="font-display text-[11px] text-naya-olive-70">
              {t("dashboard.captureInbox")}
            </span>
            {inboxEntries.length > 0 && (
              <span className="font-display text-[9px] bg-naya-olive-10 text-naya-olive-55 px-1.5 py-0.5 rounded-pill">
                {inboxEntries.length}
              </span>
            )}
          </div>
          {routedCount > 0 && (
            <button
              onClick={() => clearRoutedMutation.mutate()}
              className="text-[10px] text-naya-olive-35 hover:text-naya-olive-70 transition-colors cursor-pointer"
            >
              {t("dashboard.clearRouted", { count: routedCount })}
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2">
          <Textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder={t("dashboard.capturePlaceholder")}
            className="flex-1 min-h-[36px] max-h-[80px] text-sm resize-none py-1.5"
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={!content.trim() || createMutation.isPending}
            className="self-start"
          >
            <Plus style={{ width: 14, height: 14 }} />
          </Button>
        </div>

        {inboxEntries.length > 0 && listeNotes}
      </CardContent>
    </Card>
  );
}
