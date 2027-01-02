// La page d'une campagne (/outreach/campaigns/:id) : voir fil/CampagneDuFil.tsx.
import CampagneDuFil from './fil/CampagneDuFil';
import PageProspection from './fil/PageProspection';

export default function CampaignWorkspace({ id, onSearchClick }: { id: number; onSearchClick?: () => void }) {
  return <PageProspection onSearchClick={onSearchClick}><CampagneDuFil key={id} id={id} /></PageProspection>;
}
