// Prospects sans campagne : le seul endroit où on les voit. Repliés sur l'accueil ; on ouvre la fiche,
// ou on en met plusieurs dans une campagne (POST /api/leads/bulk-move).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CARTE, CHAMP, GRIS } from '@/components/strategies/formes';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import FicheDuFil from './fil/FicheDuFil';
import { LIGNE } from './fil/Groupe';
import { useBulkMoveLeads, useCampaigns, useLeads } from './useOutreach';

export default function ProspectsSansCampagne() {
  const { t } = useTranslation();
  const { data: fiches = [] } = useLeads();
  const { data: campagnes = [] } = useCampaigns();
  const deplacer = useBulkMoveLeads();
  const [choisis, setChoisis] = useState<Set<number>>(new Set());
  const [ouvert, setOuvert] = useState<number | null>(null);
  const liste = fiches.filter((l) => l.prospectionCampaignId == null && !l.archivedAt);
  if (!liste.length) return null;
  const ids = liste.filter((l) => choisis.has(l.id)).map((l) => l.id);
  const basculer = (id: number) => setChoisis((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });

  return (
    <details className={cn(CARTE, 'mt-5 px-5 sm:px-6')}>
      <summary className="min-h-[44px] cursor-pointer py-3.5 font-semibold">{t('prospectionFil.accueil.sansCampagne', { count: liste.length })}</summary>
      {ids.length > 0 && campagnes.length > 0 && (
        <select className={cn(CHAMP, 'mb-3 w-auto max-w-full')} value="" disabled={deplacer.isPending} aria-label={t('outreach.sansCampagne.deplacer')}
          onChange={(e) => deplacer.mutate({ ids, campaignId: Number(e.target.value) }, {
            onSuccess: (r) => { setChoisis(new Set()); toast({ title: t('outreach.sansCampagne.deplaces', { count: r.moved }) }); },
          })}>
          <option value="">{t('outreach.sansCampagne.deplacer')}</option>
          {campagnes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      <ul className="pb-3">
        {liste.map((l) => (
          <li key={l.id} className={cn(LIGNE, 'flex items-center gap-3')}>
            <input type="checkbox" aria-label={l.name} className="h-5 w-5 shrink-0 accent-[var(--primary)]" checked={choisis.has(l.id)} onChange={() => basculer(l.id)} />
            <button type="button" className="min-h-[44px] min-w-0 flex-1 rounded-sm text-left hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setOuvert(l.id)}>
              <span className="font-semibold">{l.name}</span>{l.company && <span className={GRIS}> · {l.company}</span>}
            </button>
          </li>
        ))}
      </ul>
      <FicheDuFil id={ouvert} onFermer={() => setOuvert(null)} />
    </details>
  );
}
