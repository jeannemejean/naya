// Espace de travail d'une campagne — Sidebar + header (nom + retour) + Tabs à 4 sous-onglets
// (Séquence, Prospects, Aperçu, Résultats), chacun branché sur sa vraie vue (Tasks 5-10).
import { useState } from 'react';
import { Link } from 'wouter';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2, Pause, Play, Send, Users } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import EnvoiTestDialog from './dialogs/EnvoiTestDialog';
import { estLeadTest } from './mode-test';
import Sidebar from '@/components/sidebar';
import OngletsEspace from '@/components/navigation/OngletsEspace';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCampaign, useLeads, useUpdateCampaign } from './useOutreach';
import { channelMeta, campaignChannels } from './channels';
import SequenceTab from './SequenceTab';
import ProspectsTab from './ProspectsTab';
import PreviewTab from './PreviewTab';
import ResultsTab from './ResultsTab';
import ApprentissagePanel from './ApprentissagePanel';
import { ongletDepuisRecherche } from '@/lib/lien-tache';

const ONGLETS = ['sequence', 'prospects', 'preview', 'results'] as const;

interface CampaignWorkspaceProps {
  id: number;
  onSearchClick?: () => void;
}

export default function CampaignWorkspace({ id, onSearchClick }: CampaignWorkspaceProps) {
  const { data: campaign, isLoading } = useCampaign(id);
  const { data: leads } = useLeads();
  const { t } = useTranslation();
  const [testOpen, setTestOpen] = useState(false);
  const { toast } = useToast();
  const majCampagne = useUpdateCampaign(id);
  // Pause / reprise : une campagne en pause n'envoie rien et n'ouvre pas de salve.
  const basculerStatut = () => {
    const reprendre = campaign?.status !== 'active';
    majCampagne.mutate({ status: reprendre ? 'active' : 'paused' }, {
      onSuccess: () => toast({ title: t(reprendre ? 'outreach.statutCampagne.repriseOk' : 'outreach.statutCampagne.pauseOk') }),
      onError: () => toast({ title: t('outreach.statutCampagne.erreur'), variant: 'destructive' }),
    });
  };

  // Les prospects test (mode test) ne comptent pas : ils sont listés, badgés, mais hors statistiques.
  const prospectCount = (leads ?? []).filter(
    (lead: any) => lead.prospectionCampaignId === id && !lead.archivedAt && !estLeadTest(lead),
  ).length;

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <OngletsEspace />
        <header className="bg-white border-b border-border px-6 py-4 flex-shrink-0">
          <Link
            href="/outreach"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Prospection
          </Link>

          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-4 w-40" />
            </div>
          ) : !campaign ? (
            <p className="text-sm text-muted-foreground">
              Campagne introuvable.{' '}
              <Link href="/outreach" className="text-primary hover:underline">
                Retour à la prospection
              </Link>
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{campaign.name}</h1>
                <div className="flex gap-2 flex-shrink-0">
                  <Button size="sm" variant={campaign.status === 'active' ? 'outline' : 'default'} className="gap-1.5" disabled={majCampagne.isPending} onClick={basculerStatut}>
                    {majCampagne.isPending
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : campaign.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {t(campaign.status === 'active' ? 'outreach.statutCampagne.pause' : 'outreach.statutCampagne.reprendre')}
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setTestOpen(true)}>
                    <Send className="w-3.5 h-3.5" />
                    {t('outreach.modeTest.bouton')}
                  </Button>
                </div>
              </div>
              <EnvoiTestDialog campaignId={id} open={testOpen} onOpenChange={setTestOpen} />
              <div className="flex items-center gap-3 mt-1.5">
                <div className="flex items-center gap-1.5">
                  {campaignChannels(campaign.channel).map((c) => {
                    const meta = channelMeta(c);
                    const Icon = meta.Icon;
                    return (
                      <span
                        key={c}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${meta.chip}`}
                      >
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                    );
                  })}
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Users className="w-3.5 h-3.5" />
                  {prospectCount} prospect{prospectCount > 1 ? 's' : ''}
                </span>
              </div>
            </>
          )}
        </header>

        <div className="flex-1 overflow-hidden flex flex-col">
          {/* ?onglet=prospects : ouvert depuis la tâche « Valider les messages préparés par Naya ». */}
          <Tabs
            defaultValue={ongletDepuisRecherche(typeof window !== 'undefined' ? window.location.search : '', ONGLETS, 'sequence')}
            className="flex-1 overflow-hidden flex flex-col"
          >
            <div className="border-b border-border bg-white px-6 flex-shrink-0">
              <TabsList className="bg-transparent h-auto p-0 gap-1">
                <TabsTrigger
                  value="sequence"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Séquence
                </TabsTrigger>
                <TabsTrigger
                  value="prospects"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Prospects
                </TabsTrigger>
                <TabsTrigger
                  value="preview"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Aperçu
                </TabsTrigger>
                <TabsTrigger
                  value="results"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Résultats
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="sequence" className="flex-1 overflow-y-auto m-0">
              <SequenceTab campaignId={id} />
              <div className="px-6 pb-8 max-w-3xl">
                <ApprentissagePanel projectId={(campaign as any)?.projectId ?? null} />
              </div>
            </TabsContent>

            <TabsContent value="prospects" className="flex-1 overflow-y-auto m-0">
              <ProspectsTab campaignId={id} />
            </TabsContent>

            <TabsContent value="preview" className="flex-1 overflow-y-auto m-0">
              <PreviewTab campaignId={id} />
            </TabsContent>

            <TabsContent value="results" className="flex-1 overflow-y-auto m-0">
              <ResultsTab campaignId={id} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
