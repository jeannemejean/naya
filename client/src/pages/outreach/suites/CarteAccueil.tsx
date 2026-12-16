// « Claire a signé » : le client, le projet et les trois premières tâches, à cocher. Rien n'existe avant « Valider ».
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import type { LigneAccueil, VueAccueil } from '@shared/suites';
import { basculerLigne } from '@/pages/aujourdhui/couche-logique';
import { jourLisible } from '../reponses-logique';
import { CadreSuite } from './CarteSuites';
import { useRepondreAccueil } from './useSuites';

export function CarteAccueil({ accueil, cocheesAuDepart }: { accueil: VueAccueil; cocheesAuDepart?: Set<number> }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const repondre = useRepondreAccueil(accueil.propositionId);
  const [cochees, setCochees] = useState(() => cocheesAuDepart ?? new Set(accueil.lignes.map((_, i) => i)));
  const libelle = (l: LigneAccueil) => {
    if (l.genre === 'client') return t(l.contact ? 'suites.accueil.clientContact' : 'suites.accueil.client', { nom: l.nom, contact: l.contact });
    if (l.genre === 'projet') return t('suites.accueil.projet', { nom: l.nom });
    return l.jour ? t(`suites.accueil.taches.${l.cle}`, { jour: jourLisible(l.jour, i18n.language) }) : t(`suites.accueil.sansJour.${l.cle}`);
  };
  const valider = () => repondre.mutate({ lignes: [...cochees].sort((a, b) => a - b) }, {
    onSuccess: (r) => toast(r.echecs?.length
      ? { title: t('suites.accueil.enPartie'), description: r.echecs.join(' '), variant: 'destructive' }
      : { title: t('suites.accueil.fait') }),
  });

  return (
    <CadreSuite titre={t('suites.accueil.titre', { nom: accueil.nom })} erreur={repondre.isError ? 'suites.erreurs.echec' : null}>
      <p className="text-xs text-muted-foreground">{t('suites.accueil.chapo')}</p>
      <ul className="space-y-0.5">
        {accueil.lignes.map((l, i) => (
          <li key={i}>
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <Checkbox checked={cochees.has(i)} disabled={repondre.isPending} onCheckedChange={() => setCochees((c) => basculerLigne(c, i))} />
              <span className="inline-block first-letter:uppercase">{libelle(l)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" disabled={repondre.isPending || cochees.size === 0} onClick={valider}>
          {repondre.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{t('suites.valider')}
        </Button>
        <Button size="sm" variant="ghost" disabled={repondre.isPending} onClick={() => repondre.mutate('non_merci')}>{t('suites.nonMerci')}</Button>
      </div>
    </CadreSuite>
  );
}
