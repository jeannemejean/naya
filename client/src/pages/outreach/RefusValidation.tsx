// Prospects que « Valider » n'a pas pris : lequel, quel message, pourquoi, et quoi faire.
// Avant le 28 déc. 2026, un avis de passage comptait les refus sans nommer personne : « il me les
// laisse dans “à valider” ».
import { useTranslation } from 'react-i18next';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { channelMeta } from './channels';
import type { TouchePasValidee } from './validation-messages';

export interface RefusProspect { id: number; nom: string; touches: TouchePasValidee[] }

/** Les messages en cause et leurs raisons, une ligne par raison. */
export function RaisonsRefus({ touches }: { touches: TouchePasValidee[] }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-1 text-xs text-foreground">
      {touches.map((x) => (
        <li key={x.stepId}>
          <span className="font-semibold">{channelMeta(x.canal).label}</span>{' : '}
          {x.raisons.length ? x.raisons.join(' ') : t('ecriture.validation.sansRaison')}
        </li>
      ))}
    </ul>
  );
}

export function RefusValidation({ refus, enCours, onOuvrir, onForcer, onFermer }: {
  refus: RefusProspect[]; enCours: boolean;
  onOuvrir: (id: number) => void; onForcer: (id: number) => void; onFermer: () => void;
}) {
  const { t } = useTranslation();
  if (refus.length === 0) return null;
  return (
    <section role="alert" className="rounded-lg border border-naya-alerte/40 bg-naya-alerte/5 p-3 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />
        <div className="flex-1">
          <p className="text-sm font-semibold text-foreground">{t('ecriture.validation.nonValides', { count: refus.length })}</p>
          <p className="text-xs text-foreground/80">{t('ecriture.validation.quoiFaire')}</p>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('ecriture.validation.fermer')} onClick={onFermer}>
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>
      <ul className="space-y-2">
        {refus.map((r) => (
          <li key={r.id} className="rounded-md border border-border bg-white p-2.5 space-y-2">
            <p className="text-sm font-medium text-foreground">{r.nom}</p>
            <RaisonsRefus touches={r.touches} />
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" className="h-7 text-xs" onClick={() => onOuvrir(r.id)}>{t('ecriture.validation.ouvrirFiche')}</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={enCours} onClick={() => onForcer(r.id)}>
                {t('ecriture.validation.validerQuandMeme')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
