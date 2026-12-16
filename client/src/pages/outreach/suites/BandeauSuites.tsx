// En tête des prospects d'une campagne : ceux qui n'ont pas répondu, et leur suite, à valider d'un coup ou un par un.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import type { SuiteAVenir } from '@shared/suites';
import { jourLisible } from '../reponses-logique';
import { CadreSuite } from './CarteSuites';
import { cleErreurSuite, compterSuites, raisonDuRefus } from './suites-logique';
import { useSuitesCampagne, useValiderSuites } from './useSuites';

const TYPES = ['autre_canal', 'reposer', 'clore'] as const;

export function BandeauSuites({ campagneId, onOuvrir }: { campagneId: number; onOuvrir: (leadId: number) => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const suites = useSuitesCampagne(campagneId);
  const valider = useValiderSuites();
  const [erreur, setErreur] = useState<string | null>(null);
  if (suites.length === 0) return null;

  const n = compterSuites(suites);
  const lancer = (choisies: SuiteAVenir[]) => {
    setErreur(null);
    valider.mutate(choisies.map((s) => ({ leadId: s.leadId, type: s.suite.type })), {
      onSuccess: (b) => {
        const raison = raisonDuRefus(b);
        if (raison) return setErreur(cleErreurSuite(raison));
        toast({
          title: t('suites.bandeau.fait', { count: b.faites.length }),
          ...(b.refus.length ? { description: t('suites.bandeau.restent', { count: b.refus.length }) } : {}),
        });
      },
      onError: () => setErreur(cleErreurSuite('echec')),
    });
  };
  const quoi = ({ suite }: SuiteAVenir) => (suite.type === 'clore' ? t(`suites.bandeau.ligne.clore.${suite.raison}`)
    : t(`suites.bandeau.ligne.${suite.type}`, { date: jourLisible(suite.date, i18n.language), canal: t(`suites.canal.${suite.canal}`) }));
  return (
    <CadreSuite titre={t('suites.bandeau.titre', { count: suites.length })} erreur={erreur}>
      <p className="text-sm text-foreground">
        {t('suites.bandeau.propose')} {TYPES.filter((x) => n[x] > 0).map((x) => t(`suites.bandeau.${x}`, { count: n[x] })).join(', ')}.
      </p>
      <Button size="sm" disabled={valider.isPending} onClick={() => lancer(suites)}>
        {valider.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{t('suites.bandeau.toutValider')}
      </Button>
      <details>
        <summary className="cursor-pointer select-none text-xs text-muted-foreground">{t('suites.bandeau.unParUn')}</summary>
        <ul className="mt-2 max-h-72 divide-y divide-border/60 overflow-y-auto">
          {suites.map((s) => (
            <li key={s.leadId} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => onOuvrir(s.leadId)} className="text-left text-sm font-medium text-foreground hover:underline underline-offset-2">
                  {s.nom}{s.entreprise ? ` (${s.entreprise})` : ''}
                </button>
                <p className="text-xs text-muted-foreground">{quoi(s)}</p>
              </div>
              <Button size="sm" variant="outline" className="bg-white" disabled={valider.isPending} onClick={() => lancer([s])}>{t('suites.valider')}</Button>
            </li>
          ))}
        </ul>
      </details>
    </CadreSuite>
  );
}
