// Page d'un projet, avec les stratégies : la stratégie en cours d'abord, puis ce qui sert moins souvent.
// Spec : docs/superpowers/specs/2026-12-27-projets-et-strategie-design.md, « Page d'un projet »
import { useEffect, useRef } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import PersonaCard from "@/components/accueil-retire/PersonaCard";
import SmartLinkCard from "@/components/liens/SmartLinkCard";
import CommentCaSePasse from "@/components/parcours/CommentCaSePasse";
import { GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ValidationClientCard from "@/components/validation/ValidationClientCard";
import { useAuth } from "@/hooks/useAuth";
import { useProject } from "@/lib/project-context";
import { ListeAppelsOffres } from "@/pages/appels-offres";
import { FondationsProjet } from "@/pages/fondations";
import { MesureProjet } from "@/pages/mesure";
import { VeilleProjet } from "@/pages/veille";
import BrandLinksPanel from "./BrandLinksPanel";
import ClientsDuProjet from "./ClientsDuProjet";
import ConnexionsClientPanel from "./ConnexionsClientPanel";
import ConversionsPanel from "./ConversionsPanel";
import { lienOnglet, ongletDe, ongletsDuProjet, type Onglet } from "./onglets";
import OptionAppelsOffres from "./OptionAppelsOffres";
import OptionWeekend from "./OptionWeekend";
import PreuvesPanel from "./PreuvesPanel";
import ProjectContextEditor from "./ProjectContextEditor";
import RapportsClientPanel from "./RapportsClientPanel";
import ReseauxProjetPanel from "./ReseauxProjetPanel";
import OngletStrategie from "./strategie/OngletStrategie";
import { useProjectDetail } from "./useProjectPage";

const PANNEAU = "mt-0 space-y-6";

export default function PageProjet({ id, onSearchClick }: { id: number; onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { activeProjectId, setActiveProjectId } = useProject();
  const { data: projet, isLoading, error, refetch } = useProjectDetail(id, false);
  const contexte = { estClient: projet?.projectKind === "client", strategies: true, appelsOffres: !!projet?.appelsOffres };
  const onglet = ongletDe(useSearch(), contexte);
  const partages = <><SmartLinkCard key={`lien-${id}`} projectId={id} nomProjet={projet?.name ?? ""} /><ValidationClientCard key={`validation-${id}`} projectId={id} /></>;

  // Le projet ouvert devient le projet actif : « Demander à Naya » parle de lui.
  useEffect(() => { if (projet && activeProjectId !== id) setActiveProjectId(id); }, [id, !!projet]); // eslint-disable-line react-hooks/exhaustive-deps

  // Au téléphone, les onglets défilent : celui qui est ouvert reste visible.
  const barre = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = barre.current, o = b?.querySelector<HTMLElement>('[data-state="active"]');
    if (b && o) b.scrollLeft = o.offsetLeft - (b.clientWidth - o.offsetWidth) / 2;
  }, [onglet, !!projet]);

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="min-w-0 flex-1 overflow-y-auto px-4 pb-16 pt-5 text-[16px] leading-normal sm:px-10 sm:pt-8">
        <div className="relative mx-auto max-w-[1080px]">
          {!projet ? (
            isLoading ? <p role="status" className={GRIS}>{t("common.loading")}</p> : (
              <>
                <h1 className="text-[18px] font-semibold">{t(/^404\b/.test(error?.message ?? "404") ? "projet.introuvable" : "strategies.page.echec")}</h1>
                <p className="flex flex-wrap gap-x-6">
                  {!/^404\b/.test(error?.message ?? "404") && <button type="button" className={LIEN} onClick={() => refetch()}>{t("strategies.projets.reessayer")}</button>}
                  <Link href="/projects" className={LIEN}>{t("projet.tousLesProjets")}</Link>
                </p>
              </>
            )
          ) : (
            <Tabs value={onglet} onValueChange={(o) => navigate(lienOnglet(id, o as Onglet), { replace: true })}>
              <h1 className={`${TITRE_PAGE} [overflow-wrap:anywhere]`}>{projet.name}</h1>
              {contexte.estClient && projet.clientName && projet.clientName !== projet.name && <p className={GRIS}>{t("strategies.page.pourClient", { nom: projet.clientName })}</p>}
              <div ref={barre} className="relative mb-6 mt-2 overflow-x-auto border-b border-[rgb(var(--naya-olive-rgb)/0.14)] [scrollbar-width:none]">
                <TabsList className="h-auto justify-start gap-1 rounded-none bg-transparent p-0">
                  {ongletsDuProjet(contexte).map((o) => (
                    <TabsTrigger key={o} value={o}
                      className="min-h-[44px] rounded-none border-b-[3px] border-transparent px-3.5 text-[15px] transition-colors focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground">
                      {t(`projet.onglets.${o}`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              <TabsContent value="strategie" className={PANNEAU}><OngletStrategie key={id} projet={projet} /></TabsContent>
              <TabsContent value="fondations" className={PANNEAU}>
                <ProjectContextEditor project={projet} strategyProfile={projet.strategyProfile} />
                <FondationsProjet key={id} projectId={id} />
                <PersonaCard key={`persona-${id}`} projectId={id} />
                <PreuvesPanel projectId={id} />
                <BrandLinksPanel projectId={id} />
                {!contexte.estClient && <ClientsDuProjet project={projet} />}
                {(user?.role === "owner" || contexte.appelsOffres) && <OptionAppelsOffres projectId={id} active={contexte.appelsOffres} />}
                <OptionWeekend key={`weekend-${id}`} projectId={id} />
              </TabsContent>
              <TabsContent value="veille" className={PANNEAU}><VeilleProjet key={id} projectId={id} /></TabsContent>
              <TabsContent value="mesure" className={PANNEAU}>
                <MesureProjet key={id} projectId={id} />
                <CommentCaSePasse key={`fil-${id}`} projectId={id} />
                <ConversionsPanel projectId={id} />
              </TabsContent>
              {contexte.estClient ? (
                <TabsContent value="client" className={PANNEAU}><ConnexionsClientPanel projectId={id} /><RapportsClientPanel projectId={id} />{partages}</TabsContent>
              ) : (
                <TabsContent value="reseaux" className={PANNEAU}><ReseauxProjetPanel key={id} projectId={id} nomProjet={projet.name} />{partages}</TabsContent>
              )}
              {contexte.appelsOffres && <TabsContent value="appels-offres" className={PANNEAU}><ListeAppelsOffres enOnglet /></TabsContent>}
            </Tabs>
          )}
        </div>
      </main>
    </div>
  );
}
