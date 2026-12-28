// Onglet Prospects de l'espace de travail d'une campagne (Task 10) — liste scoped des prospects
// de CETTE campagne + points d'entrée pour en trouver/ajouter davantage. Assemblage de pièces
// existantes (pas de nouveau backend) : LeadFinderDialog (Task 8, sans trigger jusqu'ici),
// AddLeadForm, LeadDetail. La liste est un composant compact dédié (pas LeadCard) : LeadCard porte
// des affordances kanban (drag, sélection groupée, badge de campagne) hors-sujet dans un onglet
// déjà scoped à une seule campagne — cf. note de la tâche ("your call for readability").
//
// Sélection manuelle des prospects à enrôler (owner-chosen) : checkbox par ligne (réutilise
// @/lib/bulk-selection, même pattern que PipelineBoard/LeadCard) + badge de statut d'enrôlement
// (GET .../enrollments) + barre d'actions groupées pour ajouter/retirer de la séquence. L'ancien
// « Lancer pour tous » est devenu « Lancer en salve » : il ouvre le formulaire de salve prérempli.
import SourcingAutoCard from './SourcingAutoCard';
import { BandeauSuites } from './suites/BandeauSuites';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle, Archive, ArrowRightLeft, Check, CheckCircle2, Circle, Hand, Loader2, PauseCircle, PlayCircle,
  Plus, Rocket, Sparkles, Trash2, Users, X,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { headerCheckboxState, toggleId, setSelection, countSelectedIn } from '@/lib/bulk-selection';
import {
  useCampaign, useCampaigns, useLeads, useSequence,
  useEnrollments, useBulkEnroll, useUnenrollLead, useAFaire, useValidateLeads, useBulkMoveLeads, useBulkArchiveLeads,
} from './useOutreach';
import { SCORE_LABEL, SCORE_VARIANT } from './score';
import LeadDetail from './LeadDetail';
import AddLeadForm from './dialogs/AddLeadForm';
import SupprimerProspectsDialog from './dialogs/SupprimerProspectsDialog';
import LeadFinderDialog from './dialogs/LeadFinderDialog';
import type { Lead } from '@shared/schema';
import { resumeEnrolement } from './enrolement-message';
import { FenetreSalve } from './SalvesPanel';
import { ajoutSelection, raisonsSelectionVide } from './salves';
import { FILTRES, filtrerProspects, idsAValider, type EtatListe, type Filtre } from './filtres-prospects';
import { estLeadTest } from './mode-test';
import { RefusValidation } from './RefusValidation';
import type { TouchePasValidee } from './validation-messages';

interface ProspectsTabProps {
  campaignId: number;
  /** Filtre et liste d'ids tenus par l'espace de campagne (le bandeau « À toi de jouer » les pose). */
  filtre: Filtre;
  ids?: number[];
  onFiltre: (f: Filtre) => void;
  /** Prospect à ouvrir (depuis le bandeau), consommé une fois ouvert. */
  ouvrirId?: number | null;
  onOuvert?: () => void;
}

// Statut d'enrôlement → libellé + variant Badge (tokens sanctionnés naya-olive/mauve/sulphur/
// salvia, cf. badge.tsx) + icône. Pas de couleur en dur — mêmes 4 accents que LeadCard/ResultsTab.
const STATUS_META: Record<string, { label: string; variant: NonNullable<BadgeProps['variant']>; Icon: typeof Circle }> = {
  none: { label: 'Pas en séquence', variant: 'outline', Icon: Circle },
  active: { label: 'En séquence', variant: 'salvia', Icon: PlayCircle },
  awaiting_linkedin: { label: 'À envoyer sur LinkedIn', variant: 'salvia', Icon: PauseCircle },
  stopped_replied: { label: 'A répondu', variant: 'sulphur', Icon: Hand },
  completed: { label: 'Terminé', variant: 'default', Icon: CheckCircle2 },
  paused: { label: 'En pause', variant: 'outline', Icon: PauseCircle },
  bounced: { label: 'Bounce', variant: 'destructive', Icon: AlertTriangle },
  unsubscribed: { label: 'Désinscrit', variant: 'destructive', Icon: AlertTriangle },
  failed: { label: 'Échec', variant: 'destructive', Icon: AlertTriangle },
  excluded_audience: { label: 'Retiré (public)', variant: 'outline', Icon: Hand },
};

export default function ProspectsTab({ campaignId, filtre, ids, onFiltre, ouvrirId, onOuvert }: ProspectsTabProps) {
  const { t } = useTranslation();
  const { data: campaign } = useCampaign(campaignId);
  const { data: campaigns = [] } = useCampaigns();
  const { data: leads = [], isLoading: prospectsEnLecture } = useLeads();
  const { data: sequence } = useSequence(campaignId);
  const sequenceSteps = sequence ?? [];
  const { data: enrollments = [] } = useEnrollments(campaignId);
  const { data: aFaire, isError: etatsEnPanne, refetch: relireEtats } = useAFaire(campaignId);
  const validate = useValidateLeads();
  const deplacer = useBulkMoveLeads();
  const archiver = useBulkArchiveLeads();
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const { toast } = useToast();

  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [leadFinderOpen, setLeadFinderOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  // Sélection de plus de 5 prospects : ses prospects prêts, proposés dans une salve.
  const [salveSelection, setSalveSelection] = useState<number[] | null>(null);

  const bulkEnroll = useBulkEnroll(campaignId);
  const unenrollLead = useUnenrollLead(campaignId);

  const hasSequence = sequenceSteps.length > 0;
  // Une salve ne s'ouvre que sur une campagne active (le serveur répond 409 sinon).
  const campagneActive = campaign?.status === 'active';

  const prospects = leads.filter(
    (l) => (l as any).prospectionCampaignId === campaignId && !(l as any).archivedAt,
  );

  // États calculés par le serveur (même calcul que « À toi de jouer ») : la liste se filtre dessus.
  const etats = aFaire?.etats ?? {};
  const comptes = aFaire?.comptes?.[campaignId];
  const visibles = filtrerProspects(prospects, etats, filtre, ids);

  useEffect(() => {
    if (!ouvrirId) return;
    const l = prospects.find((x) => x.id === ouvrirId);
    if (l) { setSelectedLead(l); onOuvert?.(); }
  }, [ouvrirId, prospects.length]);

  const statusByLead = useMemo(() => {
    const m = new Map<number, string>();
    for (const e of enrollments) m.set(e.leadId, e.status);
    return m;
  }, [enrollments]);

  // Relit le prospect sélectionné depuis la liste vivante — reflète enrichissement / changement
  // d'étape sans dépendre du snapshot capturé au clic (même pattern que PipelineBoard).
  const selectedLeadLive = selectedLead
    ? prospects.find((l) => l.id === selectedLead.id) ?? selectedLead
    : null;

  // Sélection groupée (checkboxes) — mêmes helpers purs que PipelineBoard/LeadCard.
  const clearSelection = () => setSelectedIds(new Set());
  const prospectIds = visibles.map((l) => l.id);
  const selectedVisibleCount = countSelectedIn(selectedIds, prospectIds);
  const headerState = headerCheckboxState(selectedVisibleCount, prospectIds.length);
  const headerChecked: boolean | 'indeterminate' =
    headerState === 'all' ? true : headerState === 'some' ? 'indeterminate' : false;
  const toggleLead = (id: number) => setSelectedIds((prev) => toggleId(prev, id));
  const toggleAll = () => setSelectedIds((prev) => setSelection(prev, prospectIds, headerState !== 'all'));
  const selectedList = Array.from(selectedIds);
  // Parmi la sélection, ceux qui ont déjà un état (n'importe quel statut) — candidats au retrait.
  const selectedEnrolledIds = selectedList.filter((id) => statusByLead.has(id));
  // Parmi la sélection, ceux qu'on peut valider (à valider, ou séquence retenue faute de validation).
  const retenus = (aFaire?.lignes ?? []).filter((l) => l.type === 'retenus_sans_validation' && l.campagneId === campaignId).flatMap((l) => l.prospectIds);
  const selectedAValider = idsAValider(selectedList, etats, retenus);
  // ~4 s par prospect, l'un après l'autre : le bouton compte, sinon une sélection de 10 semble figée.
  const [avancement, setAvancement] = useState<{ faits: number; total: number } | null>(null);
  // Ceux que la validation n'a pas pris, avec leurs raisons : restent à l'écran jusqu'à être réglés.
  const [refus, setRefus] = useState<{ id: number; touches: TouchePasValidee[] }[]>([]);
  const encoreAValider = new Set(idsAValider(refus.map((r) => r.id), etats, retenus));
  const refusAffiches = refus.filter((r) => encoreAValider.has(r.id))
    .map((r) => ({ ...r, nom: prospects.find((p) => p.id === r.id)?.name ?? `#${r.id}` }));
  const validerQuandMeme = (id: number) => validate.mutate({ ids: [id], forcer: true }, {
    onSuccess: () => { setRefus((r) => r.filter((x) => x.id !== id)); toast({ title: t('outreach.validation.valides') }); },
    onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurValidation'), variant: 'destructive' }),
  });
  const validerSelection = () => validate.mutate({
    ids: selectedAValider, onAvance: (faits) => setAvancement({ faits, total: selectedAValider.length }),
  }, {
    onSettled: () => setAvancement(null),
    onSuccess: ({ valides, aRevoir }) => {
      if (valides > 0) toast({ title: t('outreach.validation.valides'), description: t('outreach.validation.resume', { count: valides }) });
      setRefus(aRevoir);
      clearSelection();
    },
    onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurValidation'), variant: 'destructive' }),
  });

  const handleBulkEnroll = () => {
    // Au-delà de 5 prospects, jamais de rafale : la sélection passe par une salve.
    const ajout = ajoutSelection(selectedList, prospects as any[], statusByLead);
    if (ajout.mode === 'salve') {
      if (ajout.idsPrets.length === 0) {
        const raisons = raisonsSelectionVide(ajout).map((r) => t(`outreach.salves.${r}`));
        toast({ title: t('outreach.salves.selectionTitre'), description: raisons.join(' ') });
      } else {
        setSalveSelection(ajout.idsPrets);
      }
      return;
    }
    bulkEnroll.mutate(selectedList, {
      onSuccess: (res) => {
        clearSelection();
        toast({
          title: 'Séquence',
          description: resumeEnrolement(res),
        });
      },
      onError: () => toast({ title: 'Erreur', description: "Impossible d'enrôler la sélection.", variant: 'destructive' }),
    });
  };

  const handleBulkUnenroll = async () => {
    try {
      await Promise.all(selectedEnrolledIds.map((id) => unenrollLead.mutateAsync(id)));
      clearSelection();
      toast({
        title: 'Séquence',
        description: `${selectedEnrolledIds.length} prospect${selectedEnrolledIds.length > 1 ? 's' : ''} retiré${selectedEnrolledIds.length > 1 ? 's' : ''} de la séquence.`,
      });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de retirer certains prospects.', variant: 'destructive' });
    }
  };

  return (
    <div className="p-6 space-y-4">
      {/* Recherche automatique : un outil, replié sur une ligne pour laisser la liste en tête */}
      <details className="rounded-lg border border-border bg-white px-4 py-2.5">
        <summary className="text-xs font-medium text-muted-foreground cursor-pointer select-none">{t('ecriture.sourcing.titre')}</summary>
        <div className="mt-3"><SourcingAutoCard campaignId={campaignId} /></div>
      </details>
      {/* Header : sélection + compteur + actions */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none" title="Tout sélectionner">
            <Checkbox
              checked={headerChecked}
              onCheckedChange={toggleAll}
              disabled={prospectIds.length === 0}
              aria-label="Tout sélectionner"
            />
            Tout
          </label>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => setLeadFinderOpen(true)}
            disabled={!campaign}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Trouver des prospects (IA)
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-primary text-primary-foreground hover:opacity-90"
            onClick={() => setAddLeadOpen(true)}
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter un prospect
          </Button>
        </div>
      </div>

      {sequence && !hasSequence && (
        <p className="text-xs text-naya-olive-55">
          Définis d'abord une séquence dans l'onglet Séquence pour pouvoir enrôler des prospects.
        </p>
      )}

      <BandeauSuites campagneId={campaignId} onOuvrir={(id) => setSelectedLead(prospects.find((p) => p.id === id) ?? null)} />

      {/* Filtres par état — mêmes comptes que le bandeau « À toi de jouer » */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {FILTRES.filter((f) => f === 'tous' || f === 'a_valider' || f === 'en_cours' || (comptes?.[f] ?? 0) > 0).map((f) => {
          const n = f === 'tous' ? prospects.length : comptes?.[f] ?? 0;
          const actif = !ids && filtre === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => onFiltre(f)}
              className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${actif ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              {t(`outreach.filtres.${f}`)} {n}
            </button>
          );
        })}
      </div>
      {ids && (
        <p className="text-xs text-muted-foreground">
          {t('outreach.filtres.depuisBandeau')} ·{' '}
          <button type="button" className="underline hover:text-foreground" onClick={() => onFiltre('tous')}>{t('outreach.filtres.toutAfficher')}</button>
        </p>
      )}

      {/* Barre d'actions groupées — visible dès qu'au moins 1 prospect est sélectionné */}
      {selectedList.length > 0 && (
        <div className="px-4 py-2 rounded-lg border border-border bg-primary/5 flex items-center gap-3 flex-wrap">
          <span className="text-xs font-semibold text-foreground">
            {selectedList.length} sélectionné{selectedList.length > 1 ? 's' : ''}
          </span>
          <Button
            size="sm"
            className="h-8 gap-1.5 bg-primary text-primary-foreground hover:opacity-90"
            onClick={handleBulkEnroll}
            disabled={!hasSequence || bulkEnroll.isPending}
            title={!hasSequence ? "Définis d'abord une séquence dans l'onglet Séquence." : undefined}
          >
            {bulkEnroll.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
            Ajouter la sélection à la séquence
          </Button>
          {selectedAValider.length > 0 && (
            <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={validerSelection} disabled={validate.isPending}>
              {validate.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {t('outreach.filtres.validerSelection')} ({validate.isPending && avancement ? `${avancement.faits}/${avancement.total}` : selectedAValider.length})
            </Button>
          )}
          <Select
            value=""
            disabled={deplacer.isPending}
            onValueChange={(v) => deplacer.mutate({ ids: selectedList, campaignId: Number(v) }, {
              onSuccess: (r) => { clearSelection(); toast({ title: t('outreach.sansCampagne.deplaces', { count: r.moved }) }); },
              onError: () => toast({ title: t('outreach.sansCampagne.erreur'), variant: 'destructive' }),
            })}
          >
            <SelectTrigger className="w-52 h-8 text-xs">
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1 shrink-0" />
              <SelectValue placeholder={t('outreach.sansCampagne.deplacer')} />
            </SelectTrigger>
            <SelectContent>
              {campaigns.filter((c: any) => c.id !== campaignId).map((c: any) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => setConfirmArchiveOpen(true)}>
            <Archive className="w-3.5 h-3.5" />{t('outreach.suppression.archiver')}
          </Button>
          {selectedEnrolledIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              onClick={handleBulkUnenroll}
              disabled={unenrollLead.isPending}
            >
              Retirer de la séquence
            </Button>
          )}
          <Button
            size="sm"
            variant="destructive"
            className="h-8 gap-1.5"
            onClick={() => setConfirmPurgeOpen(true)}
          >
            <Trash2 className="w-3.5 h-3.5" /> {t('outreach.suppression.bouton')}
          </Button>
          <button
            onClick={clearSelection}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> Désélectionner
          </button>
        </div>
      )}

      <RefusValidation
        refus={refusAffiches}
        enCours={validate.isPending}
        onOuvrir={(id) => setSelectedLead(prospects.find((p) => p.id === id) ?? null)}
        onForcer={validerQuandMeme}
        onFermer={() => setRefus([])}
      />

      <FenetreSalve
        ouvert={salveSelection !== null}
        onOuvertChange={(ouvert) => { if (!ouvert) setSalveSelection(null); }}
        campaignId={campaignId}
        prets={salveSelection?.length ?? 0}
        hasSequence={hasSequence}
        campagneActive={campagneActive}
        leadIds={salveSelection ?? undefined}
        onLancee={clearSelection}
      />

      {/* Archivage groupé (réversible), confirmé — repris du Pipeline retiré */}
      <AlertDialog open={confirmArchiveOpen} onOpenChange={setConfirmArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('outreach.suppression.archiveTitre', { count: selectedList.length })}</AlertDialogTitle>
            <AlertDialogDescription>{t('outreach.suppression.archiveDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('outreach.suppression.annuler')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={archiver.isPending}
              onClick={() => archiver.mutate(selectedList, {
                onSuccess: (r) => { clearSelection(); setConfirmArchiveOpen(false); toast({ title: t('outreach.suppression.archiveSucces', { count: r.archived }) }); },
                onError: () => toast({ title: t('outreach.suppression.archiveErreur'), variant: 'destructive' }),
              })}
            >
              {t('outreach.suppression.archiver')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SupprimerProspectsDialog
        ids={selectedList}
        open={confirmPurgeOpen}
        onOpenChange={setConfirmPurgeOpen}
        onDone={(ids) => {
          setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => !ids.includes(id))));
          if (selectedLead && ids.includes(selectedLead.id)) setSelectedLead(null);
        }}
      />

      {/* Liste */}
      {prospectsEnLecture ? (
        <p className="py-16 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />{t('outreach.filtres.chargement')}
        </p>
      ) : prospects.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Aucun prospect pour l'instant — trouve-en avec l'IA ou ajoute-les à la main.
          </p>
        </div>
      ) : visibles.length === 0 && !ids && !aFaire ? (
        // Les états (À valider, Prêts…) viennent d'une lecture lente : tant qu'elle manque, la liste n'est pas « vide ».
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t(etatsEnPanne ? 'outreach.filtres.etatsEnPanne' : 'outreach.filtres.chargement')}{' '}
          {etatsEnPanne && <button type="button" className="underline hover:text-foreground" onClick={() => relireEtats()}>{t('outreach.suivi.reessayer')}</button>}
        </p>
      ) : visibles.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('outreach.filtres.aucun')}</p>
      ) : (
        <div className="space-y-2">
          {visibles.map((lead) => (
            <ProspectRow
              key={lead.id}
              lead={lead}
              status={statusByLead.get(lead.id)}
              etat={etats[lead.id]}
              selected={selectedIds.has(lead.id)}
              onToggleSelect={() => toggleLead(lead.id)}
              onClick={() => setSelectedLead(lead)}
            />
          ))}
        </div>
      )}

      {/* Fiche prospect */}
      <LeadDetail
        lead={selectedLeadLive}
        open={!!selectedLead}
        onOpenChange={(open) => !open && setSelectedLead(null)}
      />

      {/* Ajout manuel — campagne courante présélectionnée */}
      <Dialog open={addLeadOpen} onOpenChange={setAddLeadOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Ajouter un prospect</DialogTitle></DialogHeader>
          <AddLeadForm
            campaigns={campaigns}
            defaultCampaignId={campaignId}
            onClose={() => setAddLeadOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Lead Finder IA — ICP + requêtes de sourcing, sourcing automatique inclus si disponible */}
      {leadFinderOpen && campaign && (
        <LeadFinderDialog campaign={campaign} onClose={() => setLeadFinderOpen(false)} />
      )}
    </div>
  );
}

// ─── Ligne de prospect compacte ────────────────────────────────────────────────
// checkbox + name, entreprise, score, étape, statut de séquence — volontairement plus léger que
// LeadCard (pas de kanban ici). Div (pas <button>) car elle contient désormais un Checkbox
// interactif : la checkbox stoppe la propagation pour ne pas ouvrir le détail (même pattern que
// LeadCard.tsx).

// Une seule étiquette d'état (celle des filtres) au lieu de l'étape, de la validation et du statut
// de séquence qui disaient la même chose ; « en séquence » se précise seulement quand il attend.
const VARIANTE_ETAT: Record<EtatListe, NonNullable<BadgeProps['variant']>> = {
  en_preparation: 'outline', a_valider: 'sulphur', prets: 'salvia', en_cours: 'salvia', ont_repondu: 'mauve', termines: 'default', ecartes: 'outline', autres: 'outline',
};

function ProspectRow({
  lead, status, etat, selected, onToggleSelect, onClick,
}: {
  lead: Lead;
  status?: string;
  etat?: EtatListe;
  selected: boolean;
  onToggleSelect: () => void;
  onClick: () => void;
}) {
  const l = lead as any;
  const { t } = useTranslation();
  const precise = etat === 'en_cours' && (status === 'awaiting_linkedin' || status === 'paused') ? STATUS_META[status] : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
      }}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg border bg-white hover:border-naya-mauve/40 hover:bg-muted/30 transition-colors text-left cursor-pointer ${
        selected ? 'border-naya-mauve ring-1 ring-naya-mauve' : 'border-border'
      }`}
    >
      {/* Checkbox de sélection — stopPropagation pour ne pas ouvrir le détail */}
      <span
        className="flex-shrink-0"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Checkbox checked={selected} onCheckedChange={onToggleSelect} aria-label={`Sélectionner ${lead.name}`} />
      </span>

      <Avatar className="w-8 h-8 flex-shrink-0">
        <AvatarFallback className="text-[10px] bg-naya-mauve/20 text-naya-mauve font-medium">
          {lead.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{lead.name}</p>
        {(lead.company || l.role) && (
          <p className="text-xs text-muted-foreground truncate">
            {[lead.company, l.role].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {estLeadTest(l) && (
          <Badge variant="outline" className="px-1.5 py-0.5 text-[10px]" title={t('outreach.modeTest.badgeAide')}>
            {t('outreach.modeTest.badge')}
          </Badge>
        )}
        {SCORE_VARIANT[lead.score] && (
          <Badge variant={SCORE_VARIANT[lead.score]} className="px-1.5 py-0.5 text-[10px]">
            {SCORE_LABEL[lead.score]}
          </Badge>
        )}
        {etat && (
          <Badge variant={VARIANTE_ETAT[etat]} className="px-1.5 py-0.5 text-[10px]">
            {precise ? precise.label : t(`outreach.etatProspect.${etat}`)}
          </Badge>
        )}
      </div>
    </div>
  );
}
