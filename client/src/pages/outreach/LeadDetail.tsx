// Fiche prospect repensée — refonte de l'ancien LeadDetail monolithique (git show
// 80a5a90:client/src/pages/outreach.tsx ~672-931 : LeadDetail + InfoField) en 3 onglets
// Profil / Audit / Séquence. Remplace le LeadDetailStub temporaire posé par Task 8 dans
// PipelineBoard.tsx. Contrairement à l'ancien composant (piloté par le parent via des props
// `onUpdate`/`onEnrich`), celui-ci possède ses propres mutations (useUpdateLead, useEnrichLead)
// pour respecter l'interface cible `LeadDetail({ lead, open, onOpenChange })` — le parent n'a
// plus qu'à lui passer le prospect sélectionné et l'état d'ouverture du Sheet.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Copy, ExternalLink, Instagram, Linkedin, Loader2, Mail, Sparkles, Trash2, UserCheck, type LucideIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import type { Lead } from '@shared/schema';
import { useEmailFinder, useInvitationAcceptee, useEnrichLead, useTrouverEmail, useProspectionStatus, useUnvalidateLead, useUpdateLead, useValidateLeads } from './useOutreach';
import { attendValidation, estPretAPartir, retenuSansValidation } from './validation-messages';
import { STAGES, STAGE_MAP, type StageKey } from './stages';
import { channelMeta } from './channels';
import AuditView from './AuditView';
import MessagesProspect from './MessagesProspect';
import SupprimerProspectsDialog from './dialogs/SupprimerProspectsDialog';

interface LeadDetailProps {
  lead: Lead | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function LeadDetail({ lead, open, onOpenChange }: LeadDetailProps) {
  const { t } = useTranslation();
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        {lead && <LeadDetailBody lead={lead} />}
        {lead && (
          <div className="mt-8 pt-4 border-t border-border flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-destructive hover:text-destructive"
              onClick={() => setConfirmerSuppression(true)}
            >
              <Trash2 className="w-3.5 h-3.5" /> {t('outreach.suppression.boutonFiche')}
            </Button>
          </div>
        )}
        {lead && (
          <SupprimerProspectsDialog
            ids={[lead.id]}
            open={confirmerSuppression}
            onOpenChange={setConfirmerSuppression}
            onDone={(ids) => { if (ids.includes(lead.id)) onOpenChange(false); }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

// ─── Corps de la fiche ──────────────────────────────────────────────────────────
// Séparé du Sheet lui-même pour garder un état local (`localLead`) qui reflète les mises à jour
// optimistes sans attendre le refetch de /api/leads — resynchronisé dès que le prop `lead` change
// (nouvel prospect ouvert, ou données fraîches revenues du serveur après invalidation).

function LeadDetailBody({ lead }: { lead: Lead }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [localLead, setLocalLead] = useState<Lead>(lead);
  useEffect(() => setLocalLead(lead), [lead]);

  const { data: prospectionStatus } = useProspectionStatus();
  const updateLeadMutation = useUpdateLead();
  const enrichMutation = useEnrichLead();
  const invitationMutation = useInvitationAcceptee();
  const invitationAcceptee = !!(localLead as any).linkedinConnectedAt;
  const marquerAcceptee = () => invitationMutation.mutate(lead.id, {
    onSuccess: (r) => {
      setLocalLead((prev) => ({ ...prev, linkedinConnectedAt: r.linkedinConnectedAt ? new Date(r.linkedinConnectedAt) : new Date() } as Lead));
      toast({ title: t('outreach.linkedinManuel.invitationAccepteeOk') });
    },
    onError: () => toast({ title: t('outreach.linkedinManuel.erreur'), variant: 'destructive' }),
  });
  const isEnriching = enrichMutation.isPending;

  const handleUpdate = (updates: Partial<Lead>) => {
    setLocalLead((prev) => ({ ...prev, ...updates }));
    updateLeadMutation.mutate(
      { id: lead.id, updates },
      { onError: () => toast({ title: 'Erreur', description: "Mise à jour impossible.", variant: 'destructive' }) },
    );
  };

  const handleEnrich = () => {
    enrichMutation.mutate(lead.id, {
      onSuccess: (data) => {
        setLocalLead(data);
        toast({ title: '✦ Enrichissement terminé', description: 'Profil analysé, audit et message générés par Naya.' });
      },
      onError: (e: any) => {
        // Erreurs de gate (403) : message clair renvoyé par l'API (plan / limite LinkedIn) —
        // comportement migré tel quel depuis l'ancien outreach.tsx.
        let msg = 'Impossible de générer le contenu.';
        const m = (e?.message || '').match(/\{[\s\S]*\}/);
        if (m) { try { msg = JSON.parse(m[0]).message || msg; } catch { /* ignore */ } }
        toast({ title: 'Enrichissement', description: msg, variant: 'destructive' });
      },
    });
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => toast({ title: `${label} copié` }))
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de copier.', variant: 'destructive' }));
  };

  const l = localLead as any;
  const hasMessages = !!(l.linkedinMessage || l.emailMessage || l.message1);
  const currentStage = STAGE_MAP[(l.stage as StageKey)] || STAGE_MAP.identified;
  const enrichmentAvailable = prospectionStatus?.enrichment_available ?? false;

  const socialLinks: { key: string; href: string; Icon: LucideIcon; className: string }[] = [
    l.linkedinUrl && {
      key: 'linkedin', href: l.linkedinUrl, Icon: Linkedin,
      className: 'bg-naya-salvia/15 text-naya-salvia hover:bg-naya-salvia/25',
    },
    l.instagramUrl && {
      key: 'instagram', href: l.instagramUrl, Icon: Instagram,
      className: 'bg-naya-mauve/15 text-naya-mauve hover:bg-naya-mauve/25',
    },
    lead.email && {
      key: 'email', href: `mailto:${lead.email}`, Icon: Mail,
      className: 'bg-naya-sulphur/15 text-naya-olive hover:bg-naya-sulphur/25',
    },
    // Lien générique de profil (source discovery) — affiché seulement si aucune URL dédiée
    // (LinkedIn/Instagram) n'est déjà proposée, pour ne pas dupliquer le même lien.
    l.profileUrl && !l.linkedinUrl && !l.instagramUrl && {
      key: 'profile', href: l.profileUrl, Icon: ExternalLink,
      className: 'bg-naya-olive-10 text-naya-olive hover:bg-naya-olive-18',
    },
  ].filter(Boolean) as { key: string; href: string; Icon: LucideIcon; className: string }[];

  return (
    <div className="space-y-4">
      <SheetHeader>
        <div className="flex items-start gap-3">
          <Avatar className="w-12 h-12">
            <AvatarFallback className="bg-naya-mauve/20 text-naya-mauve font-medium text-sm">
              {lead.name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <SheetTitle className="text-xl">{lead.name}</SheetTitle>
            {(lead.company || l.role) && (
              <p className="text-sm text-muted-foreground truncate">
                {[lead.company, l.role].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {socialLinks.length > 0 && (
            <div className="flex gap-1.5 flex-shrink-0">
              {socialLinks.map(({ key, href, Icon, className }) => (
                <a
                  key={key}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`p-1.5 rounded-lg transition-colors ${className}`}
                  aria-label={key}
                >
                  <Icon className="w-4 h-4" />
                </a>
              ))}
            </div>
          )}
        </div>
      </SheetHeader>

      {lead.exclusionRaison && (
        <p className="text-xs text-muted-foreground rounded-lg bg-muted px-3 py-2">
          {lead.exclusionRaison === 'deja_en_relation'
            ? t('outreach.exclusionDejaEnRelation')
            : lead.exclusionRaison === 'pas_en_relation'
              ? t('outreach.exclusionPasEnRelation')
              : t('outreach.audienceRetire')}
        </p>
      )}

      <Tabs defaultValue="profil">
        <TabsList className="grid grid-cols-3 h-8">
          <TabsTrigger value="profil" className="text-xs">Profil</TabsTrigger>
          <TabsTrigger value="audit" className="text-xs">Audit</TabsTrigger>
          <TabsTrigger value="sequence" className="text-xs">Séquence</TabsTrigger>
        </TabsList>

        {/* Profil */}
        <TabsContent value="profil" className="space-y-4 mt-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: currentStage.color }} />
            <Select value={(l.stage as StageKey) || 'identified'} onValueChange={(v) => handleUpdate({ stage: v } as Partial<Lead>)}>
              <SelectTrigger className="h-8 text-xs flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAGES.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    <span className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <InfoField label="Entreprise" value={lead.company || ''} onChange={(v) => handleUpdate({ company: v })} />
            <InfoField label="Rôle" value={l.role || ''} onChange={(v) => handleUpdate({ role: v } as Partial<Lead>)} />
            <InfoField label="Secteur" value={l.sector || ''} onChange={(v) => handleUpdate({ sector: v } as Partial<Lead>)} />
          </div>

          <EmailProspect
            lead={localLead}
            onChange={(email) => handleUpdate({ email: email || null } as Partial<Lead>)}
            onTrouve={(email) => setLocalLead((prev) => ({ ...prev, email } as Lead))}
          />

          {!invitationAcceptee && (
            <div className="pt-2 border-t border-naya-olive-10">
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" disabled={invitationMutation.isPending} onClick={marquerAcceptee}>
                <UserCheck className="w-3 h-3" />
                {t('outreach.linkedinManuel.invitationAcceptee')}
              </Button>
            </div>
          )}

          <div className="pt-2 border-t border-naya-olive-10">
            {hasMessages ? (
              <div className="flex items-center justify-between gap-2">
                <Badge variant="mauve" className="h-8 px-3 text-xs">✦ Enrichi</Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1"
                  onClick={handleEnrich}
                  disabled={isEnriching}
                >
                  {isEnriching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  Régénérer
                </Button>
              </div>
            ) : enrichmentAvailable ? (
              <Button
                size="sm"
                className="w-full h-8 text-xs gap-1 bg-primary text-primary-foreground hover:opacity-90"
                onClick={handleEnrich}
                disabled={isEnriching}
              >
                {isEnriching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                Enrichir (IA)
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground text-center">
                Active l'option <span className="font-medium text-foreground">Enrichissement</span> dans les réglages pour générer l'audit IA et les messages.
              </p>
            )}
          </div>
        </TabsContent>

        {/* Audit */}
        <TabsContent value="audit" className="mt-4">
          <AuditView auditNotes={l.auditNotes || l.strategicNotes} />
        </TabsContent>

        {/* Séquence */}
        <TabsContent value="sequence" className="mt-4">
          <SequenceTabContent lead={localLead} onCopy={copy} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Onglet Séquence ────────────────────────────────────────────────────────────
// Messages bespoke de CE prospect (linkedinMessage/emailMessage, ou message1/message2 en
// fallback legacy). GET /api/leads ne joint pas l'état par-étape de la séquence de campagne
// (lead_sequence_state) — pas d'endpoint inventé pour combler l'écart (cf. NOTE Task 8 dans
// LeadCard.tsx) : on affiche donc les messages disponibles + un renvoi vers l'aperçu de campagne.

function SequenceTabContent({ lead, onCopy }: { lead: Lead; onCopy: (text: string, label: string) => void }) {
  const l = lead as any;
  const messages = [
    { key: 'linkedin', channel: 'linkedin', value: l.linkedinMessage || l.message1, label: 'Message LinkedIn — Connexion' },
    { key: 'email', channel: 'email', value: l.emailMessage || l.message2, label: 'Email personnalisé' },
  ].filter((m) => m.value);

  // Séquence sans étapes (ou pas encore rédigée) : on garde l'affichage des premiers messages.
  const premiersMessages = messages.length === 0 ? (
    <p className="text-xs text-muted-foreground text-center py-10 max-w-xs mx-auto">
      Aucun message généré pour ce prospect. Lance « Enrichir (IA) » depuis l'onglet Profil.
    </p>
  ) : (
    <>
      {messages.map(({ key, channel, value, label }) => {
        const meta = channelMeta(channel);
        const Icon = meta.Icon;
        return (
          <div key={key} className="rounded-lg border border-naya-olive-18 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${meta.chip}`}>
                <Icon className="w-3 h-3" />
                {meta.label}
              </span>
              <button
                onClick={() => onCopy(value, label)}
                className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                aria-label={`Copier : ${label}`}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs font-medium text-foreground mb-1">{label}</p>
            <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">{value}</p>
          </div>
        );
      })}
    </>
  );

  return (
    <div className="space-y-3">
      <ValidationMessages lead={lead} />
      <MessagesProspect lead={lead} fallback={premiersMessages} />
    </div>
  );
}

// ─── Champ éditable inline ──────────────────────────────────────────────────────
// Adapté de l'ancien outreach.tsx (~913-931) : la sauvegarde (onChange, qui déclenche la
// mutation PATCH côté parent) ne part plus à CHAQUE frappe mais seulement à la perte de focus
// (onBlur) — le champ reste contrôlé et affiche la frappe en cours via un état local, resynchronisé
// si `value` change depuis l'extérieur (nouveau prospect ouvert, données rafraîchies).

// ─── E-mail du prospect ─────────────────────────────────────────────────────────
// Saisie libre + « Trouver l'e-mail » (Icypeas, comptes autorisés seulement). Le site de la
// marque est facultatif : sans lui, Naya prend le site cité dans les notes, sinon le nom.
function EmailProspect({ lead, onChange, onTrouve }: { lead: Lead; onChange: (v: string) => void; onTrouve: (email: string) => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: finder } = useEmailFinder();
  const trouver = useTrouverEmail();
  const [site, setSite] = useState('');
  const recherche = ((lead as any).enrichedProfile as any)?.rechercheEmail;
  const lancer = () => trouver.mutate({ id: lead.id, domaine: site.trim() || undefined }, {
    onSuccess: (r) => {
      if (r.statut === 'trouve') {
        onTrouve(r.email);
        toast({ title: t('outreach.rechercheEmail.trouve'), description: t('outreach.rechercheEmail.trouveDetail', { email: r.email, fiabilite: t(r.fiabilite === 'verifie' ? 'outreach.rechercheEmail.fiabiliteVerifie' : 'outreach.rechercheEmail.fiabiliteProbable') }) });
      } else {
        toast({ title: t('outreach.rechercheEmail.introuvable'), description: t('outreach.rechercheEmail.introuvableDetail', { domaine: r.domaine }) });
      }
    },
    onError: () => toast({ title: t('outreach.rechercheEmail.erreur'), description: t('outreach.rechercheEmail.erreurDetail'), variant: 'destructive' }),
  });
  return (
    <div className="space-y-2">
      <InfoField label={t('outreach.rechercheEmail.champ')} value={lead.email || ''} onChange={onChange} />
      {recherche?.statut === 'trouve' && lead.email && (
        <p className="text-[11px] text-muted-foreground">
          {t(recherche.fiabilite === 'verifie' ? 'outreach.rechercheEmail.verifiee' : 'outreach.rechercheEmail.probable')}
        </p>
      )}
      {finder?.disponible && (
        <div className="flex gap-2">
          <Input value={site} onChange={(e) => setSite(e.target.value)} placeholder={t('outreach.rechercheEmail.site')} className="h-8 text-xs flex-1" />
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1" disabled={trouver.isPending} onClick={lancer}>
            {trouver.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
            {t(lead.email ? 'outreach.rechercheEmail.rechercher' : 'outreach.rechercheEmail.trouver')}
          </Button>
        </div>
      )}
    </div>
  );
}

function InfoField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const commit = () => {
    if (draft !== value) onChange(draft);
  };

  return (
    <div>
      <Label className="text-xs text-muted-foreground mb-1 block">{label}</Label>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        className="h-8 text-xs"
      />
    </div>
  );
}

// ─── Validation des messages ────────────────────────────────────────────────────
// L'accord explicite avant tout contact (prospection-validation.ts). Visible à l'étape
// « Messages prêts », et quand le robot retient une séquence faute de validation.

function ValidationMessages({ lead }: { lead: Lead }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const validate = useValidateLeads();
  const unvalidate = useUnvalidateLead();
  const [aRevoir, setARevoir] = useState(false);
  const l = lead as any;

  if (attendValidation(l) || retenuSansValidation(l)) {
    return (
      <div className="rounded-lg border border-naya-mauve/40 bg-naya-mauve/5 p-3 flex items-center justify-between gap-2">
        <p className="text-xs text-foreground">{t('outreach.validation.detailAValider')}</p>
        <Button
          size="sm"
          className="h-8 text-xs bg-primary text-primary-foreground hover:opacity-90 flex-shrink-0"
          disabled={validate.isPending}
          onClick={() => validate.mutate(aRevoir ? { ids: [lead.id], forcer: true } : [lead.id], {
            onSuccess: (r) => {
              if (r.aRevoir.length > 0) {
                setARevoir(true);
                toast({ title: t('ecriture.validation.aRevoirTitre'), description: t('ecriture.validation.aRevoirDetail'), variant: 'destructive' });
              } else {
                setARevoir(false);
                toast({ title: t('outreach.validation.valides') });
              }
            },
            onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurValidation'), variant: 'destructive' }),
          })}
        >
          {validate.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
          {aRevoir ? t('ecriture.validation.validerQuandMeme') : t('outreach.validation.valider')}
        </Button>
      </div>
    );
  }

  if (estPretAPartir(l)) {
    return (
      <div className="rounded-lg border border-naya-salvia/40 bg-naya-salvia/5 p-3 flex items-center justify-between gap-2">
        <p className="text-xs text-foreground">{t('outreach.validation.detailValide')}</p>
        <Button
          size="sm"
          variant="outline"
          className="h-8 text-xs flex-shrink-0"
          disabled={unvalidate.isPending}
          onClick={() => unvalidate.mutate(lead.id, {
            onSuccess: () => toast({ title: t('outreach.validation.retiree') }),
            onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurRetirer'), variant: 'destructive' }),
          })}
        >
          {t('outreach.validation.retirer')}
        </Button>
      </div>
    );
  }

  return null;
}
