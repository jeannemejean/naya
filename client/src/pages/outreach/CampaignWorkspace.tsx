// Espace de travail d'une campagne — Sidebar + header (nom + retour) + bandeau « À toi de jouer »
// (visible quel que soit l'onglet) + 3 onglets : Prospects (par défaut, filtrés par état),
// Séquence, Résultats. L'Aperçu a disparu : le Suivi d'un prospect le remplace (spec 2026-12-14).
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2, MapPin, Pause, Play, Send, Trash2, Users } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import EnvoiTestDialog from './dialogs/EnvoiTestDialog';
import SupprimerCampagneDialog from './dialogs/SupprimerCampagneDialog';
import { estLeadTest } from './mode-test';
import Sidebar from '@/components/sidebar';
import OngletsEspace from '@/components/navigation/OngletsEspace';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCampaign, useLeads, useUpdateCampaign } from './useOutreach';
import { channelMeta, campaignChannels } from './channels';
import SequenceTab from './SequenceTab';
import ProspectsTab from './ProspectsTab';
import AToiDeJouer from './AToiDeJouer';
import { filtreDepuisRecherche, idsDepuisRecherche, type Filtre } from './filtres-prospects';
import ResultsTab from './ResultsTab';
import ApprentissagePanel from './ApprentissagePanel';
import { ongletDepuisRecherche } from '@/lib/lien-tache';
import { phraseJours } from '@shared/salons';
import { lienSalon, useSalons } from '@/pages/salon/api';

const ONGLETS = ['prospects', 'sequence', 'results'] as const;
type Onglet = (typeof ONGLETS)[number];

interface CampaignWorkspaceProps {
  id: number;
  onSearchClick?: () => void;
}

export default function CampaignWorkspace({ id, onSearchClick }: CampaignWorkspaceProps) {
  const { data: campaign, isLoading } = useCampaign(id);
  const { data: leads } = useLeads();
  const { t, i18n } = useTranslation();
  const salons = useSalons().filter((s) => s.campagnes.includes(id));
  const [testOpen, setTestOpen] = useState(false);
  const [suppressionOpen, setSuppressionOpen] = useState(false);
  const [, naviguer] = useLocation();
  const { toast } = useToast();
  const majCampagne = useUpdateCampaign(id);
  // Onglet, filtre et liste d'ids lus une fois dans l'URL (tâche du planning, accueil), puis tenus ici
  // pour que le bandeau puisse filtrer la liste. Un ancien lien ?onglet=preview retombe sur Prospects.
  const recherche = typeof window !== 'undefined' ? window.location.search : '';
  const [onglet, setOnglet] = useState<Onglet>(() => ongletDepuisRecherche(recherche, ONGLETS, 'prospects'));
  const [filtre, setFiltre] = useState<Filtre>(() => filtreDepuisRecherche(recherche));
  const [ids, setIds] = useState<number[] | undefined>(() => idsDepuisRecherche(recherche));
  const [ouvrirId, setOuvrirId] = useState<number | null>(null);
  const filtrer = (f: { filtre?: Filtre; ids?: number[] }) => {
    setFiltre(f.filtre ?? 'tous');
    setIds(f.ids);
    setOnglet('prospects');
  };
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
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <h1 className="min-w-0 text-2xl font-bold tracking-tight text-foreground">{campaign.name}</h1>
                <div className="flex flex-wrap gap-2 flex-shrink-0">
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
                  <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setSuppressionOpen(true)}>
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('outreach.suppressionCampagne.bouton')}
                  </Button>
                </div>
              </div>
              <EnvoiTestDialog campaignId={id} open={testOpen} onOpenChange={setTestOpen} />
              <SupprimerCampagneDialog
                campagne={{ id, name: campaign.name }}
                open={suppressionOpen}
                onOpenChange={setSuppressionOpen}
                onDone={() => naviguer('/outreach')}
              />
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
              {salons.map((s) => (
                <Link key={s.id} href={lienSalon(s.id)} className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-[15px] text-primary underline underline-offset-[3px] hover:text-[color:var(--salvia-texte)] sm:min-h-[36px]">
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                  {[s.nom, phraseJours(s.jours, i18n.language?.startsWith('en') ? 'en' : 'fr'), s.moment === 'a_valider' || s.moment === 'a_dater' ? t(`salons.campagne.${s.moment}`) : ''].filter(Boolean).join(' · ')}
                </Link>
              ))}
            </>
          )}
        </header>

        <div className="flex-1 overflow-hidden flex flex-col">
          <div className="px-6 pt-4 bg-background flex-shrink-0 empty:hidden">
            <AToiDeJouer
              campagneId={id}
              onFiltrer={filtrer}
              onOuvrirProspect={(leadId) => { setOnglet('prospects'); setOuvrirId(leadId); }}
            />
          </div>
          {/* ?onglet=prospects&filtre=a_valider : ouvert depuis la tâche « Valider les messages préparés par Naya ». */}
          <Tabs
            value={onglet}
            onValueChange={(v) => setOnglet(v as Onglet)}
            className="flex-1 overflow-hidden flex flex-col"
          >
            <div className="border-b border-border bg-white px-6 flex-shrink-0">
              <TabsList className="bg-transparent h-auto p-0 gap-1">
                <TabsTrigger
                  value="prospects"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Prospects
                </TabsTrigger>
                <TabsTrigger
                  value="sequence"
                  className="px-4 py-3 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary"
                >
                  Séquence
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
              <ProspectsTab
                campaignId={id}
                filtre={filtre}
                ids={ids}
                onFiltre={(f) => { setFiltre(f); setIds(undefined); }}
                ouvrirId={ouvrirId}
                onOuvert={() => setOuvrirId(null)}
              />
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
