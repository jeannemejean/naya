import { Redirect, Switch, Route, useLocation } from "wouter";
import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ProjectProvider } from "@/lib/project-context";
import { useAuth } from "@/hooks/useAuth";
import { useLanguageSync } from "@/hooks/useLanguageSync";
import { useGlobalSearch } from "@/hooks/useGlobalSearch";
import GlobalSearch from "@/components/global-search";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import Entrer from "@/pages/entrer";
import Privacy from "@/pages/privacy";
import RapportPublic from "@/pages/rapport-public";
import PortailValidation from "@/pages/validation-portail";
import Terms from "@/pages/terms";
import MentionsLegales from "@/pages/mentions-legales";
import DataDeletion from "@/pages/data-deletion";
import Paywall from "@/pages/paywall";
import Welcome from "@/pages/welcome";
import Aujourdhui from "@/pages/aujourdhui";
import NayaCompanion from "@/components/NayaCompanion";
import CarteResultat from "@/components/equipe/CarteResultat";
import { ErrorBoundary, oublierLecturesRatees } from "@/components/ErrorBoundary";
import NouvelleVersionBanner from "@/components/NouvelleVersionBanner";
import { AmbianceSaison } from "@/components/AmbianceSaison";
import { useAccueilV2Actif } from "@/lib/accueil";
import { accorderAquarelle, useAquarelle } from "@/lib/aquarelle";
import { useStrategiesActif } from "@/lib/strategies";
import RedirectionOnglet, { RedirectionAppelsOffres } from "@/pages/project/RedirectionOnglet";

// Écran de chargement neutre — affiché tant que l'auth se résout (jamais Landing ni 404).
function LoadingScreen({ label = "Naya" }: { label?: string }) {
  return (
    <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: 'var(--background)' }}>
      <span style={{ fontFamily: 'var(--police-texte)', fontSize: '1.5rem', color: 'var(--muted-foreground)', letterSpacing: '0.02em', animation: 'fade-in 0.3s ease both' }}>
        {label}
      </span>
    </div>
  );
}

// Lazy-loaded pages (chargées à la demande)
const ContentCalendar = lazy(() => import("@/pages/content-calendar"));
const Bilan = lazy(() => import("@/pages/bilan"));
const ReadingHub = lazy(() => import("@/pages/reading-hub"));
const Outreach = lazy(() => import("@/pages/outreach"));
const Analytics = lazy(() => import("@/pages/analytics"));
const Strategy = lazy(() => import("@/pages/strategy"));
const Onboarding = lazy(() => import("@/pages/onboarding"));
const Projects = lazy(() => import("@/pages/projects"));
const PageProjets = lazy(() => import("@/pages/projets"));
const Settings = lazy(() => import("@/pages/settings"));
const Savoir = lazy(() => import("@/pages/savoir"));
const AdminProfilsVeille = lazy(() => import("@/pages/admin-profils-veille"));
const Veille = lazy(() => import("@/pages/veille"));
const Fondations = lazy(() => import("@/pages/fondations"));
const Mesure = lazy(() => import("@/pages/mesure"));
const Planning = lazy(() => import("@/pages/planning"));
const Semaine = lazy(() => import("@/pages/semaine"));
const Campaigns = lazy(() => import("@/pages/campaigns"));
const Atelier = lazy(() => import("@/pages/atelier/AtelierPage"));
const RelaisPage = lazy(() => import("@/pages/relais/RelaisPage"));
const RevueEngagement = lazy(() => import("@/pages/engagement/RevuePage"));
const ArticlePage = lazy(() => import("@/pages/articles/ArticlePage"));
const CampaignWorkspace = lazy(() => import("@/pages/outreach/CampaignWorkspace"));
const ProjectPage = lazy(() => import("@/pages/project/ProjectPage"));
const AppelsOffres = lazy(() => import("@/pages/appels-offres"));
const ViePerso = lazy(() => import("@/pages/vie-perso"));
const DeposerPage = lazy(() => import("@/pages/deposer/DeposerPage"));
const Communaute = lazy(() => import("@/pages/communaute/CommunautePage"));
const SalonPage = lazy(() => import("@/pages/salon/SalonPage"));
const Edito = lazy(() => import("@/pages/edito/EditoPage"));

// Accueil v2 : le nouveau look, posé sur <html> pour une utilisatrice sous interrupteur.
function ClasseThemeV2() {
 const v2 = useAccueilV2Actif();
 useEffect(() => {
 document.documentElement.classList.toggle("theme-v2", v2);
 return () => document.documentElement.classList.remove("theme-v2");
 }, [v2]);
 return null;
}

/** Hors de la zone connectée : elle doit aussi RETIRER la classe à l'écran d'entrée. */
function ClasseAquarelle() {
 const visible = useAquarelle();
 const { isLoading, isAuthenticated } = useAuth();
 useLayoutEffect(() => {
 accorderAquarelle({ enCours: isLoading, connecte: isAuthenticated, visible }, document.documentElement.classList);
 }, [visible, isLoading, isAuthenticated]);
 return null;
}

/** Sous interrupteur, le tableau des projets remplace l'ancienne grille. */
function EcranProjets(p: { onSearchClick?: () => void }) {
 return useStrategiesActif() ? <PageProjets {...p} /> : <Projects {...p} />;
}

function Router() {
 const { isAuthenticated, isLoading, hasAccess } = useAuth();
 const qc = useQueryClient();
 const { isOpen, setIsOpen, openSearch } = useGlobalSearch();
 const strategies = useStrategiesActif();

 // Prefetch brand-dna as soon as auth confirms — avoids spinner on first dashboard visit
 useEffect(() => {
 if (isAuthenticated) {
 qc.prefetchQuery({ queryKey: ["/api/brand-dna"] });
 qc.prefetchQuery({ queryKey: ["/api/projects?limit=200"] });
 }
 }, [isAuthenticated, qc]);
 // Bouton flottant Naya sur toutes les pages authentifiées, accueil « Aujourd'hui » compris
 // Rapport client (lien public) : page autonome, rien de Naya autour — ni à l'écran ni au PDF.
 const [location] = useLocation();
 const pagePublique = location.startsWith("/rapport/") || location.startsWith("/v/");
 const showFloatingCompanion = isAuthenticated && hasAccess && !pagePublique;

 const oublierErreurs = () => oublierLecturesRatees(qc);

 return (
 <>
 {/* Une page en panne n'emporte qu'elle : en changer (menu, retour du navigateur) suffit à repartir. */}
 <ErrorBoundary cle={location} surChangement={oublierErreurs}>
 <Suspense fallback={<LoadingScreen />}>
 <Switch>
 <Route path="/privacy" component={Privacy} />
 <Route path="/rapport/:jeton" component={RapportPublic} />
 <Route path="/v/:token" component={PortailValidation} />
 <Route path="/terms" component={Terms} />
 <Route path="/mentions-legales" component={MentionsLegales} />
 <Route path="/data-deletion" component={DataDeletion} />
 {isLoading ? (
 <Route><LoadingScreen label="Naya prépare ton espace…" /></Route>
 ) : !isAuthenticated ? (
 <>
 <Route path="/entrer" component={Entrer} />
 <Route component={Landing} />
 </>
 ) : !hasAccess ? (
 <>
 <Route path="/welcome" component={Welcome} />
 <Route component={Paywall} />
 </>
 ) : (
 <>
 <Route path="/">
 {() => <Aujourdhui onSearchClick={openSearch} />}
 </Route>
 <Route path="/entrer"><Redirect to="/" replace /></Route>
 <Route path="/onboarding" component={Onboarding} />
 <Route path="/content-calendar">
 {() => <ContentCalendar onSearchClick={openSearch} />}
 </Route>
 <Route path="/reading-hub">
 {() => <ReadingHub onSearchClick={openSearch} />}
 </Route>
 <Route path="/outreach">
 {() => <Outreach onSearchClick={openSearch} />}
 </Route>
 <Route path="/outreach/campaigns/:id">
 {(params) => <CampaignWorkspace id={Number(params.id)} onSearchClick={openSearch} />}
 </Route>
 <Route path="/analytics">
 {() => <Analytics onSearchClick={openSearch} />}
 </Route>
 <Route path="/strategy">
 {() => (strategies ? <RedirectionOnglet onglet="strategie" /> : <Strategy onSearchClick={openSearch} />)}
 </Route>
 <Route path="/projects">
 {() => <EcranProjets onSearchClick={openSearch} />}
 </Route>
 <Route path="/projects/:id">
 {(p) => <ProjectPage id={Number(p.id)} onSearchClick={openSearch} />}
 </Route>
 <Route path="/bilan">
 {() => <Bilan onSearchClick={openSearch} />}
 </Route>
 <Route path="/settings">
 {() => <Settings onSearchClick={openSearch} />}
 </Route>
 <Route path="/veille">
 {() => <Veille onSearchClick={openSearch} />}
 </Route>
 <Route path="/fondations">
 {() => <Fondations onSearchClick={openSearch} />}
 </Route>
 <Route path="/mesure">
 {() => <Mesure onSearchClick={openSearch} />}
 </Route>
 <Route path="/savoir">
 {() => <Savoir onSearchClick={openSearch} />}
 </Route>
 <Route path="/admin/profils-veille">
 {() => <AdminProfilsVeille onSearchClick={openSearch} />}
 </Route>
 <Route path="/semaine">
 {() => <Semaine onSearchClick={openSearch} />}
 </Route>
 <Route path="/planning">
 {() => <Planning onSearchClick={openSearch} />}
 </Route>
 <Route path="/campaigns">
 {() => <Campaigns onSearchClick={openSearch} />}
 </Route>
 <Route path="/atelier">
 {() => <Atelier onSearchClick={openSearch} />}
 </Route>
 <Route path="/relais/:id">
 {(params) => <RelaisPage id={Number(params.id)} onSearchClick={openSearch} />}
 </Route>
 <Route path="/engagement/revue">
 {() => <RevueEngagement onSearchClick={openSearch} />}
 </Route>
 <Route path="/article/:id">
 {(params) => <ArticlePage id={Number(params.id)} onSearchClick={openSearch} />}
 </Route>
 <Route path="/appels-offres">
 {() => (strategies ? <RedirectionAppelsOffres /> : <AppelsOffres onSearchClick={openSearch} />)}
 </Route>
 <Route path="/deposer">
 {() => <DeposerPage onSearchClick={openSearch} />}
 </Route>
 <Route path="/vie-perso">
 {() => <ViePerso onSearchClick={openSearch} />}
 </Route>
 <Route path="/communaute">
 {() => <Communaute onSearchClick={openSearch} />}
 </Route>
 <Route path="/salons/:id">
 {(params) => <SalonPage key={params.id} id={Number(params.id)} onSearchClick={openSearch} />}
 </Route>
 <Route path="/edito/:jour?">
 {(params) => <Edito jour={params.jour} onSearchClick={openSearch} />}
 </Route>
 </>
 )}
 <Route component={NotFound} />
 </Switch>
 </Suspense>
 </ErrorBoundary>
 
 {/* Global Search - only when authenticated */}
 {isAuthenticated && !pagePublique && (
 <ErrorBoundary repli={null} cle={location} surChangement={oublierErreurs}>
 <GlobalSearch open={isOpen} onOpenChange={setIsOpen} />
 </ErrorBoundary>
 )}

 {/* Companion IA — bouton flottant, sur toutes les pages authentifiées (accueil compris) */}
 {showFloatingCompanion && (
 <ErrorBoundary repli={null} cle={location} surChangement={oublierErreurs}>
 <NayaCompanion />
 </ErrorBoundary>
 )}
 {isAuthenticated && hasAccess && !pagePublique && (
 <ErrorBoundary repli={null} cle={location} surChangement={oublierErreurs}>
 <CarteResultat />
 </ErrorBoundary>
 )}
 {isAuthenticated && hasAccess && !pagePublique && <ClasseThemeV2 />}
 </>
 );
}

/** La bannière de nouvelle version, partout sauf sur la page publique d'un rapport client. */
function BanniereHorsRapport() {
 const [location] = useLocation();
 return location.startsWith("/rapport/") || location.startsWith("/v/") ? null : <NouvelleVersionBanner />;
}

function LanguageGate({ children }: { children: React.ReactNode }) {
 useLanguageSync();
 return <>{children}</>;
}

function App() {
 return (
 <QueryClientProvider client={queryClient}>
 {/* Dernier filet, AU-DESSUS de tout ce qui lit le serveur : une erreur hors de lui (projet actif,
     saison, compte) vidait la page, sans un mot. */}
 <ErrorBoundary>
 <ThemeProvider>
 <ProjectProvider>
 <TooltipProvider>
 <Toaster />
 <AmbianceSaison />
 <ClasseAquarelle />
 <LanguageGate>
 <Router />
 <BanniereHorsRapport />
 </LanguageGate>
 </TooltipProvider>
 </ProjectProvider>
 </ThemeProvider>
 </ErrorBoundary>
 </QueryClientProvider>
 );
}

export default App;
