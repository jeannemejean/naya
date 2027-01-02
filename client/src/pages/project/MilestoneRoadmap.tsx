// Roadmap Jalons — extrait de client/src/pages/projects.tsx (Task 7) pour être partagé entre
// le Sheet détail projet (projects.tsx) et la page projet dédiée (ProjectPage). Comportement
// inchangé : GET /api/projects/:id/milestones, confirmation manuelle via
// POST /api/milestones/:id/confirm. Sous interrupteur du fil conducteur : les propositions du
// projet en tête, puis les étapes groupées par objectif actif, chacune avec « Proposer des
// étapes » quand l'objectif n'a plus d'étape ouverte ; le reste forme la chaîne du projet.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Lock, Unlock, Zap, Check, ChevronRight, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { grouperParObjectif, objectifPeutRecevoirEtapes } from "@/pages/aujourdhui/fil-logique";
import { BoutonProposerCouche, BoutonProposerEtapes, PropositionsFil, usePropositionsFil } from "@/pages/aujourdhui/PropositionEtapes";
import { CoucheProspection } from "@/pages/aujourdhui/CoucheProspection";
import type { CoucheVue } from "@/pages/aujourdhui/couche-logique";
import { FrisePlan } from "@/pages/aujourdhui/FrisePlan";
import { phaseAConfirmer, type FriseVue } from "@/pages/aujourdhui/frise-logique";

type PlanLu = { plan: { id: number; provisoire: boolean; echeance: string; echeanceSuggeree?: string | null; couche?: CoucheVue | null }; frise: FriseVue; jalons: { phase: number; milestoneId: number; status: string | null }[] };

/** Plan à rebours validé de l'objectif (frise en lecture), sinon la liste des étapes. */
function PlanOuEtapes({ objectifId, repli }: { objectifId: number; repli: React.ReactNode }) {
  const { data } = useQuery<PlanLu | null>({
    queryKey: [`/api/fil/objectifs/${objectifId}/plan`],
    queryFn: async () => {
      const res = await fetch(`/api/fil/objectifs/${objectifId}/plan`, { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
    retry: false,
    throwOnError: false,
  });
  if (!data) return <>{repli}</>;
  return (
    <>
      {data.plan.echeanceSuggeree ? (
        <BandeauEcheance objectifId={objectifId} echeance={data.plan.echeance} suggeree={data.plan.echeanceSuggeree} />
      ) : null}
      <FrisePlan frise={data.frise} mode="lecture" provisoire={data.plan.provisoire} jalons={data.jalons}
        aujourdhui={new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" })} />
      <ConfirmerPhase objectifId={objectifId} jalons={data.jalons} />
      {data.plan.couche?.campagnes.length ? <CoucheProspection couche={data.plan.couche} mode="lecture" /> : null}
      <BoutonProposerCouche objectifId={objectifId} dejaUne={!!data.plan.couche?.campagnes.length} />
    </>
  );
}

/** Terminer à la main la phase en cours (sinon : seule, le matin, quand toutes ses étapes sont cochées). */
function ConfirmerPhase({ objectifId, jalons }: { objectifId: number; jalons: PlanLu["jalons"] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const enCours = phaseAConfirmer(jalons);
  const confirmer = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/milestones/${id}/confirm`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/fil/objectifs/${objectifId}/plan`] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").includes("/milestones") || String(q.queryKey[0] ?? "").includes("/goals") });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks/range"] });
      toast({ title: t("plan.confirmerPhase.fait") });
    },
    onError: () => toast({ title: t("plan.confirmerPhase.erreur"), variant: "destructive" }),
  });
  if (!enCours) return null;
  return (
    <div className="mt-3 flex justify-end">
      <Button size="sm" variant="outline" disabled={confirmer.isPending} onClick={() => confirmer.mutate(enCours.milestoneId)}>
        <Check className="mr-1 h-4 w-4" />{t("plan.confirmerPhase.bouton", { phase: enCours.phase })}
      </Button>
    </div>
  );
}

/** Un retard ne tient plus d'ici l'échéance : Naya propose de la repousser (Repousser / Garder). */
export function BandeauEcheance({ objectifId, echeance, suggeree }: { objectifId: number; echeance: string; suggeree: string }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const jour = (d: string) => new Intl.DateTimeFormat(i18n.language === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const trancher = useMutation({
    mutationFn: async (accepter: boolean) => (await apiRequest("POST", `/api/fil/objectifs/${objectifId}/plan/echeance`, { accepter })).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/fil/objectifs/${objectifId}/plan`] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").includes("/milestones") || String(q.queryKey[0] ?? "").includes("/goals") });
    },
    onError: () => toast({ title: t("plan.repousser.erreur"), variant: "destructive" }),
  });
  return (
    <div role="status" className="mb-3 flex flex-col gap-3 rounded-carte border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 break-words text-[15px] leading-[1.45] text-foreground">
        {t("plan.repousser.texte", { date: jour(echeance), suggeree: jour(suggeree) })}
      </p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" disabled={trancher.isPending} onClick={() => trancher.mutate(true)}>{t("plan.repousser.repousser")}</Button>
        <Button size="sm" variant="outline" disabled={trancher.isPending} onClick={() => trancher.mutate(false)}>{t("plan.repousser.garder")}</Button>
      </div>
    </div>
  );
}

const MILESTONE_STATUS_CONFIG: Record<string, { icon: React.ReactNode; label: string; color: string; bg: string }> = {
  locked: { icon: <Lock className="h-3.5 w-3.5" />, label: "Bloqué", color: "text-naya-olive-35 ", bg: "bg-naya-olive-10" },
  unlocked: { icon: <Unlock className="h-3.5 w-3.5" />, label: "Débloqué", color: "text-[color:var(--salvia-texte)] ", bg: "bg-[rgb(var(--ton-bleu-rgb)/0.12)] " },
  active: { icon: <Zap className="h-3.5 w-3.5" />, label: "Actif", color: "text-[color:var(--salvia-texte)] ", bg: "bg-naya-olive-06 " },
  completed: { icon: <Check className="h-3.5 w-3.5" />, label: "Complété", color: "text-naya-olive ", bg: "bg-naya-olive-06 " },
  skipped: { icon: <ChevronRight className="h-3.5 w-3.5" />, label: "Ignoré", color: "text-naya-olive-18 ", bg: "bg-naya-olive-06" },
};

export default function MilestoneRoadmap({ project }: { project: any }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  const { data: milestones, isLoading } = useQuery<any[]>({
    queryKey: [`/api/projects/${project.id}/milestones`],
    enabled: !!project.id,
  });

  // Fil conducteur : actif seulement si ses routes répondent (404 hors interrupteur).
  const fil = usePropositionsFil();
  const { data: objectifs } = useQuery<any[]>({
    queryKey: [`/api/projects/${project.id}/goals`],
    enabled: !!project.id && fil.actif,
    retry: false,
    throwOnError: false,
  });

  const confirmMutation = useMutation({
    mutationFn: (milestoneId: number) =>
      apiRequest('POST', `/api/milestones/${milestoneId}/confirm`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/projects/${project.id}/milestones`] });
      toast({ title: t('milestoneRoadmap.confirmed'), description: t('milestoneRoadmap.confirmedDesc') });
    },
    onError: () => toast({ title: t('common.error'), description: t('milestoneRoadmap.errorConfirm'), variant: "destructive" }),
  });

  if (isLoading) {
    return <div className="space-y-2">{[1, 2, 3].map(i => <div key={i} className="h-14 bg-naya-olive-10 rounded-lg animate-pulse" />)}</div>;
  }

  const liste = (milestones: any[]) => (
    <div className="space-y-2">
      {milestones.map((milestone: any, idx: number) => {
        const cfg = MILESTONE_STATUS_CONFIG[milestone.status] ?? MILESTONE_STATUS_CONFIG.locked;
        const isLocked = milestone.status === 'locked';
        const canConfirm = ['unlocked', 'active'].includes(milestone.status) &&
          milestone.conditions?.some((c: any) => c.conditionType === 'manual_confirm' && !c.isFulfilled);

        return (
          <div key={milestone.id} className="flex items-start gap-3">
            {/* Connecteur vertical */}
            <div className="flex flex-col items-center pt-1">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${cfg.bg} ${cfg.color}`}>
                {cfg.icon}
              </div>
              {idx < milestones.length - 1 && (
                <div className={`w-0.5 h-5 mt-1 ${isLocked ? 'bg-naya-olive-18 ' : 'bg-[color:var(--jalon-lien)] '}`} />
              )}
            </div>

            {/* Contenu */}
            <div className={`flex-1 min-w-0 pb-2 p-3 rounded-lg ${cfg.bg} ${isLocked ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={`text-sm font-medium truncate ${isLocked ? 'text-naya-olive-35 ' : 'text-foreground'}`}>
                    {milestone.title}
                  </p>
                  {milestone.description && (
                    <p className="text-xs text-naya-olive-55 mt-0.5 line-clamp-1">{milestone.description}</p>
                  )}
                  {milestone.pourquoi && (
                    <p className="text-xs text-naya-olive-55 mt-0.5 line-clamp-2">{milestone.pourquoi}</p>
                  )}
                  {milestone.conditions?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {milestone.conditions.map((c: any) => (
                        <span key={c.id} className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full ${c.isFulfilled ? 'bg-naya-olive-10 text-naya-olive ' : 'bg-naya-olive-18 text-naya-olive-55 '}`}>
                          {c.isFulfilled ? <Check className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                          {c.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`text-xs font-medium ${cfg.color}`}>{t(`milestoneRoadmap.status.${milestone.status}`, cfg.label)}</span>
                  {canConfirm && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 text-xs px-2"
                      onClick={() => confirmMutation.mutate(milestone.id)}
                      disabled={confirmMutation.isPending}
                    >
                      {t('milestoneRoadmap.confirm')}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const groupes = fil.actif && objectifs ? grouperParObjectif(milestones ?? [], objectifs) : null;

  if (groupes && (groupes.groupes.length > 0 || (milestones?.length ?? 0) > 0)) {
    return (
      <div className="space-y-5">
        <PropositionsFil projetId={project.id} />
        {groupes.groupes.map(({ objectif, jalons }) => (
          <section key={objectif.id} aria-label={objectif.title} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold text-foreground">
                <span className="text-naya-olive-55 font-normal">{t('filConducteur.roadmap.objectif')} · </span>{objectif.title}
              </p>
              {objectifPeutRecevoirEtapes(objectif, milestones ?? [], fil.propositions) && <BoutonProposerEtapes objectifId={objectif.id} />}
            </div>
            <PlanOuEtapes objectifId={objectif.id}
              repli={jalons.length > 0 ? liste(jalons) : <p className="text-xs text-naya-olive-55">{t('filConducteur.roadmap.sansEtape')}</p>} />
          </section>
        ))}
        {groupes.sansObjectif.length > 0 && (
          <section aria-label={t('filConducteur.roadmap.chaineProjet')} className="space-y-2">
            <p className="text-sm font-semibold text-foreground">{t('filConducteur.roadmap.chaineProjet')}</p>
            {liste(groupes.sansObjectif)}
          </section>
        )}
      </div>
    );
  }

  if (!milestones || milestones.length === 0) {
    return (
      <div className="text-center py-10 border-2 border-dashed border-naya-olive-18 rounded-lg">
        <Flag className="h-8 w-8 text-naya-olive-18 mx-auto mb-2" />
        <p className="text-sm text-naya-olive-55 font-medium">{t('milestoneRoadmap.noMilestones')}</p>
        <p className="text-xs text-naya-olive-35 mt-1">{t('milestoneRoadmap.noMilestonesHint')}</p>
      </div>
    );
  }

  return liste(milestones);
}
