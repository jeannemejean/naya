// Le cadre commun des cartes de suites, et le choix d'une date.
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { demain } from '../reponses-logique';

export function CadreSuite({ titre, children, erreur }: { titre: string; children: ReactNode; /** Clé i18n. */ erreur?: string | null }) {
  const { t } = useTranslation();
  return (
    <section aria-label={titre} className="rounded-lg border border-naya-mauve/40 bg-naya-mauve/5 p-3 space-y-2">
      <p className="text-sm font-semibold text-foreground">{titre}</p>
      {children}
      {erreur && <p role="alert" className="text-xs text-destructive">{t(erreur)}</p>}
    </section>
  );
}

/** « Valider » avec la date proposée, ou une autre. `autres` : les autres réponses possibles. */
export function ValiderAvecDate({ date, occupe, onValider, autres }: {
  date: string | null; occupe: boolean; onValider: (date?: string) => void; autres?: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [choisie, setChoisie] = useState(date ?? '');
  const [changer, setChanger] = useState(!date);
  if (changer) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <label htmlFor={id} className="sr-only">{t('suites.date.choisir')}</label>
        <input id={id} type="date" min={demain()} value={choisie} onChange={(e) => setChoisie(e.target.value)}
          className="h-9 rounded-md border border-border bg-white px-2 text-sm text-foreground" />
        <Button size="sm" disabled={occupe || !choisie} onClick={() => onValider(choisie)}>{t('suites.date.valider')}</Button>
        {date && <Button size="sm" variant="ghost" disabled={occupe} onClick={() => setChanger(false)}>{t('suites.date.annuler')}</Button>}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Button size="sm" disabled={occupe} onClick={() => onValider()}>{t('suites.valider')}</Button>
      <Button size="sm" variant="outline" className="bg-white" disabled={occupe} onClick={() => setChanger(true)}>{t('suites.date.changer')}</Button>
      {autres}
    </div>
  );
}
