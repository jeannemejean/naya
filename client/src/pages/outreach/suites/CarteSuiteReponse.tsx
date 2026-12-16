// Sous la réponse d'un prospect : ce que Naya en a compris, et la suite qui va avec. Sens incertain : on choisit.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { SENS_CHOISIS, type SensChoisi, type VueSuiteReponse } from '@shared/suites';
import { cleErreurRelance, jourLisible, prenom } from '../reponses-logique';
import { useSuiteReponse, useValiderRelance } from '../useReponses';
import { CadreSuite, ValiderAvecDate } from './CarteSuites';
import { cleErreurSuite } from './suites-logique';

export function CarteSuiteReponse({ conversationId, suite, nom, dateAilleurs }: {
  conversationId: number; suite: VueSuiteReponse; nom: string;
  /** Le prospect a donné sa date : la proposition de relance, juste dessous, s'en charge. */
  dateAilleurs: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const decider = useSuiteReponse(conversationId);
  const relancer = useValiderRelance(conversationId);
  const [erreur, setErreur] = useState<string | null>(null);
  const occupe = decider.isPending || relancer.isPending;
  const { sens } = suite;
  const p = prenom(nom);
  const lisible = (d: string | null | undefined) => jourLisible(d, i18n.language);

  if (suite.faite) {
    if (sens === 'pas_maintenant') return null; // la relance datée, juste dessous, le dit
    return (
      <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />{t(sens === 'non' ? 'suites.reponse.non.fait' : 'suites.reponse.oui.fait')}
      </p>
    );
  }

  const envoyer = (demande: { sens: SensChoisi } | { action: 'valider' | 'refuser' }) => {
    setErreur(null);
    decider.mutate(demande, {
      onSuccess: (r) => {
        if (!r.ok) return setErreur(cleErreurSuite(r.raison));
        if ('action' in demande && demande.action === 'valider') {
          toast({ title: r.date ? t('suites.reponse.oui.note', { date: lisible(r.date) }) : t(sens === 'non' ? 'suites.reponse.non.fait' : 'suites.reponse.oui.fait') });
        }
      },
      onError: () => setErreur(cleErreurSuite('echec')),
    });
  };
  const revenir = (date?: string) => {
    const jour = date ?? suite.dateRetour;
    if (!jour) return;
    setErreur(null);
    relancer.mutate({ messageId: suite.messageId, date: jour }, {
      onSuccess: (r) => (r.ok ? toast({ title: t('outreach.reponses.relance.valideeOk', { date: lisible(r.date) }) }) : setErreur(cleErreurRelance(r.raison))),
      onError: () => setErreur(cleErreurSuite('echec')),
    });
  };
  const choix = (liste: readonly SensChoisi[], variante: 'outline' | 'link') => liste.map((s) => (
    <Button key={s} size="sm" variant={variante} disabled={occupe} onClick={() => envoyer({ sens: s })}
      className={variante === 'outline' ? 'bg-white' : 'h-auto p-0 text-xs text-muted-foreground underline'}>{t(`suites.reponse.choix.${s}`)}</Button>
  ));
  const nonMerci = <Button size="sm" variant="ghost" disabled={occupe} onClick={() => envoyer({ action: 'refuser' })}>{t('suites.nonMerci')}</Button>;

  return (
    <CadreSuite titre={t(`suites.reponse.${sens}.titre`, { prenom: p })} erreur={erreur}>
      {sens === 'incertain' ? (
        <div className="flex items-center gap-2 flex-wrap">{choix(SENS_CHOISIS, 'outline')}</div>
      ) : (
        <>
          <p className="text-sm text-foreground">
            {sens === 'pas_maintenant'
              ? t(dateAilleurs ? 'suites.reponse.pas_maintenant.dateAilleurs' : suite.dateRetour ? 'suites.reponse.pas_maintenant.texte' : 'suites.reponse.pas_maintenant.sansDate', { date: lisible(suite.dateRetour) })
              : t(`suites.reponse.${sens}.texte`)}
          </p>
          {sens !== 'pas_maintenant' ? (
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" disabled={occupe} onClick={() => envoyer({ action: 'valider' })}>{t(`suites.reponse.${sens}.bouton`)}</Button>
              {nonMerci}
            </div>
          ) : !dateAilleurs && <ValiderAvecDate key={suite.dateRetour} date={suite.dateRetour} occupe={occupe} onValider={revenir} autres={nonMerci} />}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {t('suites.reponse.corriger')} {choix(SENS_CHOISIS.filter((s) => s !== sens), 'link')}
          </p>
        </>
      )}
    </CadreSuite>
  );
}
