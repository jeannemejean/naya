// Atelier v2 (spec 2026-12-06-atelier-board) : la semaine sur un seul écran — quatre chiffres
// expliqués, le board par étape, et à droite ce qui marche, ce que Naya a retenu, tes envies.
// Clic sur une carte : l'éditeur actuel s'ouvre sur le côté, toutes ses fonctions intactes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import type { PropositionVue } from "@shared/agent";
import { boardDeLaSemaine, chiffresDuBoard, deplacerCarte, depotVers, ordreDuBoard, type ColonneBoard, type PostBoard } from "@shared/atelier-board";
import { lundiDe, plusJours } from "@shared/atelier";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import CeQueNayaARetenu from "@/components/regles/CeQueNayaARetenu";
import CarteRetenir from "@/components/regles/CarteRetenir";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { choisirRemplacement, cleAtelier, devalider, marquerPublie, valider, type DonneesAtelier, type PostAtelier } from "../api";
import { aujourdhuiParis, lundiDuPost, postSuivant, semaineDepuisRecherche, postDepuisRecherche } from "../navigation";
import { useRedactionAuto } from "../useRedactionAuto";
import EditeurPost from "../EditeurPost";
import { motsPublie } from "../publie-a-la-main";
import { Board } from "./Board";
import { executerDepot } from "./depot";
import { SansDate } from "./SansDate";
import { CeQuiMarche } from "./CeQuiMarche";
import { useChiffresLinkedin } from "@/lib/atelier-v2";
import { TesEnvies } from "./TesEnvies";
import { Tuiles, type Tuile } from "./Tuiles";
import { phraseSemaine } from "./phrase";
import { SemaineEnUnCoupDOeil } from "./SemaineEnUnCoupDOeil";
import { NayaVoitVenir } from "@/components/parcours/NayaVoitVenir";
import { useParcours } from "@/components/parcours/useParcours";
import { tacheVideoACocher } from "./video";

const versBoard = (p: PostAtelier, enRedaction: Set<number>): PostBoard => ({
  id: p.id, titre: p.title || p.consigne || "", platform: p.platform, postFormat: p.postFormat, scheduledFor: p.scheduledFor,
  projectId: p.projectId, etat: p.etat, manques: p.manques, sourceId: p.sourceId ?? null, essaiId: p.essaiId ?? null, attendNotes: p.attendNotes ?? null,
  tourner: p.tourner ?? null, monter: p.monter ?? null, regle: p.reglesAppliquees?.[0]?.texte ?? null, enRedaction: enRedaction.has(p.id), projet: p.projet, raison: p.raison ?? null,
  externe: p.externe === true, publieParReseau: p.publieParReseau === true, ...(p.aConfirmer ? { aConfirmer: p.aConfirmer } : {}),
});

/** Ce que Naya signale ici : seulement ce qui se règle depuis les contenus (le reste est sur Semaine). */
const ALERTES_ATELIER = ["post_passe", "campagne_finie", "messages_sans_post", "campagne_finit", "semaine_sans_sujet"] as const;

const adresseDe = (s: string, projet: number | "tout") => `/atelier?semaine=${s}${projet === "tout" ? "" : `&projet=${projet}`}`;

export default function AtelierV2({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const recherche = useSearch();
  const semaine = semaineDepuisRecherche(recherche, aujourdhuiParis());
  const projetUrl = new URLSearchParams(recherche).get("projet");
  const filtre: number | "tout" = projetUrl && /^\d+$/.test(projetUrl) ? Number(projetUrl) : "tout";
  const { data, isLoading, isLoadingError: isError } = useQuery<DonneesAtelier>({ queryKey: cleAtelier(semaine) });
  const posts = data?.posts ?? [];
  const { parcours } = useParcours({ du: semaine, au: plusJours(semaine, 6) });
  const { data: linkedin } = useChiffresLinkedin(filtre);
  const rafraichir = () => {
    void qc.invalidateQueries({ queryKey: ["/api/parcours"] });
    return qc.invalidateQueries({ queryKey: cleAtelier(semaine) });
  };
  const enRedaction = useRedactionAuto(posts, rafraichir);
  const [actif, setActif] = useState<number | null>(null);
  const [regleProposee, setRegleProposee] = useState<PropositionVue | null>(null);
  const [confirmeTout, setConfirmeTout] = useState(false);
  const [toutEnCours, setToutEnCours] = useState(false);

  // « Déjà publié » : la carte passe tout de suite dans les publiés, Naya enregistre derrière.
  const [publieesEnCours, setPublieesEnCours] = useState<Map<number, boolean>>(() => new Map());
  // Refusée (Metricool n'a pas pu la retirer) : la carte garde la raison jusqu'au prochain essai.
  const [refusPubliees, setRefusPubliees] = useState<Map<number, string>>(() => new Map());
  const postsBoard = useMemo(() => posts.map((p) => {
    const b = versBoard(p, enRedaction);
    const publiee = publieesEnCours.get(p.id);
    const refus = refusPubliees.get(p.id);
    const vu = refus ? { ...b, refusPubliee: refus } : b;
    return publiee === undefined ? vu : { ...vu, etat: publiee ? "publie" as const : "brouillon" as const };
  }), [posts, enRedaction, publieesEnCours, refusPubliees]);
  // Glisser-déposer : la carte est affichée tout de suite dans sa nouvelle colonne, le temps que Naya enregistre.
  const [deplaces, setDeplaces] = useState<Map<number, ColonneBoard>>(() => new Map());
  // En deux temps : un dépôt ne refait que la carte déplacée (les autres, mémorisées, ne se redessinent pas).
  const boardServeur = useMemo(() => boardDeLaSemaine(postsBoard, filtre), [postsBoard, filtre]);
  const board = useMemo(
    () => Array.from(deplaces).reduce((b, [id, vers]) => deplacerCarte(b, id, vers), boardServeur),
    [boardServeur, deplaces],
  );
  const ordre = useMemo(() => ordreDuBoard(board), [board]);
  const chiffres = chiffresDuBoard(postsBoard, filtre);
  // Un post écrit hors de Naya ne s'ouvre jamais dans l'éditeur (lecture seule).
  const postActif = posts.find((p) => p.id === actif && !p.externe) ?? null;
  // Une semaine sans post garde ses filtres : les projets qui publient d'habitude viennent du parcours.
  const filtres = Array.from(new Map([
    ...posts.filter((p) => p.projectId != null).map((p) => [p.projectId!, p.projet ?? ""] as const),
    ...(parcours?.vides ?? []).map((v) => [v.projectId, v.projet] as const),
  ]).entries());
  const v2 = data?.v2;
  const budgets = (v2?.budgets ?? []).filter((b) => filtre === "tout" || b.projectId === filtre);
  const budget = budgets.length ? budgets.reduce((a, b) => ({ sources: a.sources + b.sources, plafond: a.plafond + b.plafond }), { sources: 0, plafond: 0 }) : null;
  const publies = (v2?.publiesParProjet ?? []).filter((x) => filtre === "tout" || x.projectId === filtre).reduce((a, x) => a + x.n, 0);
  const vus = postsBoard.filter((p) => filtre === "tout" || p.projectId === filtre);
  const langue = i18n.language.startsWith("en") ? "en" : "fr";
  const pretsATout = posts.filter((p) => (filtre === "tout" || p.projectId === filtre) && p.etat === "brouillon" && p.manques.length === 0 && !enRedaction.has(p.id) && !p.externe);

  useEffect(() => { setActif(null); setConfirmeTout(false); setDeplaces(new Map()); }, [semaine]);
  // ?post= (la recherche) : ce post s'ouvre une fois la semaine chargée ; refermé, l'adresse l'oublie.
  const postDemande = postDepuisRecherche(recherche);
  const postTrouve = postDemande != null && posts.some((p) => p.id === postDemande);
  useEffect(() => { if (postTrouve) setActif(postDemande); }, [postDemande, postTrouve]);
  const fermerPost = () => { setActif(null); if (postDemande != null) navigate(adresseDe(semaine, filtre), { replace: true }); };
  // #ce-qui-marche / #envies (accueil, ligne « bilan de ton essai ») : on y descend une fois chargé.
  useEffect(() => {
    if (isLoading) return;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [isLoading]);
  // j / k (hors saisie) ou Alt + ↑ / ↓ : post suivant / précédent, dans l'ordre du board, panneau ouvert.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (actif == null) return;
      const saisie = (e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable=true]");
      const bas = (e.altKey && e.key === "ArrowDown") || (!saisie && e.key === "j");
      const haut = (e.altKey && e.key === "ArrowUp") || (!saisie && e.key === "k");
      if (!bas && !haut) return;
      const i = ordre.indexOf(actif);
      const j = bas ? Math.min(ordre.length - 1, i + 1) : Math.max(0, i - 1);
      if (ordre[j] != null) { e.preventDefault(); setActif(ordre[j]); }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [ordre, actif]);

  const aller = (s: string, projet: number | "tout" = filtre) => navigate(adresseDe(s, projet));
  // Le même post sur un autre réseau : dans cette semaine, dans une autre, ou sans date.
  const ouvrirVersion = ({ id, date }: { id: number; date: string | null }) => {
    if (posts.some((p) => p.id === id)) setActif(id);
    else navigate(date ? `${adresseDe(lundiDuPost(date), filtre)}&post=${id}` : `${adresseDe(semaine, filtre)}&sansDate=1`);
  };
  // Une seule bascule à la fois ; décidée sur l'état frais : le bouton coche, il ne décoche jamais.
  const enCoche = useRef(false);
  const [cocheEnCours, setCocheEnCours] = useState<number | null>(null);
  const cocherVideo = async (p: PostBoard, etape: "tourner" | "monter") => {
    if (enCoche.current) return;
    enCoche.current = true; setCocheEnCours(p.id);
    try {
      const frais = await qc.fetchQuery<DonneesAtelier>({ queryKey: cleAtelier(semaine), staleTime: 0 });
      const id = tacheVideoACocher(frais.posts, p.id, etape);
      if (id != null) await apiRequest("POST", `/api/tasks/${id}/toggle`);
    } catch { toast({ title: t("atelierV2.board.erreurTache"), variant: "destructive" }); }
    finally {
      enCoche.current = false; setCocheEnCours(null);
      void rafraichir();
      void qc.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  };
  const deposer = async (p: PostBoard, vers: ColonneBoard) => {
    const d = depotVers(p, vers);
    if (!d.ok) {
      if (d.raison !== "meme_colonne") toast({ title: t(`atelierV2.board.refus.${d.raison}`) });
      return;
    }
    setDeplaces((m) => new Map(m).set(p.id, vers));
    try {
      // Sans relire la semaine avant : la coche vise un état, Naya revérifie le reste (./depot).
      const r = await executerDepot(p.id, d.actions, {
        valider: (id) => valider(id), devalider,
        cocher: (tacheId, completed) => apiRequest("POST", `/api/tasks/${tacheId}/toggle`, { completed }),
      });
      if (r.statut === "manques") {
        toast({ title: t("atelier.manquesTitre"), description: r.manques.map((m) => t(`atelier.manques.${m}`)).join(" "), variant: "destructive" });
      } else if (r.statut === "refus") {
        toast({ title: t("atelier.envoiMetricool.refus"), description: r.message, variant: "destructive" });
      } else if (r.statut === "publie") {
        toast({ title: t("atelier.erreurs.publiee_par_metricool"), variant: "destructive" });
      } else if (r.avertissement) {
        toast({ title: t("atelierV2.board.avertissementMetricool"), description: r.avertissement, variant: "destructive" });
      }
    } catch {
      toast({ title: t("atelierV2.board.erreurDepot"), variant: "destructive" });
    } finally {
      await rafraichir();
      setDeplaces((m) => { const n = new Map(m); n.delete(p.id); return n; });
      void qc.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  };
  // « Remplace un de mes posts ? » : un choix à la fois ; la semaine se relit (le post remplacé part à la corbeille).
  const [choixEnCours, setChoixEnCours] = useState<number | null>(null);
  const choisir = async (idExterne: number, contentId: number | null) => {
    if (choixEnCours != null) return;
    setChoixEnCours(idExterne);
    try {
      await choisirRemplacement(idExterne, contentId);
      toast({ title: t(contentId == null ? "atelierV2.board.remplaceAucunToast" : "atelierV2.board.remplaceToast") });
    } catch { toast({ title: t("atelierV2.board.remplaceErreur"), variant: "destructive" }); }
    finally { setChoixEnCours(null); void rafraichir(); }
  };
  const toutValider = async () => {
    if (!confirmeTout) { setConfirmeTout(true); return; }
    setConfirmeTout(false); setToutEnCours(true);
    let ok = 0;
    for (const p of pretsATout) { try { const r = await valider(p.id); if (r.statut !== "manques") ok++; } catch { /* le suivant */ } }
    setToutEnCours(false);
    toast({ title: t("atelier.toutValideToast", { count: ok }) });
    void rafraichir();
  };

  const marquerPubliee = async (p: PostBoard, publiee: boolean) => {
    const cle = `atelierV2.board.publie.${motsPublie(p.postFormat)}`;
    setPublieesEnCours((m) => new Map(m).set(p.id, publiee));
    setRefusPubliees((m) => { if (!m.has(p.id)) return m; const n = new Map(m); n.delete(p.id); return n; });
    try {
      const statut = await marquerPublie(p.id, publiee);
      toast({ title: t(`${cle}.${statut === "publiee_par_metricool" ? "parMetricool" : publiee ? "toast" : "reprise"}`) });
    } catch (e: any) {
      if (e?.detail) setRefusPubliees((m) => new Map(m).set(p.id, e.detail));
      toast({ title: t(`${cle}.erreurs.${e?.message}`, { defaultValue: t(`${cle}.erreur`) }),
        description: e?.detail ?? undefined, variant: "destructive" });
    } finally {
      await rafraichir();
      setPublieesEnCours((m) => { const n = new Map(m); n.delete(p.id); return n; });
      void qc.invalidateQueries({ queryKey: ["/api/tasks"] });
    }
  };

  // Les cartes du board sont mémorisées : leurs fonctions gardent la même identité d'un rendu à l'autre.
  const recentes = useRef({ cocherVideo, choisir, marquerPubliee });
  recentes.current = { cocherVideo, choisir, marquerPubliee };
  const marquerPublieeStable = useCallback((p: PostBoard, publiee: boolean) => recentes.current.marquerPubliee(p, publiee), []);
  const cocherVideoStable = useCallback((p: PostBoard, etape: "tourner" | "monter") => recentes.current.cocherVideo(p, etape), []);
  const choisirStable = useCallback((idExterne: number, contentId: number | null) => recentes.current.choisir(idExterne, contentId), []);

  const essais = filtre === "tout" ? data?.essaisParJour : data?.essaisParProjet?.[filtre];
  const jourAValider = chiffres.aValiderAvant
    ? new Date(`${chiffres.aValiderAvant}T12:00:00Z`).toLocaleDateString(i18n.language, { weekday: "long", timeZone: "UTC" }) : null;
  const tuiles: Tuile[] = [
    ...(budget ? [{ cle: "budget", valeur: `${budget.sources} / ${budget.plafond}`, libelle: t("atelierV2.tuiles.budget"), sous: t("atelierV2.tuiles.budgetSous"), aide: t("atelierV2.tuiles.budgetAide"), teinte: "rose" as const }] : []),
    { cle: "tourner", valeur: String(chiffres.aTourner), libelle: t("atelierV2.tuiles.aTourner"), aide: t("atelierV2.tuiles.aTournerAide"), teinte: "sauge" },
    { cle: "valider", valeur: String(chiffres.aValider), libelle: jourAValider ? t("atelierV2.tuiles.aValiderAvant", { jour: jourAValider }) : t("atelierV2.tuiles.aValider"), aide: t("atelierV2.tuiles.aValiderAide"), teinte: "sable" },
    // Ne compte que ce que Naya publie : à 0, la tuile se tait plutôt que d'afficher un 0 trompeur
    // (ce qui part hors de Naya se lit dans « Ce qui marche »).
    ...(publies > 0 ? [{ cle: "publies", valeur: String(publies), libelle: t("atelierV2.tuiles.publies"), aide: t("atelierV2.tuiles.publiesAide"), teinte: "blanc" as const }] : []),
  ];

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="flex flex-1 flex-col overflow-hidden">
        <OngletsEspace />
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-[1400px] space-y-4">
            <header className="flex flex-wrap items-end gap-3">
              <div className="min-w-0">
                <h1 className="font-accueil text-[28px] leading-tight text-foreground">{t("atelierV2.titre")}</h1>
                <p className="text-[14px] text-muted-foreground">{phraseSemaine(semaine, budget ? budget.sources : null, vus.length, langue)}</p>
              </div>
            </header>
            {/* Changer de semaine, lisible tout de suite (retour du 11 déc. : deux flèches seules au bord droit passaient inaperçues). */}
            <nav aria-label={t("atelierV2.changerDeSemaine")} className="flex flex-wrap items-center gap-2">
              <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => aller(plusJours(semaine, -7))}>
                <ChevronLeft className="h-4 w-4" />{t("atelierV2.semainePrecedente")}
              </Button>
              {semaine !== lundiDe(aujourdhuiParis()) && (
                <Button variant="ghost" className="min-h-[44px]" onClick={() => aller(lundiDe(aujourdhuiParis()))}>{t("atelierV2.cetteSemaine")}</Button>
              )}
              <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => aller(plusJours(semaine, 7))}>
                {t("atelierV2.semaineSuivante")}<ChevronRight className="h-4 w-4" />
              </Button>
            </nav>
            {filtres.length > 1 && (
              <nav aria-label={t("atelierV2.filtre")} className="flex flex-wrap gap-2">
                {[["tout", t("atelierV2.tout")] as const, ...filtres].map(([id, nom]) => (
                  <button key={String(id)} type="button" onClick={() => aller(semaine, id as number | "tout")} aria-pressed={filtre === id}
                    className={cn("min-h-[44px] rounded-full border px-4 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]",
                      filtre === id ? "border-[var(--v2-vert)] bg-[var(--v2-vert)] text-white" : "border-border bg-card text-foreground hover:bg-muted")}>
                    {nom}
                  </button>
                ))}
              </nav>
            )}
            {isError ? <p className="text-[14px] text-destructive">{t("atelierV2.chargement")}</p> : isLoading ? (
              <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-96 w-full" /></div>
            ) : (
              <>
                {parcours && (
                  <SemaineEnUnCoupDOeil parcours={parcours} filtre={filtre} essaisParJour={essais} onOuvrir={setActif} />
                )}
                {parcours && <NayaVoitVenir codes={ALERTES_ATELIER} alertes={parcours.alertes.filter((a) => filtre === "tout" || a.projectId === filtre)} />}
                <Tuiles tuiles={tuiles} />
                {regleProposee && <CarteRetenir proposition={regleProposee} onFini={() => setRegleProposee(null)} />}
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
                  <section aria-labelledby="titre-board" className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 id="titre-board" className="font-intertitre text-[21px]">{t("atelierV2.board.titre")}</h2>
                      {pretsATout.length > 1 && (
                        <Button size="sm" variant={confirmeTout ? "default" : "outline"} disabled={toutEnCours} onClick={toutValider} onBlur={() => setConfirmeTout(false)} className="ml-auto min-h-[44px]">
                          <CheckCheck className="mr-1.5 h-4 w-4" />
                          {confirmeTout ? t("atelier.toutValiderConfirmer", { count: pretsATout.length }) : t("atelier.toutValider", { count: pretsATout.length })}
                        </Button>
                      )}
                    </div>
                    <p className="hidden text-[12px] text-muted-foreground sm:block">{t("atelierV2.board.glisser")}</p>
                    <Board key={`${semaine}-${filtre}`} board={board} avecProjet={filtre === "tout"} actif={actif} occupe={cocheEnCours} onOuvrir={setActif} onCocherVideo={cocherVideoStable}
                      essaisParJour={essais} choixEnCours={choixEnCours} onChoisirRemplacement={choisirStable} onDeposer={deposer} onMarquerPubliee={marquerPublieeStable} linkedin={linkedin} />
                    <SansDate filtre={filtre} ouvertDabord={new URLSearchParams(recherche).has("sansDate")} onPose={(lundi) => { if (lundi !== semaine) aller(lundi); }} />
                  </section>
                  <aside className="min-w-0 space-y-4">
                    <CeQuiMarche projet={filtre} />
                    <CeQueNayaARetenu key={String(filtre)} projetParDefaut={filtre === "tout" ? null : filtre} masquer={regleProposee?.id} />
                    <TesEnvies projets={v2?.projets ?? []} filtre={filtre} />
                  </aside>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
      <Sheet open={postActif != null} onOpenChange={(o) => { if (!o) fermerPost(); }}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-3xl lg:max-w-5xl">
          <SheetHeader><SheetTitle className="sr-only">{postActif?.title ?? ""}</SheetTitle></SheetHeader>
          {postActif && (
            <EditeurPost
              key={postActif.id}
              post={postActif}
              enPanneau
              enRedaction={enRedaction.has(postActif.id)}
              onChange={rafraichir}
              onRegleProposee={setRegleProposee}
              onOuvrirVersion={ouvrirVersion}
              onValide={() => { const s = postSuivant(posts, postActif.id); if (s != null) setActif(s); }}
              onRetire={(remplacant) => { const s = postSuivant(posts, postActif.id); void rafraichir().then(() => setActif(remplacant ?? s)); }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
