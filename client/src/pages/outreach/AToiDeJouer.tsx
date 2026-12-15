// Bandeau « À toi de jouer » (spec 2026-12-14 « prospection lisible ») : ce qui attend
// l'utilisatrice, une ligne par type d'action avec son bouton. Sur une campagne, il filtre la
// liste ou ouvre la salve ; sur l'accueil (sans campagne), il mène à la bonne campagne. Absent
// quand il n'y a rien à faire. Les chiffres viennent de GET /api/prospection/a-faire.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { useAFaire, useCampaign, useSalves, useSequence } from './useOutreach';
import { FenetreSalve, LigneSalve } from './SalvesPanel';
import { urlReponses } from './reponses-logique';
import type { LigneAFaire } from './a-faire-types';
import type { Filtre } from './filtres-prospects';

interface Props {
  campagneId?: number;
  onFiltrer?: (f: { filtre?: Filtre; ids?: number[] }) => void;
  onOuvrirProspect?: (id: number) => void;
}

export default function AToiDeJouer({ campagneId, onFiltrer, onOuvrirProspect }: Props) {
  const { t } = useTranslation();
  const [, naviguer] = useLocation();
  const { data } = useAFaire(campagneId);
  const [salvePour, setSalvePour] = useState<LigneAFaire | null>(null);
  const lignes = data?.lignes ?? [];
  const salves = data?.salvesEnCours ?? [];
  if (lignes.length === 0 && salves.length === 0) return null;

  const agir = (l: LigneAFaire) => {
    if (l.type === 'prets_pour_salve') return setSalvePour(l);
    if (l.type === 'reponses_a_traiter') {
      if (campagneId && l.nombre === 1 && onOuvrirProspect) return onOuvrirProspect(l.prospectIds[0]);
      return naviguer(urlReponses({ campagne: l.campagneId }));
    }
    if (campagneId && onFiltrer) {
      return onFiltrer(l.type === 'a_valider' || l.type === 'a_preparer' ? { filtre: l.type } : { ids: l.prospectIds });
    }
    const suite = l.type === 'a_valider' || l.type === 'a_preparer' ? `filtre=${l.type}` : `ids=${l.prospectIds.join(',')}`;
    naviguer(`/outreach/campaigns/${l.campagneId}?onglet=prospects&${suite}`);
  };

  return (
    <section className="rounded-xl border border-naya-mauve/40 bg-naya-mauve/5 p-4 space-y-2">
      {lignes.length > 0 && (
        <>
          <h3 className="text-sm font-semibold text-foreground">
            {t('outreach.aToiDeJouer.titre')} ({lignes.reduce((n, l) => n + l.nombre, 0)})
          </h3>
          <ul className="space-y-1.5">
            {lignes.map((l) => (
              <li key={`${l.type}-${l.campagneId}`} className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">
                  {!campagneId && <span className="text-muted-foreground">{l.campagneNom} · </span>}
                  {t(`outreach.aToiDeJouer.lignes.${l.type}`, { count: l.nombre })}
                </span>
                <Button size="sm" variant={l.type === 'prets_pour_salve' ? 'default' : 'outline'} className="h-7 text-xs flex-shrink-0" onClick={() => agir(l)}>
                  {t(`outreach.aToiDeJouer.boutons.${l.type}`)}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {campagneId
        ? <SalvesDeLaCampagne campagneId={campagneId} />
        : salves.map((s) => (
          <p key={s.salveId} className="text-xs text-muted-foreground">
            {t('outreach.aToiDeJouer.salveEnCours', {
              campagne: s.campagneNom, count: s.enAttente, parJour: s.parJour,
            })}
          </p>
        ))}

      {salvePour && (
        <FenetreSalveCampagne ligne={salvePour} onFermer={() => setSalvePour(null)} />
      )}
    </section>
  );
}

/** Salves encore en cours de la campagne, avec Arrêter (ligne existante). */
function SalvesDeLaCampagne({ campagneId }: { campagneId: number }) {
  const { data: salves = [] } = useSalves(campagneId);
  const enCours = salves.filter((s) => s.enAttente > 0);
  if (enCours.length === 0) return null;
  return <ul className="space-y-2 pt-1">{enCours.map((s) => <LigneSalve key={s.id} salve={s} campaignId={campagneId} />)}</ul>;
}

/** Le formulaire de salve existant (confirmé avant tout envoi), sur les prospects prêts de la ligne. */
function FenetreSalveCampagne({ ligne, onFermer }: { ligne: LigneAFaire; onFermer: () => void }) {
  const { data: campagne } = useCampaign(ligne.campagneId);
  const { data: etapes = [] } = useSequence(ligne.campagneId);
  return (
    <FenetreSalve
      ouvert
      onOuvertChange={(o) => { if (!o) onFermer(); }}
      campaignId={ligne.campagneId}
      prets={ligne.nombre}
      hasSequence={etapes.length > 0}
      campagneActive={campagne?.status === 'active'}
      onLancee={onFermer}
    />
  );
}
