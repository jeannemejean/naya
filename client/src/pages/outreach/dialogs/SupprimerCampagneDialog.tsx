// Confirmation de la suppression d'une campagne de prospection. Sa séquence et ses messages
// préparés partent toujours ; ses prospects sont ARCHIVÉS par défaut (rien d'effacé), ou
// supprimés avec leurs réponses si la case est cochée (sans retour). Décochée par défaut : une
// vraie campagne ne perd jamais son historique sur un clic de trop.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { useDeleteProspectionCampaign } from '../useOutreach';
import { messageSuppressionCampagne } from './suppression-messages';

interface Props {
  campagne: { id: number; name: string };
  /** Prospects rattachés à la campagne, archivés et prospects test compris. */
  nbProspects: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Appelé une fois la campagne supprimée. */
  onDone?: () => void;
}

export default function SupprimerCampagneDialog({ campagne, nbProspects, open, onOpenChange, onDone }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const suppression = useDeleteProspectionCampaign();
  const [avecProspects, setAvecProspects] = useState(false);
  useEffect(() => { if (open) setAvecProspects(false); }, [open]);

  const confirmer = (e: React.MouseEvent) => {
    e.preventDefault(); // le dialogue reste ouvert pendant la requête
    suppression.mutate({ id: campagne.id, supprimerProspects: avecProspects && nbProspects > 0 }, {
      onSuccess: (issue) => {
        const m = messageSuppressionCampagne(issue);
        toast({ title: t(m.cle, { count: m.count }), variant: m.erreur ? 'destructive' : undefined });
        if (issue.ok) { onOpenChange(false); onDone?.(); }
      },
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={(o) => !suppression.isPending && onOpenChange(o)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('outreach.suppressionCampagne.titre', { nom: campagne.name })}</AlertDialogTitle>
          <AlertDialogDescription className="space-y-2">
            <span className="block">{t('outreach.suppressionCampagne.description')}</span>
            {nbProspects > 0 && (
              <span className="block text-xs">
                {avecProspects
                  ? t('outreach.suppressionCampagne.sansRetour')
                  : t('outreach.suppressionCampagne.archives', { count: nbProspects })}
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {nbProspects > 0 && (
          <label className="flex items-start gap-2 text-sm text-foreground cursor-pointer">
            <Checkbox
              checked={avecProspects}
              onCheckedChange={(v) => setAvecProspects(v === true)}
              disabled={suppression.isPending}
              className="mt-0.5"
              data-testid="supprimer-prospects-campagne"
            />
            <span>{t('outreach.suppressionCampagne.case', { count: nbProspects })}</span>
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={suppression.isPending}>{t('outreach.suppressionCampagne.annuler')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirmer}
            disabled={suppression.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {suppression.isPending ? t('outreach.suppressionCampagne.enCours') : t('outreach.suppressionCampagne.confirmer')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
