// Cerveau (spec 2026-12-08) : marché et langue d'une campagne de prospection. La langue ouvre
// l'anglais aux posts de la marque qui servent cette campagne ; Naya les remplit depuis l'ICP.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useCampaign, useUpdateCampaign } from './useOutreach';

export function MarcheCampagne({ campaignId }: { campaignId: number }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: campagne } = useCampaign(campaignId);
  const maj = useUpdateCampaign(campaignId);
  const [marche, setMarche] = useState('');
  useEffect(() => { setMarche((campagne as any)?.marche ?? ''); }, [(campagne as any)?.marche]);
  const enregistrer = (patch: Record<string, string | null>) => maj.mutateAsync(patch)
    .then(() => toast({ title: t('cerveauMarche.enregistre') }))
    .catch(() => toast({ title: t('cerveauMarche.erreur'), variant: 'destructive' }));
  return (
    <div className="rounded-lg border border-naya-olive-18 p-4 space-y-3">
      <div>
        <p className="text-sm font-medium text-foreground">{t('cerveauMarche.titre')}</p>
        <p className="text-xs text-muted-foreground">{t('cerveauMarche.aide')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`marche-${campaignId}`} className="text-xs">{t('cerveauMarche.marche')}</Label>
          <Input id={`marche-${campaignId}`} value={marche} maxLength={2} className="h-8 text-sm uppercase"
            onChange={(e) => setMarche(e.target.value)}
            onBlur={() => { if (marche.trim().toUpperCase() !== ((campagne as any)?.marche ?? '')) enregistrer({ marche: marche.trim() || null }); }} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t('cerveauMarche.langue')}</Label>
          <Select value={(campagne as any)?.langue ?? 'fr'} onValueChange={(v) => enregistrer({ langue: v })}>
            <SelectTrigger className="h-8 text-sm" aria-label={t('cerveauMarche.langue')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="fr">{t('cerveauMarche.francais')}</SelectItem>
              <SelectItem value="en">{t('cerveauMarche.anglais')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
