// En tête du « Suivi » d'un prospect : ce que Naya lui prépare après une signature ou une séquence sans réponse.
import type { Lead } from '@shared/schema';
import { CarteAccueil } from './CarteAccueil';
import { CarteSuite, CarteTacheSuite } from './CarteSuite';
import { useSuitesProspect } from './useSuites';

/** `decider` : proposer une suite à une séquence sans réponse. Faux pour qui n'a jamais rien reçu : se taire n'est pas un refus. */
export function SuitesProspect({ lead, decider = true }: { lead: Lead; decider?: boolean }) {
  const s = useSuitesProspect(lead.id, lead.stage === 'signed');
  if (!s) return null;
  return (
    <>
      {s.accueil && <CarteAccueil key={s.accueil.propositionId} accueil={s.accueil} />}
      {decider && s.suite && <CarteSuite lead={lead} suite={s.suite} />}
      {s.tache && <CarteTacheSuite key={s.tache.id} lead={lead} tache={s.tache} />}
    </>
  );
}
