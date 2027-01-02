// La page Projets : un tableau qui dit où en est chaque projet, et quoi faire.
// Spec : docs/superpowers/specs/2026-12-27-projets-et-strategie-design.md
import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { LigneProjet as Ligne, Tableau } from "@shared/strategie/vue";
import Sidebar from "@/components/sidebar";
import { GestionGroupesMarques } from "@/components/groupes/GroupesMarques";
import { PaysageSaison } from "@/components/cocon/PaysageSaison";
import { useAquarelle } from "@/lib/aquarelle";
import { cn } from "@/lib/utils";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, TITRE_PAGE } from "@/components/strategies/formes";
import { useToast } from "@/hooks/use-toast";
import { useProject } from "@/lib/project-context";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir, useTableau } from "@/lib/strategies";
import { jourLong, phraseTete } from "@/lib/strategies-textes";
import DialogueProjet from "./DialogueProjet";
import { DialoguePause, DialogueReprise, DialogueSuppression, useReprendre } from "./Dialogues";
import LigneProjet, { COLONNES } from "./LigneProjet";
import type { GesteProjet } from "./MenuProjet";

type Filtre = "tous" | "clients" | "perso";
type EnPause = Tableau["enPause"][number];
type Ouvert = { quoi: "nouveau" } | { quoi: "modifier" | "pause" | "supprimer"; projet: { id: number; nom: string } } | { quoi: "reprise"; projet: EnPause } | null;

function EnPauseEnBas({ projets, aujourdhui, onReprendre, occupe }: { projets: EnPause[]; aujourdhui: string; onReprendre: (p: EnPause) => void; occupe: boolean }) {
  const { t, i18n } = useTranslation();
  if (!projets.length) return null;
  return (
    <details className={`mt-5 px-[18px] md:px-6 ${CARTE}`}>
      <summary className="min-h-[44px] cursor-pointer py-3.5 font-semibold">{t("strategies.projets.enPause", { count: projets.length })}</summary>
      <ul className="pb-3">
        {projets.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
            <div className="min-w-0">
              <p className="font-semibold">{p.nom}</p>
              {p.depuis && <p className={`text-[14px] ${GRIS}`}>{t("strategies.projets.depuis", { jour: jourLong(i18n.language, aujourdhui, p.depuis) })}</p>}
            </div>
            <button type="button" className={BOUTON} disabled={occupe} aria-label={`${t("strategies.projets.reprendre")} : ${p.nom}`} onClick={() => onReprendre(p)}>{t("strategies.projets.reprendre")}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function TableauProjets() {
  const { t, i18n } = useTranslation();
  const [, navigate] = useLocation();
  const { setActiveProjectId } = useProject();
  const aquarelle = useAquarelle();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: tb, isError, isFetching, refetch } = useTableau(true);
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [ouvert, setOuvert] = useState<Ouvert>(null);
  const fermer = () => setOuvert(null);
  const reprendre = useReprendre();
  const principal = useMutation({
    mutationFn: (p: Ligne) => apiRequest("POST", `/api/projects/${p.id}/set-primary`, {}),
    onSuccess: (_r, p) => { rafraichir(qc); toast({ title: t("strategies.projets.principalFait", { nom: p.nom }) }); },
  });
  const geste = (g: GesteProjet, p: Ligne) => (g === "principal" ? principal.mutate(p) : setOuvert({ quoi: g, projet: { id: p.id, nom: p.nom } }));

  const avecClients = !!tb?.projets.some((p) => p.client) && tb.projets.some((p) => !p.client);
  const lignes = (tb?.projets ?? []).filter((p) => !avecClients || filtre === "tous" || p.client === (filtre === "clients"));
  const premiere = lignes.find((p) => p.etat?.besoin)?.id;
  const nouveau = <button type="button" className={tb && !tb.projets.length ? BOUTON_FORT : BOUTON} onClick={() => setOuvert({ quoi: "nouveau" })}>{t("strategies.projets.nouveau")}</button>;
  const boutonEnTete = (!tb || tb.projets.length > 0 || tb.enPause.length > 0) && nouveau;

  return (
    <div className={cn("relative", aquarelle ? "max-w-[1352px]" : "mx-auto max-w-[1080px]")}>
      <header className={cn("flex flex-wrap items-start justify-between gap-4", aquarelle ? "mb-5" : "mb-6")}>
        <div>
          <h1 className={aquarelle ? "font-accueil text-[46px] text-foreground" : TITRE_PAGE}>{t("strategies.projets.titre")}</h1>
          <p className={aquarelle ? "mt-1.5 min-h-[25px] text-[17px] font-medium" : `min-h-[24px] ${GRIS}`}>{tb ? phraseTete(t, i18n.language, tb) : ""}</p>
        </div>
        {!aquarelle && boutonEnTete}
      </header>

      {/* Sous le style, le bouton descend près des filtres : l'angle est au paysage. */}
      <div className={aquarelle ? "mb-6 flex min-h-[44px] flex-wrap items-center gap-x-6 gap-y-3" : "contents"}>
      {avecClients && (
        <div role="group" aria-label={t("strategies.projets.filtre.nom")} className={cn("flex flex-wrap gap-2", !aquarelle && "mb-4")}>
          {(["tous", "clients", "perso"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filtre === f} onClick={() => setFiltre(f)}
              className={`min-h-[44px] rounded-full border px-4 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${filtre === f ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-[var(--contour)] bg-card hover:bg-accent"}`}>
              {t(`strategies.projets.filtre.${f}`)}
            </button>
          ))}
        </div>
      )}
      {aquarelle && boutonEnTete}
      </div>

      {!tb ? (
        isError ? (
          <div role="alert" className={`${CARTE} flex flex-wrap items-center justify-between gap-4 p-6`}>
            <p>{t("strategies.projets.echec")}</p>
            <button type="button" className={BOUTON_FORT} disabled={isFetching} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button>
          </div>
        ) : (
          <div role="status" className={`${CARTE} divide-y divide-border`}>
            <span className="sr-only">{t("common.loading")}</span>
            {[0, 1, 2].map((i) => <div key={i} className="h-[120px] animate-pulse bg-muted/50 motion-reduce:animate-none" />)}
          </div>
        )
      ) : tb.projets.length === 0 ? (
        <div className={`${CARTE} p-6`}>
          {tb.enPause.length ? <p>{t("strategies.projets.tousEnPause")}</p> : (
            <>
              <h2 className="text-[18px] font-semibold">{t("strategies.projets.vide.titre")}</h2>
              <p className="mb-4 mt-1 max-w-[62ch]">{t("strategies.projets.vide.texte")}</p>
              {nouveau}
            </>
          )}
        </div>
      ) : (
        <div className="md:overflow-hidden md:rounded-carte md:border md:border-[color:var(--trait-carte)] md:bg-card md:[box-shadow:var(--ombre-carte)]">
          <div aria-hidden="true" className={`hidden border-b border-[color:var(--trait-tableau)] px-6 pb-2.5 pt-3.5 text-[14px] min-[1100px]:grid ${GRIS} ${COLONNES}`}>
            {(["projet", "resultat", "miseEnPlace", "maintenant"] as const).map((c) => <span key={c}>{t(`strategies.projets.colonnes.${c}`)}</span>)}
          </div>
          <ul className="space-y-3 md:space-y-0">
            {lignes.map((p) => <LigneProjet key={p.id} ligne={p} aujourdhui={tb.aujourdhui} premiere={p.id === premiere} onMenu={geste} />)}
          </ul>
          {!lignes.length && <p className="p-6">{t("strategies.projets.aucunFiltre")}</p>}
        </div>
      )}

      {tb && (
        <EnPauseEnBas projets={tb.enPause} aujourdhui={tb.aujourdhui} occupe={reprendre.isPending}
          onReprendre={(p) => (p.campagnes ? setOuvert({ quoi: "reprise", projet: p }) : reprendre.mutate({ projet: p, campagnes: false }))} />
      )}
      {tb && tb.projets.length + tb.enPause.length > 1 && <div className="mt-4"><GestionGroupesMarques lien projets={[...tb.projets, ...tb.enPause].map((p) => ({ id: p.id, name: p.nom, color: null }))} /></div>}

      {ouvert?.quoi === "nouveau" && <DialogueProjet projectId={null} onFermer={fermer} onFait={(id) => { fermer(); setActiveProjectId(id); navigate(`/projects/${id}`); }} />}
      {ouvert?.quoi === "modifier" && <DialogueProjet projectId={ouvert.projet.id} onFermer={fermer} onFait={fermer} />}
      {ouvert?.quoi === "pause" && <DialoguePause projet={ouvert.projet} onFermer={fermer} />}
      {ouvert?.quoi === "supprimer" && <DialogueSuppression projet={ouvert.projet} onFermer={fermer} />}
      {ouvert?.quoi === "reprise" && <DialogueReprise projet={ouvert.projet} onFermer={fermer} />}
    </div>
  );
}

export default function PageProjets({ onSearchClick }: { onSearchClick?: () => void }) {
  const aquarelle = useAquarelle();
  return (
    <div className="relative flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      {aquarelle ? (
        <div className="page-aquarelle">
          <PaysageSaison variante="discret" />
          <main className="relative px-6 pb-16 pt-10 text-[16px] leading-normal"><TableauProjets /></main>
        </div>
      ) : (
        <main className="min-w-0 flex-1 overflow-y-auto px-4 pb-16 pt-5 text-[16px] leading-normal sm:px-10 sm:pt-8"><TableauProjets /></main>
      )}
    </div>
  );
}
