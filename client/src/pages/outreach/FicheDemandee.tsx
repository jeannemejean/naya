// Un lien « Voir sa fiche » venu d'un autre écran (Communauté, accueil) : /outreach?lead=12 ouvre la
// fiche du prospect, qu'il ait une campagne ou non. La fermer rend une adresse propre.
import { useTranslation } from 'react-i18next';
import { useLocation, useSearch } from 'wouter';
import { prospectDepuisRecherche } from '@/lib/lien-tache';
import { useLeads } from './useOutreach';
import LeadDetail from './LeadDetail';

export default function FicheDemandee() {
  const id = prospectDepuisRecherche(useSearch());
  return id == null ? null : <Fiche id={id} />;
}

function Fiche({ id }: { id: number }) {
  const { t } = useTranslation();
  const [, naviguer] = useLocation();
  const { data: leads, isFetching } = useLeads();
  const lead = leads?.find((l) => l.id === id);
  if (!lead) {
    // Liste encore en lecture (prospect tout juste ajouté) : on attend avant de dire qu'il n'y est plus.
    if (!leads || isFetching) return null;
    return <p role="status" className="mx-6 mt-4 rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground">{t('outreach.ficheIntrouvable')}</p>;
  }
  return <LeadDetail lead={lead} open onOpenChange={(o) => { if (!o) naviguer('/outreach', { replace: true }); }} />;
}
