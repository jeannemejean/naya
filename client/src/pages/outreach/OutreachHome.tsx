// Accueil de la prospection : les campagnes, ou les réponses. Les réponses gardent une boîte pleine
// hauteur (liste et conversation côte à côte) ; les campagnes se lisent comme une page.
import { useSearch } from 'wouter';
import { useTranslation } from 'react-i18next';
import Sidebar from '@/components/sidebar';
import OngletsEspace from '@/components/navigation/OngletsEspace';
import { TITRE_PAGE } from '@/components/strategies/formes';
import { ongletDepuisRecherche } from '@/lib/lien-tache';
import ProspectionAccessBar from './dialogs/ProspectionAccessBar';
import FicheDemandee from './FicheDemandee';
import ListeCampagnes from './fil/ListeCampagnes';
import PageProspection, { OngletsProspection } from './fil/PageProspection';
import ReponsesTab from './ReponsesTab';
import { useProspectionStatus } from './useOutreach';

export default function OutreachHome({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const { data: statut } = useProspectionStatus();
  // Un ancien lien ?onglet=pipeline retombe sur les campagnes.
  const onglet = ongletDepuisRecherche(useSearch(), ['campaigns', 'reponses'] as const, 'campaigns');
  if (onglet === 'campaigns') {
    return <PageProspection onSearchClick={onSearchClick}><ProspectionAccessBar status={statut} /><FicheDemandee /><ListeCampagnes /></PageProspection>;
  }
  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <OngletsEspace />
        <header className="shrink-0 border-b border-border px-4 sm:px-6">
          <h1 className={TITRE_PAGE}>{t('outreach.title')}</h1>
          <OngletsProspection actif="reponses" />
        </header>
        <div className="flex min-h-0 flex-1 flex-col"><ReponsesTab /></div>
      </div>
    </div>
  );
}
