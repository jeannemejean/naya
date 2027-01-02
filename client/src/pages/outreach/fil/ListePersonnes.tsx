// Une liste de personnes : les premières, le reste à la demande. « Choisir plusieurs personnes » reste
// discret : il sert à ranger (autre campagne, suppression), pas à faire avancer.
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { PersonneFil } from "@shared/fil-prospection";
import { BOUTON, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import SupprimerProspectsDialog from "../dialogs/SupprimerProspectsDialog";
import { useBulkMoveLeads, useCampaigns } from "../useOutreach";
import { LIGNE, Personne } from "./Groupe";

export default function ListePersonnes({ personnes, campagneId, max = 20, plusieurs = true, onOuvrir, geste }: {
  personnes: PersonneFil[]; campagneId: number; max?: number; plusieurs?: boolean;
  onOuvrir: (id: number) => void; geste?: (p: PersonneFil) => ReactNode;
}) {
  const { t } = useTranslation();
  const { data: campagnes = [] } = useCampaigns();
  const deplacer = useBulkMoveLeads();
  const [toutes, setToutes] = useState(false);
  const [choix, setChoix] = useState<Set<number> | null>(null);
  const [suppression, setSuppression] = useState(false);
  const visibles = toutes || choix ? personnes : personnes.slice(0, max);
  const reste = personnes.length - visibles.length;
  // Une personne partie de la liste entre-temps (une réponse est arrivée) n'est plus choisie.
  const choisies = choix ? personnes.filter((p) => choix.has(p.id)).map((p) => p.id) : [];
  const basculer = (id: number) => setChoix((c) => { const n = new Set(c); if (!n.delete(id)) n.add(id); return n; });
  const autres = campagnes.filter((c: any) => c.id !== campagneId);

  return (
    <>
      {choix && (
        <div className="mb-3 flex flex-wrap items-center gap-2.5 border-t border-border pt-3">
          <p role="status" className="mr-2 font-semibold">{t("prospectionFil.plusieurs.choisies", { count: choisies.length })}</p>
          <button type="button" className={cn(LIEN, "px-1")} onClick={() => setChoix(new Set(personnes.map((p) => p.id)))}>{t("prospectionFil.plusieurs.tout")}</button>
          {autres.length > 0 && (
            <select className={cn(CHAMP, "w-auto max-w-full")} value="" disabled={!choisies.length || deplacer.isPending} aria-label={t("prospectionFil.plusieurs.deplacer")}
              onChange={(e) => deplacer.mutate({ ids: choisies, campaignId: Number(e.target.value) }, {
                onSuccess: (r) => { setChoix(null); toast({ title: t("prospectionFil.plusieurs.deplacees", { count: r.moved }) }); },
              })}>
              <option value="">{t("prospectionFil.plusieurs.deplacer")}</option>
              {autres.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <button type="button" className={BOUTON} disabled={!choisies.length} onClick={() => setSuppression(true)}>{t("prospectionFil.plusieurs.supprimer")}</button>
          <button type="button" className={cn(LIEN, "px-1")} onClick={() => setChoix(null)}>{t("prospectionFil.plusieurs.fermer")}</button>
        </div>
      )}
      <ul>
        {visibles.map((p) => choix ? (
          <li key={p.id} className={LIGNE}>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--primary)]" checked={choix.has(p.id)} onChange={() => basculer(p.id)} />
              <span><span className="font-semibold">{p.nom}</span>{p.entreprise && <span className={GRIS}> · {p.entreprise}</span>}</span>
            </label>
          </li>
        ) : <Personne key={p.id} p={p} onOuvrir={onOuvrir} geste={geste?.(p)} />)}
      </ul>
      {((reste > 0) || (plusieurs && !choix && personnes.length > 1)) && (
        <div className="flex flex-wrap items-center justify-between gap-x-5 border-t border-border pt-1">
          {reste > 0 ? <button type="button" className={LIEN} onClick={() => setToutes(true)}>{t("prospectionFil.campagne.voirAutres", { count: reste })}</button> : <span />}
          {plusieurs && !choix && <button type="button" className={cn(LIEN, "text-muted-foreground")} onClick={() => setChoix(new Set())}>{t("prospectionFil.plusieurs.ouvrir")}</button>}
        </div>
      )}
      <SupprimerProspectsDialog ids={choisies} open={suppression} onOpenChange={setSuppression} onDone={() => setChoix(null)} />
    </>
  );
}
