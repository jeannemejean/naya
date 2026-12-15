// Onglet « Suivi » de la fiche prospect (spec 2026-12-14 « prospection lisible ») : où on en est
// en une phrase, puis le fil de ses messages (envoyés, réponses, à venir) avec l'action qui
// l'attend, posée sur l'élément concerné. Tout vient de GET /api/leads/:id/suivi ; les actions
// appellent les routes existantes (validation, LinkedIn à la main, invitation acceptée).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'wouter';
import { Check, Copy, ExternalLink, Loader2, MessageSquare, SkipForward, UserCheck, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import type { Lead } from '@shared/schema';
import {
  useInvitationAcceptee, useLinkedInTaskAction, usePreparerMessages, useSuivi, useUnvalidateLead, useUpdateLead, useValidateLeads,
} from './useOutreach';
import { channelMeta } from './channels';
import { urlReponses } from './reponses-logique';
import { BriefPanel, MessageCarte } from './MessagesProspect';
import { grouperFil, libelleElement, messagesManquants, type CodeEtatSuivi, type ElementFil } from './suivi-affichage';

// Un essai automatique par prospect et par chargement de page : rouvrir la fiche ne relance pas
// l'écriture (coût IA) d'un message qui n'a pas pu être écrit ; le bouton reste là pour réessayer.
const DEJA_TENTES = new Set<number>();

export default function SuiviProspect({ lead }: { lead: Lead }) {
  const { t } = useTranslation();
  const { data: suivi, isLoading, isError } = useSuivi(lead.id);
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
  if (isError || !suivi) return <p className="text-xs text-destructive">{t('outreach.suivi.erreurChargement')}</p>;

  const premierAVenir = suivi.fil.find((e) => e.type === 'a_venir');
  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-naya-mauve/10 px-3 py-2.5">
        <p className="text-sm font-medium text-foreground">{suivi.etat.phrase}</p>
      </div>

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
            <Button size="sm" variant="outline" className="h-7 text-xs flex-shrink-0" onClick={() => preparer.mutate(lead.id)}>
              {t('outreach.suivi.preparation.ecrire')}
            </Button>
          )}
        </div>
      )}

      <ValidationMessages lead={lead} code={suivi.etat.code} ecritureEnCours={preparer.isPending} />

      {suivi.fil.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('outreach.suivi.vide')}</p>
      ) : (
        <>
          <ListeFil lead={lead} elements={grouperFil(suivi.fil).principal} prochain={premierAVenir} />
          {grouperFil(suivi.fil).nonAcceptee.length > 0 && (
            <details>
              <summary className="text-xs text-muted-foreground cursor-pointer select-none">
                {t('outreach.suivi.brancheNonAcceptee', { count: grouperFil(suivi.fil).nonAcceptee.length })}
              </summary>
              <div className="mt-3"><ListeFil lead={lead} elements={grouperFil(suivi.fil).nonAcceptee} prochain={undefined} /></div>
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

// La condition d'une branche ne s'affiche qu'une fois, sur son premier élément.
function ListeFil({ lead, elements, prochain }: { lead: Lead; elements: ElementFil[]; prochain: ElementFil | undefined }) {
  return (
    <ol className="border-l-2 border-border ml-1.5 space-y-3">
      {elements.map((e, i) => (
        <ElementDuFil
          key={`${e.type}-${e.stepId ?? 'x'}-${e.date ?? i}`}
          lead={lead} e={e} prochain={e === prochain}
          montrerCondition={!!e.conditionAVenir && elements[i - 1]?.conditionAVenir !== e.conditionAVenir}
        />
      ))}
    </ol>
  );
}

function ElementDuFil({ lead, e, prochain, montrerCondition }: { lead: Lead; e: ElementFil; prochain: boolean; montrerCondition: boolean }) {
  const { t } = useTranslation();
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
              subject: e.sujet, body: e.texte, edited: e.edite, qualite: e.qualite, defauts: [],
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
        <ActionsElement lead={lead} e={e} />
      </div>
    </li>
  );
}

function ActionsElement({ lead, e }: { lead: Lead; e: ElementFil }) {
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
function ValidationMessages({ lead, code, ecritureEnCours }: { lead: Lead; code: CodeEtatSuivi; ecritureEnCours: boolean }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const validate = useValidateLeads();
  const unvalidate = useUnvalidateLead();
  const updateLead = useUpdateLead();
  const [aRevoir, setARevoir] = useState(false);

  if (code === 'a_valider' || code === 'retenu') {
    return (
      <div className="rounded-lg border border-naya-mauve/40 bg-naya-mauve/5 p-3 space-y-2">
        <p className="text-xs text-foreground">{t('outreach.validation.detailAValider')}</p>
        <div className="flex items-center gap-2 justify-end flex-wrap">
          {code === 'a_valider' && (
            <Button size="sm" variant="ghost" className="h-8 text-xs gap-1 text-muted-foreground" disabled={updateLead.isPending}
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
            disabled={validate.isPending || ecritureEnCours}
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
          {t('outreach.validation.retirer')}
        </Button>
      </div>
    );
  }

  return null;
}
