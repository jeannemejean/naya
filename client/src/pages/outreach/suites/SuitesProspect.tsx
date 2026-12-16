// En tête du « Suivi » d'un prospect : ce que Naya lui prépare après une signature ou une séquence sans réponse.
import type { Lead } from '@shared/schema';
import { CarteAccueil } from './CarteAccueil';
import { CarteSuite, CarteTacheSuite } from './CarteSuite';
import { useSuitesProspect } from './useSuites';

export function SuitesProspect({ lead }: { lead: Lead }) {
  const s = useSuitesProspect(lead.id, lead.stage === 'signed');
  if (!s) return null;
  return (
    <>
      {s.accueil && <CarteAccueil key={s.accueil.propositionId} accueil={s.accueil} />}
      {s.suite && <CarteSuite lead={lead} suite={s.suite} />}
      {s.tache && <CarteTacheSuite key={s.tache.id} lead={lead} tache={s.tache} />}
    </>
  );
}
