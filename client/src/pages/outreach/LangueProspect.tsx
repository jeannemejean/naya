// Langue des messages d'un prospect, sur sa fiche : laquelle, pourquoi, et la changer. Elle suit la
// personne et non la campagne (shared/langue-prospect.ts). Les textes de Naya dans l'autre langue
// sont réécrits d'office ; ceux écrits à la main ou avec Claude, seulement après confirmation.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import type { Language } from '@shared/language';
import type { LangueSuivi } from './suivi-affichage';
import { useChoisirLangue } from './useOutreach';

const LANGUES: Language[] = ['fr', 'en'];

export function VueLangue({ langue, enCours, onChoisir, onReecrire }: {
  langue: LangueSuivi; enCours: boolean; onChoisir: (l: Language) => void; onReecrire: () => void;
}) {
  const { t } = useTranslation();
  const n = langue.autres.length;
  return (
    <div className="rounded-lg border border-border bg-white px-3 py-2 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-foreground">
          {t('outreach.suivi.langue.titre')}{' '}
          <span className="text-muted-foreground">{t(`outreach.suivi.langue.pourquoi.${langue.source ?? 'inconnue'}`, { pays: langue.pays })}</span>
        </p>
        <div role="group" aria-label={t('outreach.suivi.langue.titre')} className="flex items-center gap-1">
          {enCours && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" aria-hidden />}
          {LANGUES.map((l) => (
            <button
              key={l} type="button" aria-pressed={langue.langue === l} disabled={enCours} onClick={() => onChoisir(l)}
              className={`h-7 rounded-full border px-2.5 text-xs disabled:opacity-60 ${langue.langue === l
                ? 'border-naya-mauve bg-naya-mauve/10 font-medium text-foreground' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >{t(`outreach.suivi.langue.${l}`)}</button>
          ))}
        </div>
      </div>
      {langue.langue && n > 0 && (
        <div className="flex items-center justify-between gap-2 flex-wrap border-t border-border pt-2">
          <p className="text-xs text-destructive">{t(`outreach.suivi.langue.autres.${langue.langue}`, { count: n })}</p>
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={enCours} onClick={onReecrire}>
            {t(`outreach.suivi.langue.reecrire.${langue.langue}`)}
          </Button>
        </div>
      )}
    </div>
  );
}

/** `onRetires` : des textes ont été retirés, il faut les faire réécrire. */
export default function LangueProspect({ leadId, langue, onRetires }: { leadId: number; langue: LangueSuivi; onRetires: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const choisir = useChoisirLangue();
  const [confirmer, setConfirmer] = useState(false);
  const envoyer = (l: Language, remplacer: boolean) => choisir.mutate({ leadId, langue: l, remplacer }, {
    onSuccess: (r) => { setConfirmer(false); if (r.retires > 0) onRetires(); },
    onError: () => toast({ title: t('common.gesteRate'), variant: 'destructive' }),
  });
  return (
    <>
      <VueLangue langue={langue} enCours={choisir.isPending} onReecrire={() => setConfirmer(true)}
        onChoisir={(l) => { if (l !== langue.langue || langue.source !== 'choix') envoyer(l, false); }} />
      <AlertDialog open={confirmer} onOpenChange={(o) => !choisir.isPending && setConfirmer(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('outreach.suivi.langue.confirmTitre', { count: langue.autres.length })}</AlertDialogTitle>
            <AlertDialogDescription>{t('outreach.suivi.langue.confirmTexte')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={choisir.isPending}>{t('outreach.suivi.langue.annuler')}</AlertDialogCancel>
            <AlertDialogAction disabled={choisir.isPending} onClick={(e) => { e.preventDefault(); if (langue.langue) envoyer(langue.langue, true); }}>
              {choisir.isPending && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
              {t('outreach.suivi.langue.confirmer')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
