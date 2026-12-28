// Onglet « Suivi » de la fiche prospect (spec 2026-12-14 « prospection lisible ») : où on en est
// en une phrase, puis le fil de ses messages (envoyés, réponses, à venir) avec l'action qui
// l'attend, posée sur l'élément concerné. Tout vient de GET /api/leads/:id/suivi ; les actions
// appellent les routes existantes (validation, LinkedIn à la main, invitation acceptée).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'wouter';
import { Check, Copy, ExternalLink, Heart, Loader2, MessageCircle, MessageSquare, SkipForward, UserCheck, UserPlus, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import type { Lead } from '@shared/schema';
import {
  useInvitationAcceptee, useLinkedInTaskAction, usePreparerMessages, useSuivi, useUnvalidateLead, useUpdateLead, useValidateLeads,
} from './useOutreach';
import { channelMeta } from './channels';
import { urlReponses } from './reponses-logique';
import { BriefPanel, MessageCarte } from './MessagesProspect';
import { RaisonsRefus } from './RefusValidation';
import LangueProspect from './LangueProspect';
import { SuitesProspect } from './suites/SuitesProspect';
import { gesteEnAttenteDeRelecture, grouperFil, libelleElement, messagesManquants, type CodeEtatSuivi, type ElementFil } from './suivi-affichage';

// Un essai automatique par prospect et par chargement de page : rouvrir la fiche ne relance pas
// l'écriture (coût IA) d'un message qui n'a pas pu être écrit ; le bouton reste là pour réessayer.
const DEJA_TENTES = new Set<number>();

export default function SuiviProspect({ lead }: { lead: Lead }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: suivi, isLoading, isError, isFetching, refetch } = useSuivi(lead.id);
  // Tout doit être écrit avant de valider : les messages qui manquent sont écrits une fois à
  // l'ouverture de la fiche (aucun envoi), puis à la demande.
  const preparer = usePreparerMessages();
  const manquants = suivi ? messagesManquants(suivi) : 0;
  useEffect(() => {
    if (manquants > 0 && !DEJA_TENTES.has(lead.id) && !preparer.isPending) {
      DEJA_TENTES.add(lead.id);
      preparer.mutate(lead.id);
    }
  }, [lead.id, manquants]);

  if (isLoading) {
    return <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" />{t('outreach.suivi.chargement')}</p>;
  }
  // Relecture ratée : on garde la fiche (et ce qu'elle est en train d'y écrire), on le dit, on peut réessayer.
  const panne = isError && (
    <p role="alert" className="text-xs text-destructive flex items-center gap-2 flex-wrap">
      {t(suivi ? 'outreach.suivi.erreurRelecture' : 'outreach.suivi.erreurChargement')}
      <button type="button" className="underline" disabled={isFetching} onClick={() => refetch()}>{t('outreach.suivi.reessayer')}</button>
    </p>
  );
  if (!suivi) return panne || null;
  const lecture: Lecture = { isFetching, isError };

  const premierAVenir = suivi.fil.find((e) => e.type === 'a_venir');
  return (
    <div className="space-y-4">
      {panne}
      <div className="rounded-lg bg-naya-mauve/10 px-3 py-2.5">
        <p className="text-sm font-medium text-foreground">{suivi.etat.phrase}</p>
      </div>

      <SuitesProspect lead={lead} />

      {suivi.langue && <LangueProspect leadId={lead.id} langue={suivi.langue} onRetires={() => preparer.mutate(lead.id)} />}

      {(preparer.isPending || manquants > 0) && (
        <div className="rounded-lg border border-border bg-white px-3 py-2 flex items-center justify-between gap-2">
          <p className="text-xs text-foreground flex items-center gap-1.5">
            {preparer.isPending && <Loader2 className="w-3 h-3 animate-spin" />}
            {preparer.isPending
              ? t('outreach.suivi.preparation.enCours')
              : preparer.data?.briefIncomplet
                ? t('outreach.suivi.preparation.briefIncomplet')
                : t('outreach.suivi.preparation.manquants', { count: manquants })}
          </p>
          {!preparer.isPending && (
            <Button size="sm" variant="outline" className="h-7 text-xs flex-shrink-0" onClick={() => preparer.mutate(lead.id, { onError: () => toast({ title: t('common.gesteRate'), variant: 'destructive' }) })}>
              {t('outreach.suivi.preparation.ecrire')}
            </Button>
          )}
        </div>
      )}

      <ValidationMessages lead={lead} code={suivi.etat.code} ecritureEnCours={preparer.isPending} lecture={lecture} />

      {suivi.fil.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('outreach.suivi.vide')}</p>
      ) : (
        <>
          <ListeFil lead={lead} elements={grouperFil(suivi.fil).principal} prochain={premierAVenir} lecture={lecture} />
          {grouperFil(suivi.fil).nonAcceptee.length > 0 && (
            <details>
              <summary className="text-xs text-muted-foreground cursor-pointer select-none">
                {t('outreach.suivi.brancheNonAcceptee', { count: grouperFil(suivi.fil).nonAcceptee.length })}
              </summary>
              <div className="mt-3"><ListeFil lead={lead} elements={grouperFil(suivi.fil).nonAcceptee} prochain={undefined} lecture={lecture} /></div>
            </details>
          )}
        </>
      )}

      {(lead as any).prospectionCampaignId && (
        <details className="group">
          <summary className="text-xs font-semibold text-foreground cursor-pointer select-none">{t('outreach.suivi.pourquoi')}</summary>
          <div className="mt-2"><BriefPanel lead={lead} /></div>
        </details>
      )}
    </div>
  );
}

/** Où en est la lecture de la fiche : voir gesteEnAttenteDeRelecture. */
type Lecture = { isFetching: boolean; isError: boolean };

/** À la place des boutons, entre le geste enregistré et la fiche relue. */
function GesteNote({ lecture }: { lecture: Lecture }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
      {lecture.isFetching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
      {t(lecture.isFetching ? 'outreach.suivi.actions.miseAJour' : 'outreach.suivi.actions.ok')}
    </p>
  );
}

// La condition d'une branche ne s'affiche qu'une fois, sur son premier élément.
function ListeFil({ lead, elements, prochain, lecture }: { lead: Lead; elements: ElementFil[]; prochain: ElementFil | undefined; lecture: Lecture }) {
  return (
    <ol className="border-l-2 border-border ml-1.5 space-y-3">
      {elements.map((e, i) => (
        <ElementDuFil
          key={`${e.type}-${e.stepId ?? 'x'}-${e.date ?? i}`}
          lead={lead} e={e} prochain={e === prochain} lecture={lecture}
          montrerCondition={!!e.conditionAVenir && elements[i - 1]?.conditionAVenir !== e.conditionAVenir}
        />
      ))}
    </ol>
  );
}

function ElementDuFil({ lead, e, prochain, montrerCondition, lecture }: { lead: Lead; e: ElementFil; prochain: boolean; montrerCondition: boolean; lecture: Lecture }) {
  const { t } = useTranslation();
  if (e.type === 'reaction') return <ReactionDuFil e={e} />;
  const meta = channelMeta(e.canal);
  const Icon = meta.Icon;
  const l = libelleElement(e);
  const nom = e.role ? t(`ecriture.messages.roles.${e.role}`) : '';
  const pastille = e.type === 'envoye' || e.type === 'recu'
    ? 'bg-naya-salvia'
    : prochain ? 'bg-naya-mauve' : 'bg-border';
  const modifiable = e.type === 'a_venir' && e.stepId != null && !!e.texte && e.action?.type !== 'linkedin_a_envoyer';

  return (
    <li className="relative pl-4">
      <span className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-white ${pastille}`} />
      {l.condition && montrerCondition && <p className="text-[11px] text-muted-foreground italic">{t(l.condition)}</p>}
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Icon className="w-3 h-3 flex-shrink-0" />
        {t(l.cle, { nom, ...l.params })}
      </p>
      <div className={`mt-1 rounded-lg border p-2.5 ${e.type === 'recu' ? 'border-naya-salvia/40 bg-naya-salvia/10' : 'border-border bg-white'}`}>
        {e.sansNote ? (
          <p className="text-sm text-muted-foreground italic">{t('outreach.suivi.libelles.sansNote')}</p>
        ) : modifiable ? (
          <MessageCarte
            leadId={lead.id}
            sansEntete
            m={{
              stepId: e.stepId!, stepOrder: e.stepOrder ?? 0, channel: e.canal, role: (e.role ?? 'relance') as any,
              subject: e.sujet, body: e.texte, edited: e.edite, qualite: e.qualite, defauts: e.defauts,
            }}
          />
        ) : !e.texte ? (
          <p className="text-sm text-muted-foreground italic">{t('outreach.suivi.libelles.pasRedige')}</p>
        ) : (
          <>
            {e.sujet && <p className="text-sm font-semibold text-foreground">{e.sujet}</p>}
            <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">{e.texte}</p>
          </>
        )}
        <ActionsElement lead={lead} e={e} lecture={lecture} />
      </div>
    </li>
  );
}

/** Une réaction à un post : une ligne discrète, sans carte ni action. Rien n'a été écrit, rien n'attend. */
function ReactionDuFil({ e }: { e: ElementFil }) {
  const { t } = useTranslation();
  const l = libelleElement(e);
  const Icone = e.reaction?.genre === 'commentaire' ? MessageCircle : e.reaction?.genre === 'abonne' ? UserPlus : Heart;
  return (
    <li className="relative pl-4">
      <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-border" aria-hidden />
      <p className="text-xs text-foreground/80 flex items-center gap-1.5">
        <Icone className="w-3 h-3 flex-shrink-0" aria-hidden />
        {t(l.cle, l.params)}
      </p>
      {e.texte && <p className="mt-0.5 text-xs italic text-foreground/80 break-words line-clamp-2">« {e.texte} »</p>}
    </li>
  );
}

function ActionsElement({ lead, e, lecture }: { lead: Lead; e: ElementFil; lecture: Lecture }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, naviguer] = useLocation();
  const campagneId = (lead as any).prospectionCampaignId ?? 0;
  const linkedin = useLinkedInTaskAction(campagneId);
  const invitation = useInvitationAcceptee();
  const ok = () => toast({ title: t('outreach.suivi.actions.ok') });
  const erreur = () => toast({ title: t('outreach.suivi.actions.erreur'), variant: 'destructive' });
  const a = e.action;
  if (!a || a.type === 'valider') return null;
  if (gesteEnAttenteDeRelecture(linkedin.isSuccess || invitation.isSuccess, lecture)) return <GesteNote lecture={lecture} />;

  if (a.type === 'linkedin_a_envoyer') {
    return (
      <div className="flex items-center gap-2 flex-wrap mt-2">
        <Button size="sm" variant="outline" className="h-7 gap-1 text-xs"
          onClick={() => navigator.clipboard.writeText(e.texte).then(() => toast({ title: t('outreach.suivi.actions.copie') }), erreur)}>
          <Copy className="w-3 h-3" />{t('outreach.suivi.actions.copier')}
        </Button>
        {lead.linkedinUrl && (
          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" asChild>
            <a href={lead.linkedinUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-3 h-3" />{t('outreach.suivi.actions.ouvrirLinkedin')}
            </a>
          </Button>
        )}
        <Button size="sm" className="h-7 gap-1 text-xs" disabled={linkedin.isPending}
          onClick={() => linkedin.mutate({ id: a.outreachMessageId, quoi: 'sent' }, { onSuccess: ok, onError: erreur })}>
          <Check className="w-3 h-3" />{t('outreach.suivi.actions.jeLaiEnvoye')}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" disabled={linkedin.isPending}
          onClick={() => linkedin.mutate({ id: a.outreachMessageId, quoi: 'skip' }, { onSuccess: ok, onError: erreur })}>
          <SkipForward className="w-3 h-3" />{t('outreach.suivi.actions.passer')}
        </Button>
      </div>
    );
  }
  if (a.type === 'repondre') {
    return (
      <Button size="sm" className="h-7 gap-1 text-xs mt-2" onClick={() => naviguer(urlReponses({ conversation: a.conversationId }))}>
        <MessageSquare className="w-3 h-3" />{t('outreach.suivi.actions.ouvrirConversation')}
      </Button>
    );
  }
  return (
    <Button size="sm" variant="outline" className="h-7 gap-1 text-xs mt-2" disabled={invitation.isPending}
      onClick={() => invitation.mutate(lead.id, { onSuccess: ok, onError: erreur })}>
      <UserCheck className="w-3 h-3" />{t('outreach.suivi.actions.elleAAccepte')}
    </Button>
  );
}

// ─── Validation des messages ────────────────────────────────────────────────────
// L'accord explicite avant tout contact (prospection-validation.ts). Visible à l'étape
// « Messages prêts », et quand le robot retient une séquence faute de validation.
// Suit l'état calculé par le serveur (même source que la phrase du haut).
function ValidationMessages({ lead, code, ecritureEnCours, lecture }: { lead: Lead; code: CodeEtatSuivi; ecritureEnCours: boolean; lecture: Lecture }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const validate = useValidateLeads();
  const unvalidate = useUnvalidateLead();
  const updateLead = useUpdateLead();
  // Refus du serveur : les raisons restent sous les yeux, à côté du geste qui passe outre.
  const refus = validate.data?.aRevoir.find((r) => r.id === lead.id)?.touches;
  // « À revoir » n'est pas une validation : « Valider quand même » reste cliquable tout de suite.
  const fait = (validate.data?.valides ?? 0) > 0 || updateLead.isSuccess || unvalidate.isSuccess;
  if (gesteEnAttenteDeRelecture(fait, lecture)) return <GesteNote lecture={lecture} />;

  if (code === 'a_valider' || code === 'retenu') {
    return (
      <div className="rounded-lg border border-naya-mauve/40 bg-naya-mauve/5 p-3 space-y-2">
        <p className="text-xs text-foreground">{t('outreach.validation.detailAValider')}</p>
        {refus && (
          <div role="alert" className="space-y-1">
            <p className="text-xs font-semibold text-foreground">{t('ecriture.validation.pasValide')}</p>
            <RaisonsRefus touches={refus} />
          </div>
        )}
        <div className="flex items-center gap-2 justify-end flex-wrap">
          {code === 'a_valider' && (
            <Button size="sm" variant="ghost" className="h-8 text-xs gap-1 text-muted-foreground" disabled={updateLead.isPending || validate.isPending}
              onClick={() => updateLead.mutate({ id: lead.id, updates: { stage: 'no_follow' } as any }, {
                onSuccess: () => toast({ title: t('outreach.validation.ecarte'), description: t('outreach.validation.ecarteTexte', { name: lead.name }) }),
                onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurEcarter'), variant: 'destructive' }),
              })}>
              <UserX className="w-3 h-3" />{t('outreach.suivi.actions.ecarter')}
            </Button>
          )}
          <Button
            size="sm"
            className="h-8 text-xs bg-primary text-primary-foreground hover:opacity-90"
            disabled={validate.isPending || updateLead.isPending || ecritureEnCours}
            onClick={() => validate.mutate(refus ? { ids: [lead.id], forcer: true } : [lead.id], {
              onSuccess: (r) => { if (r.valides > 0) toast({ title: t('outreach.validation.valides') }); },
              onError: () => toast({ title: t('outreach.validation.erreur'), description: t('outreach.validation.erreurValidation'), variant: 'destructive' }),
            })}
          >
            {validate.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
            {refus ? t('ecriture.validation.validerQuandMeme') : t('outreach.validation.valider')}
          </Button>
        </div>
      </div>
    );
  }

  if (code === 'pret') {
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
          {unvalidate.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
          {t('outreach.validation.retirer')}
        </Button>
      </div>
    );
  }

  return null;
}
