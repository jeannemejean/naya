// Prospects sans campagne (spec 2026-12-14) : le Pipeline était le seul endroit où on les voyait.
// Liste repliée sur l'accueil, fiche au clic, et « Déplacer vers une campagne » (déplacement groupé
// existant, POST /api/leads/bulk-move).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import type { Lead } from '@shared/schema';
import { useBulkMoveLeads, useCampaigns, useLeads } from './useOutreach';
import LeadDetail from './LeadDetail';

export default function ProspectsSansCampagne({ nombre }: { nombre: number }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: leads = [] } = useLeads();
  const { data: campagnes = [] } = useCampaigns();
  const deplacer = useBulkMoveLeads();
  const [choisis, setChoisis] = useState<Set<number>>(new Set());
  const [ouvert, setOuvert] = useState<Lead | null>(null);
  if (nombre === 0) return null;
  const liste = leads.filter((l: any) => l.prospectionCampaignId == null && !l.archivedAt);
  const basculer = (id: number) => setChoisis((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <details className="rounded-lg border border-border bg-white px-4 py-2.5">
      <summary className="text-sm text-muted-foreground cursor-pointer select-none">
        {t('outreach.aToiDeJouer.sansCampagne', { count: nombre })}
      </summary>
      <div className="mt-3 space-y-2">
        {choisis.size > 0 && (
          <Select
            value=""
            disabled={deplacer.isPending}
            onValueChange={(v) => deplacer.mutate({ ids: Array.from(choisis), campaignId: Number(v) }, {
              onSuccess: (r) => { setChoisis(new Set()); toast({ title: t('outreach.sansCampagne.deplaces', { count: r.moved }) }); },
              onError: () => toast({ title: t('outreach.sansCampagne.erreur'), variant: 'destructive' }),
            })}
          >
            <SelectTrigger className="w-64 h-8 text-xs">
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1 shrink-0" />
              <SelectValue placeholder={t('outreach.sansCampagne.deplacer')} />
            </SelectTrigger>
            <SelectContent>
              {campagnes.map((c: any) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {liste.map((l) => (
          <div key={l.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
            <Checkbox checked={choisis.has(l.id)} onCheckedChange={() => basculer(l.id)} aria-label={l.name} />
            <button type="button" className="flex-1 min-w-0 text-left" onClick={() => setOuvert(l)}>
              <p className="text-sm font-medium text-foreground truncate">{l.name}</p>
              {l.company && <p className="text-xs text-muted-foreground truncate">{l.company}</p>}
            </button>
          </div>
        ))}
      </div>
      <LeadDetail lead={ouvert ? liste.find((l) => l.id === ouvert.id) ?? ouvert : null} open={!!ouvert} onOpenChange={(o) => !o && setOuvert(null)} />
    </details>
  );
}
