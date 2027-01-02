// La carte de création (spec 2026-12-22-carte-creation) : elle se remplit de haut en bas. 1 le format,
// 2 le visuel (la zone suit le format), 3 la légende (déjà écrite par Naya, retouches dessous), puis
// les options du format, repliées. À droite l'aperçu ; en bas, toujours visible, ce qui manque, la date
// et « Programmer » (⌘/Ctrl + Entrée). « … » : Note à Naya, Supprimer. Les règles : ./carte/regles.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { ArrowUp, CalendarClock, CheckCircle2, FileText, Loader2, MessageCircle, MessageSquareText, MoreHorizontal, Music, Settings2, SlidersHorizontal, Sparkles, Trash2, Undo2, UserPlus, Wallpaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { PropositionVue } from "@shared/agent";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { televerser } from "@/lib/livrables-api";
import { genreDuPost, manquesPourValider } from "@shared/atelier";
import { texteMax } from "@shared/articles";
import { formatDePublication } from "@shared/programmation";
import { storyDuJour } from "@shared/stories-du-jour";
import { ALT_TEXTE_MAX, NOM_AUDIO_MAX, lireCollaborateurs } from "@shared/options-post";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import TextesEnregistres from "@/components/content/TextesEnregistres";
import { MeilleursCreneaux } from "@/components/content/MeilleuresHeures";
import DerouleReel from "@/components/connexions/DerouleReel";
import { ChoixMetricool, EtatMetricool } from "@/components/connexions/EnvoiMetricool";
import { ChoixFormat, OptionsDuReseau } from "@/components/atelier/FormatsReseau";
import { ApercuPost } from "./carte/ApercuPost";
import { Etape, LigneOption } from "./carte/Blocs";
import { ChampScript } from "./carte/ChampScript";
import { Couverture, secondes } from "./carte/Couverture";
import { ZoneDepot } from "./carte/ZoneDepot";
import { preparerCouverture } from "./carte/image-couverture";
import { couvertureVerticale, depotDe, genreTexte, ideeAMontrer, lignesOptions, partiraSeul, trierDepot } from "./carte/regles";
import { useQuery } from "@tanstack/react-query";
import { formatsDu, regleFormat, texteMaxReseau } from "@shared/formats-reseaux";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatAPoser, formatMontre } from "@shared/options-reseau";
import VersionsPost from "@/components/content/VersionsPost";
import ValidationPost, { confirmerMalgreValidation, useEtatValidation } from "@/components/validation/ValidationPost";
import type { MotifNote, OptionsPostPatch, PostAtelier } from "./api";
import type { OptionsReseau } from "@shared/options-reseau";
import { nomReseau } from "./v2/CarteBoard";
import { champsEnAttente, poserEnAttente, retirerEnAttente, type EnAttente } from "./champs-en-attente";
import { devalider, enregistrer, joindreVisuel, lireCompte, marquerPublie, noterPost, refaire, retirerVisuel, supprimerPost, valider } from "./api";
import { caseAMontrer, motsPublie } from "./publie-a-la-main";

const RETOUCHES = ["court", "percutant", "personnel", "angle"] as const;
const MOTIFS: MotifNote[] = ["deja_programme", "plus_actuel"];
/** « 2026-10-22T07:00:00.000Z » → valeur d'un champ datetime-local, à l'heure de l'appareil. */
function versChampLocal(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function EditeurPost({ post, enRedaction, onChange, onValide, onRetire, onRegleProposee, onOuvrirVersion, enPanneau = false }: {
  post: PostAtelier;
  enRedaction: boolean;
  /** Le serveur a changé quelque chose : relire la semaine (la promesse se tient jusqu'à la relecture faite). */
  onChange: () => void | Promise<unknown>;
  /** Le post vient d'être validé : passer au suivant. */
  onValide: () => void;
  /** Le post a quitté l'atelier (supprimé, ou remplacé par `remplacant`). */
  onRetire: (remplacant: number | null) => void;
  /** Naya t'écoute : après une note, la règle que Naya propose de retenir. */
  onRegleProposee?: (p: PropositionVue) => void;
  /** Le même post sur un autre réseau : l'ouvrir. */
  onOuvrirVersion?: (v: { id: number; date: string | null }) => void;
  /** Ouverte dans le grand panneau de l'atelier : pleine hauteur, aperçu à droite dès 1024 px. */
  enPanneau?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [texte, setTexte] = useState(post.body ?? "");
  // Le format montré : un carrousel LinkedIn en PDF est un « Document » (spec Metricool § 8).
  const [format, setFormat] = useState(formatMontre(post.platform, post.postFormat, post.linkedinDocument) ?? "feed_image");
  const [date, setDate] = useState(post.scheduledFor);
  const [retouche, setRetouche] = useState("");
  const [enregistre, setEnregistre] = useState<"rien" | "encours" | "ok" | "erreur">("rien");
  const [occupe, setOccupe] = useState<null | "valider" | "refaire" | "visuel" | "couverture" | "devalider" | "note" | "supprimer">(null);
  const [panneau, setPanneau] = useState<null | "note" | "supprimer">(null);
  const [motif, setMotif] = useState<MotifNote | null>(null);
  const [note, setNote] = useState("");
  const zoneTexte = useRef<HTMLTextAreaElement>(null);
  const zoneCommentaire = useRef<HTMLTextAreaElement>(null);
  const [commentaire, setCommentaire] = useState(post.premierCommentaire ?? "");
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aEnvoyer = useRef<string | null>(null);
  // La couverture montrée dans l'aperçu pendant qu'elle la choisit.
  const [apercuMs, setApercuMs] = useState(post.couvertureOffsetMs);
  useEffect(() => { setApercuMs(post.couvertureOffsetMs); }, [post.couvertureOffsetMs]);
  const [envoi, setEnvoi] = useState<{ fait: number; total: number } | null>(null);
  const [dateOuverte, setDateOuverte] = useState(false);
  const [ecritSoi, setEcritSoi] = useState(false);
  const modifiable = post.etat === "a_rediger" || post.etat === "brouillon";

  // Le texte arrive du serveur (rédaction de Naya, « Refaire ») : on le reprend s'il n'y a rien en attente.
  useEffect(() => { if (aEnvoyer.current === null) setTexte(post.body ?? ""); }, [post.body]);
  useEffect(() => { setFormat(formatMontre(post.platform, post.postFormat, post.linkedinDocument) ?? "feed_image"); }, [post.platform, post.postFormat, post.linkedinDocument]);
  useEffect(() => { setCommentaire(post.premierCommentaire ?? ""); }, [post.premierCommentaire]);
  useEffect(() => { setDate(post.scheduledFor); }, [post.scheduledFor]);

  const vider = useCallback(async () => {
    if (minuterie.current) { clearTimeout(minuterie.current); minuterie.current = null; }
    const body = aEnvoyer.current;
    if (body === null) return;
    aEnvoyer.current = null;
    setEnregistre("encours");
    try { await enregistrer(post.id, { body }); setEnregistre("ok"); }
    catch { setEnregistre("erreur"); aEnvoyer.current = body; }
  }, [post.id]);

  // Enregistrement après une pause de frappe ; et à la sortie de l'écran.
  const taper = (v: string) => {
    setTexte(v);
    aEnvoyer.current = v;
    setEnregistre("rien");
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => { void vider(); }, 800);
  };
  useEffect(() => () => { void vider(); }, [vider]);

  const erreur = (e: any) => toast({ title: t(`atelier.erreurs.${e?.message}`, { defaultValue: t("atelier.erreurs.inconnue") }), variant: "destructive" });

  const changerFormat = async (f: string) => {
    setFormat(f);
    try { await enregistrer(post.id, { postFormat: f }); onChange(); } catch (e) { erreur(e); }
  };
  // Un réglage change tout de suite à l'écran ; la valeur demandée reste affichée jusqu'à la semaine relue.
  const [enAttente, setEnAttente] = useState<EnAttente>(null);
  const vu = { ...post, ...champsEnAttente(enAttente, post.id) } as PostAtelier;
  const changerChamp = async (patch: { premierCommentaire?: string | null; couvertureOffsetMs?: number | null; couvertureUrl?: string | null; finirSurTelephone?: boolean; optionsReseau?: OptionsReseau | null } & OptionsPostPatch) => {
    const id = post.id;
    setEnAttente((e) => poserEnAttente(e, id, patch));
    try { await enregistrer(id, patch); await onChange(); } catch (e) { erreur(e); }
    finally { setEnAttente((e) => retirerEnAttente(e, id, patch)); }
  };
  // « Déjà publié » : publié directement dans l'app (même case que sur la carte du board).
  const clePublie = `atelierV2.board.publie.${motsPublie(post.postFormat)}`;
  const [refusPubliee, setRefusPubliee] = useState<{ postId: number; raison: string } | null>(null);
  const marquerPubliee = async (publiee: boolean) => {
    const id = post.id;
    const patch = { etat: publiee ? "publie" : "brouillon" };
    setEnAttente((e) => poserEnAttente(e, id, patch));
    setRefusPubliee(null);
    try {
      const statut = await marquerPublie(id, publiee);
      if (statut === "publiee_par_metricool") toast({ title: t(`${clePublie}.parMetricool`) });
      await onChange();
    } catch (e: any) {
      // Metricool n'a pas pu le retirer : la case reste décochée, la raison reste sous la case.
      if (e?.detail) setRefusPubliee({ postId: id, raison: e.detail });
      toast({ title: t(`${clePublie}.erreurs.${e?.message}`, { defaultValue: t(`${clePublie}.erreur`) }),
        description: e?.detail ?? undefined, variant: "destructive" });
    }
    finally { setEnAttente((e) => retirerEnAttente(e, id, patch)); }
  };
  const changerDate = async (v: string | Date) => {
    const d = new Date(v);
    if (isNaN(d.getTime())) return;
    setDate(d.toISOString());
    try { await enregistrer(post.id, { scheduledFor: d.toISOString() }); onChange(); } catch (e) { erreur(e); }
  };

  const genresMedias = post.medias.map((m) => m.genre);
  // Format réellement publié (plusieurs visuels → carrousel), comme le worker.
  const formatPublie = formatDePublication(format, genresMedias);
  const reseau = post.platform.toLowerCase();
  const estReel = formatPublie === "reel" || formatPublie === "trial_reel" || formatPublie === "feed_video";
  // Naya choisit le format par défaut quand celui de la carte n'existe pas sur son réseau (une photo
  // TikTok) ; un clic suffit ensuite pour en changer.
  const aPoser = modifiable ? formatAPoser(post.platform, post.postFormat, genresMedias) : null;
  useEffect(() => { if (aPoser) void changerFormat(aPoser); }, [post.id, aPoser]); // eslint-disable-line react-hooks/exhaustive-deps
  // Le type du compte de la marque : ce qu'il n'a pas est retiré de la carte, avec la raison.
  const { data: compte } = useQuery({
    queryKey: ["/api/atelier/posts", post.id, "compte"],
    queryFn: () => lireCompte(post.id),
    enabled: !!post.metricool && (reseau === "instagram" || reseau === "tiktok"),
    staleTime: 10 * 60_000,
  });
  const retirees = compte?.retirees ?? [];
  const changerCollaborateurs = (v: string) => {
    const noms = lireCollaborateurs(v.split(/[\s,;]+/));
    if (noms === undefined) { toast({ title: t("atelier.collaborateursInvalides"), variant: "destructive" }); return; }
    if ((noms ?? []).join(",") !== (post.collaborateurs ?? []).join(",")) void changerChamp({ collaborateurs: noms });
  };
  /** Ce post attend ce qu'elle aura vu sur un salon : rien ne manque de son fait. */
  const attendNotes = !!post.attendNotes && post.etat === "a_rediger" && !ecritSoi && !enRedaction;
  const manques = modifiable
    ? manquesPourValider({ genre: genreDuPost({ postFormat: format }), body: texte, scheduledFor: date, medias: genresMedias, maintenant: new Date() })
    : [];

  // Validation client (lot 8) : prévenir avant de valider un post que le client n'a pas validé.
  const { refetch: relireValidation } = useEtatValidation(post.id);

  const lancerValidation = useCallback(async () => {
    // Jamais pendant que Naya rédige (le texte affiché est encore la consigne), ni s'il manque quelque chose.
    if (!modifiable || occupe || enRedaction || manques.length > 0) return;
    const etatClient = (await relireValidation().catch(() => null))?.data;
    if (!confirmerMalgreValidation(etatClient?.statut, t("validationClient.post.avertissement"))) return;
    setOccupe("valider");
    try {
      await vider();
      const r = await valider(post.id, { body: texte });
      if (r.statut === "manques") {
        toast({ title: t("atelier.manquesTitre"), description: r.manques.map((m) => t(`atelier.manques.${m}`)).join(" "), variant: "destructive" });
        return;
      }
      // Projet relié à une marque Metricool : rien n'est validé, la raison est dite en clair.
      if (r.statut === "refus_metricool") {
        toast({ title: t("atelier.envoiMetricool.refus"), description: r.message, variant: "destructive" });
        return;
      }
      const quand = new Date(date).toLocaleString(i18n.language, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      if (r.statut === "metricool") {
        onChange();
        // Validé mais pas (bien) parti : la carte reste ouverte, avec le message et « Renvoyer ».
        if (r.envoi === "incomplet" || r.envoi === "echec") {
          toast({ title: t("atelier.envoiMetricool.toastEchec"), description: r.message, variant: "destructive" });
          return;
        }
        toast({ title: r.envoi === "brouillon" ? t("atelier.envoiMetricool.toastBrouillon")
          : r.envoi === "attente_client" ? t("atelier.envoiMetricool.toastAttenteClient")
          : t("atelier.envoiMetricool.toastProgramme", { quand }) });
        onValide();
        return;
      }
      toast({ title: r.statut === "programme" ? t("atelier.programmeToast", { quand }) : t("atelier.aPublierToast", { quand }) });
      onChange();
      onValide();
      // Refusé : le post a pu changer d'état ailleurs (publié par Metricool), la carte se relit.
    } catch (e) { erreur(e); onChange(); }
    finally { setOccupe(null); }
  }, [modifiable, occupe, enRedaction, manques.length, vider, post.id, texte, date, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps

  // ⌘/Ctrl + Entrée : valider, où que soit le curseur.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void lancerValidation(); }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [lancerValidation]);

  const lancerRefaire = async (consigne: string) => {
    setOccupe("refaire");
    try {
      await vider();
      const body = await refaire(post.id, consigne);
      setTexte(body);
      setRetouche("");
      onChange();
    } catch (e) { erreur(e); }
    finally { setOccupe(null); }
  };

  const deposer = async (fichiers: File[]) => {
    if (!fichiers.length || !modifiable || occupe) return;
    const { gardes, refus, remplace } = trierDepot(fichiers, regleFormat(post.platform, format), post.medias.length);
    if (refus) toast({ title: t(`atelier.carte.refus.${refus}`), variant: "destructive" });
    if (!gardes.length) return;
    setOccupe("visuel");
    try {
      for (const [n, f] of gardes.entries()) {
        setEnvoi({ fait: n, total: gardes.length });
        const { url } = await televerser("media", f);
        await joindreVisuel(post.id, { url, name: f.name, type: f.type, size: f.size });
      }
      // L'ancien visuel ne part qu'une fois le nouveau en place.
      if (remplace) {
        for (const m of post.medias) await retirerVisuel(post.id, m.id);
        if (post.couvertureOffsetMs != null) await enregistrer(post.id, { couvertureOffsetMs: null });
      }
    } catch (e) { erreur(e); }
    // Ce qui est déjà joint se voit, même si la suite a échoué.
    finally { await onChange(); setEnvoi(null); setOccupe(null); }
  };
  const importerCouverture = async (fichier: File) => {
    if (!modifiable || occupe) return;
    setOccupe("couverture");
    try {
      const { url } = await televerser("media", await preparerCouverture(fichier));
      await changerChamp({ couvertureUrl: url, couvertureOffsetMs: null });
    } catch (e) { erreur(e); }
    finally { setOccupe(null); }
  };
  const retirer = async (mediaId: number) => {
    try { await retirerVisuel(post.id, mediaId); onChange(); } catch (e) { erreur(e); }
  };
  const annulerValidation = async () => {
    setOccupe("devalider");
    try {
      const message = await devalider(post.id);
      // Dévalidé, mais Metricool a refusé le retrait : une tâche le porte, la carte le dit.
      if (message) toast({ title: t("atelier.envoiMetricool.retraitEchec"), description: message, variant: "destructive" });
      onChange();
    } catch (e) { erreur(e); onChange(); }
    finally { setOccupe(null); }
  };

  const envoyerNote = async () => {
    if (occupe || (!motif && !note.trim())) return;
    setOccupe("note");
    try {
      await vider();
      const r = await noterPost(post.id, { motif, note: note.trim() });
      setPanneau(null); setMotif(null); setNote("");
      if (r.propositionRegle) onRegleProposee?.(r.propositionRegle);
      if (r.statut === "reecrit") {
        setTexte(r.body);
        toast({ title: t("atelier.actions.reecrit") });
        onChange();
      } else if (r.statut === "remplace") {
        toast({ title: t("atelier.actions.remplace", { titre: r.remplacement.title }) });
        onRetire(r.remplacement.id);
      } else {
        toast({ title: t(r.remplacementEchoue ? "atelier.actions.remplacementEchoue" : "atelier.actions.supprime") });
        onRetire(null);
      }
    } catch (e) { erreur(e); }
    finally { setOccupe(null); }
  };

  const confirmerSuppression = async () => {
    setOccupe("supprimer");
    try {
      await supprimerPost(post.id);
      toast({ title: t("atelier.actions.supprime") });
      onRetire(null);
    } catch (e) { erreur(e); setOccupe(null); }
  };


  const limite = texteMaxReseau(post.platform);
  const quandPublie = new Date(date).toLocaleString(i18n.language, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const quandCourt = new Date(date).toLocaleString(i18n.language, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const parMetricool = !!post.metricool;
  const regle = regleFormat(post.platform, format);
  const avecZone = depotDe(regle) !== null || post.medias.length > 0;
  const volumeMusique = post.metricool?.volumes?.musique ?? 100;
  const lignes = lignesOptions({ reseau, format, formatPublie, medias: genresMedias, parMetricool, publie: post.etat === "publie" });
  const texteDe = genreTexte(format);
  const seul = partiraSeul({ reseau, format, parMetricool, compteConnecte: post.compteConnecte, finirSurTelephone: vu.finirSurTelephone === true });
  const idee = ideeAMontrer(post);
  const vide = !texte.trim();
  const script = (post.script ?? "").trim();
  const court = (v: string | null | undefined) => (v ?? "").trim() || t("atelier.carte.aucun");
  const enBrouillon = parMetricool && post.metricool?.enBrouillon === true;
  const suite = seul ? t(enBrouillon ? "atelier.carte.partBrouillon" : parMetricool ? "atelier.carte.partMetricool" : "atelier.carte.partNaya", { quand: quandPublie })
    : vu.finirSurTelephone ? t("atelier.carte.aLaMain")
    : post.compteConnecte ? t("atelier.carte.formatALaMain")
    : t("atelier.sansCompte", { reseau: nomReseau(post.platform) });

  return (
    <article className={cn("bg-card", enPanneau ? "flex min-h-full flex-col" : "rounded-2xl border border-border")} aria-labelledby={`post-${post.id}`}>
      <header className={cn("space-y-1 px-5 pb-4 pt-5 sm:px-7", enPanneau && "pr-14 sm:pr-16")}>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <span className="rounded-full bg-[rgb(var(--naya-salvia-rgb)/0.1)] px-2.5 py-0.5 text-[12px] font-medium text-primary">{nomReseau(post.platform)}</span>
          {post.projet && <span className="min-w-0 truncate">{post.projet}</span>}
          {!modifiable && <span className="min-w-0 truncate first-letter:uppercase">· {quandPublie}</span>}
          {post.etat !== "publie" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="ml-auto h-10 w-10 flex-shrink-0" disabled={occupe !== null || enRedaction} aria-label={t("atelier.actions.barre")} data-testid="menu-carte">
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem className="min-h-10" onSelect={() => setPanneau("note")}><MessageSquareText className="mr-2 h-4 w-4" />{t("atelier.actions.note")}</DropdownMenuItem>
                {/* Écrit hors de Naya : il se supprime dans Metricool, pas d'ici. */}
                {!post.externe && <DropdownMenuItem className="min-h-10 text-destructive" onSelect={() => setPanneau("supprimer")}><Trash2 className="mr-2 h-4 w-4" />{t("atelier.actions.supprimer")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <h2 id={`post-${post.id}`} className="text-xl font-semibold leading-snug text-foreground">{post.title}</h2>
        {onOuvrirVersion && !post.externe && (
          <VersionsPost className="mt-3" postId={post.id} signature={[post.etat, date, format, post.medias.length, post.etat === "a_rediger" && enregistre === "ok"].join("|")}
            avant={async () => { await vider(); if (aEnvoyer.current !== null) throw new Error("enregistrement"); }}
            modifs={() => ({ body: texte })} disabled={occupe !== null || enRedaction} onOuvrir={onOuvrirVersion} onChange={onChange} />
        )}
        {idee && (
          <p className="max-h-32 overflow-y-auto whitespace-pre-line pt-1 text-[13px] leading-relaxed text-muted-foreground">
            <span className="font-medium">{t("atelier.idee")}</span> {idee}
          </p>
        )}
      </header>

      <div className={cn("grid flex-1 gap-8 px-5 pb-8 sm:px-7", enPanneau ? "lg:grid-cols-[minmax(0,1fr)_270px]" : "xl:grid-cols-[minmax(0,1fr)_270px]")}>
        <div className="min-w-0 space-y-8">
          {panneau === "note" && (
            <form className="space-y-2.5 rounded-2xl border border-border bg-muted p-4" aria-busy={occupe === "note"}
              onSubmit={(e) => { e.preventDefault(); void envoyerNote(); }}>
              <div>
                <p className="text-sm font-medium text-foreground">{t("atelier.actions.noteTitre")}</p>
                <p className="text-xs text-muted-foreground">{t("atelier.actions.noteAide")}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MOTIFS.map((m) => (
                  <Button key={m} type="button" size="sm" variant={motif === m ? "default" : "outline"} className="min-h-10 rounded-full text-xs" aria-pressed={motif === m}
                    disabled={occupe !== null} onClick={() => setMotif(motif === m ? null : m)}>
                    {t(`atelier.actions.motifs.${m}`)}
                  </Button>
                ))}
              </div>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} disabled={occupe !== null}
                placeholder={t("atelier.actions.notePlaceholder")} aria-label={t("atelier.actions.noteTitre")} className="bg-card text-sm"
                // ⌘/Ctrl + Entrée envoie la note (et ne valide pas le post).
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); void envoyerNote(); } }} />
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" className="min-h-10" disabled={occupe !== null || (!motif && !note.trim())}>
                  {occupe === "note" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                  {occupe === "note" ? t("atelier.actions.nayaLit") : t("atelier.actions.envoyer")}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="min-h-10" disabled={occupe !== null} onClick={() => setPanneau(null)}>{t("atelier.actions.annuler")}</Button>
              </div>
            </form>
          )}

          {panneau === "supprimer" && (
            <div className="space-y-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
              <div>
                <p className="text-sm font-medium text-foreground">{t("atelier.actions.supprimerTitre")}</p>
                <p className="text-xs text-muted-foreground">{t("atelier.actions.supprimerAide")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="destructive" className="min-h-10" disabled={occupe !== null} onClick={() => { void confirmerSuppression(); }}>
                  {occupe === "supprimer" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1.5 h-3.5 w-3.5" />}
                  {t("atelier.actions.supprimerConfirmer")}
                </Button>
                <Button size="sm" variant="ghost" className="min-h-10" disabled={occupe !== null} onClick={() => setPanneau("note")}>
                  <MessageSquareText className="mr-1.5 h-3.5 w-3.5" />{t("atelier.actions.note")}
                </Button>
                <Button size="sm" variant="ghost" className="min-h-10" disabled={occupe !== null} onClick={() => setPanneau(null)}>{t("atelier.actions.annuler")}</Button>
              </div>
            </div>
          )}

          {post.etat === "valide" && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-naya-olive-18 bg-naya-olive-06 px-4 py-3">
              <CheckCircle2 className="h-4 w-4 text-naya-salvia" />
              {post.metricool && post.metricool.etat && post.metricool.etat !== "echec" ? (
                <div className="flex-1"><EtatMetricool postId={post.id} carte={post.metricool} quand={quandPublie} onChange={onChange} /></div>
              ) : (
                <p className="flex-1 text-sm text-foreground">
                  {post.metricool ? t("atelier.etat.valide") : post.programme ? t("atelier.valideProgramme", { quand: quandPublie }) : t("atelier.valideAPublier", { quand: quandPublie })}
                </p>
              )}
              <Button size="sm" variant="outline" className="min-h-10" disabled={occupe !== null} onClick={annulerValidation}>
                <Undo2 className="mr-1 h-3.5 w-3.5" />{t("atelier.modifier")}
              </Button>
            </div>
          )}
          {post.etat === "publie" && <p className="text-sm text-muted-foreground">{t("atelier.dejaPublie")}</p>}
          {post.metricool?.etat === "echec" && <EtatMetricool postId={post.id} carte={post.metricool} quand={quandPublie} onChange={onChange} />}
          {post.erreurPublication && !post.metricool && <p className="text-sm text-destructive">{t("atelier.erreurPublication", { erreur: post.erreurPublication })}</p>}

          <Etape n={1} titre={t("atelier.carte.etapeFormat")} testId="etape-format">
            <ChoixFormat reseau={post.platform} format={format} modifiable={modifiable && occupe !== "visuel"} onChoisir={(f) => { void changerFormat(f); }} />
          </Etape>

          {avecZone && (
            <Etape n={2} titre={t(`atelier.carte.etapeVisuel.${depotDe(regle)?.accept === "video/*" ? "video" : depotDe(regle)?.plusieurs ? "plusieurs" : "un"}`)} testId="etape-visuel">
              <ZoneDepot medias={post.medias} regle={regle} modifiable={modifiable} envoi={envoi} onDeposer={(f) => { void deposer(f); }} onRetirer={(id) => { void retirer(id); }} />
            </Etape>
          )}

          <Etape n={avecZone ? 3 : 2} titre={t(`atelier.carte.etapeTexte.${texteDe}`)} testId="etape-texte"
            droite={enregistre === "encours" ? t("atelier.enregistrement") : enregistre === "ok" ? t("atelier.enregistre") : enregistre === "erreur" ? t("atelier.nonEnregistre") : ""}>
            {texteDe === "story" && <p className="-mt-1 text-[13px] text-muted-foreground">{t("atelier.carte.storyTexteAide")}</p>}
            {attendNotes ? (
              <div className="space-y-2.5 rounded-2xl border border-border p-4">
                <p className="text-sm text-foreground">{t("salons.atelier.attend", { nom: post.attendNotes!.nom })}</p>
                {(post.consigne || post.body)?.trim() ? <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{(post.consigne || post.body).trim()}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" className="min-h-10"><Link href={`/salons/${post.attendNotes!.id}`}>{t("salons.atelier.noter")}</Link></Button>
                  <Button size="sm" variant="ghost" className="min-h-10" onClick={() => { setTexte(""); setEcritSoi(true); }}>{t("salons.atelier.soi")}</Button>
                </div>
              </div>
            ) : enRedaction ? (
              <div className="space-y-2.5 rounded-2xl border border-border p-4" aria-busy="true">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Sparkles className="h-4 w-4 animate-pulse motion-reduce:animate-none" />{t(script && texteDe === "legende" ? "atelier.carte.nayaEcritLegende" : "atelier.nayaRedige")}
                </p>
                {/* Pendant la rédaction (10 à 30 s), l'idée du post reste lisible au lieu d'un écran vide. */}
                {(post.consigne || post.body)?.trim() ? (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{(post.consigne || post.body).trim()}</p>
                ) : (
                  <><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-4/5" /></>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <Textarea
                  ref={zoneTexte}
                  id={`texte-${post.id}`}
                  aria-label={t(`atelier.carte.etapeTexte.${texteDe}`)}
                  value={texte}
                  onChange={(e) => taper(e.target.value)}
                  onBlur={() => { void vider(); }}
                  readOnly={!modifiable || occupe === "refaire"}
                  rows={texteDe === "story" ? 4 : format === "article" ? 16 : 8}
                  maxLength={texteMax(format)}
                  placeholder={t(texteDe === "story" ? "atelier.carte.storyPlaceholder" : lignes.includes("script") && !script ? "atelier.carte.legendePlaceholder" : "atelier.textePlaceholder")}
                  className={cn("resize-y rounded-2xl border border-[rgb(var(--naya-olive-rgb)/0.18)] px-4 py-3 text-base leading-relaxed shadow-none sm:text-[15px]", occupe === "refaire" && "opacity-50")}
                />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    {modifiable && <TextesEnregistres zone={zoneTexte} valeur={texte} onChange={(v) => taper(v.slice(0, texteMax(format)))} projectId={post.projectId} reseau={post.platform} testId="textes-atelier" />}
                  </div>
                  {limite && texteDe !== "story" && (
                    <p className={cn("ml-auto text-[12px] tabular-nums", texte.length > limite ? "text-destructive" : "text-muted-foreground")}>{t("atelier.caracteres", { n: texte.length, max: limite })}</p>
                  )}
                </div>
                {(post.reglesAppliquees ?? []).map((r) => (
                  <p key={r.id} className="text-[12px] italic text-muted-foreground">{t("regles.appliquee", { texte: r.texte })}</p>
                ))}
              </div>
            )}
            {modifiable && !enRedaction && format !== "article" && (
              <div className="space-y-2.5 rounded-2xl bg-muted p-3" data-testid="aide-naya">
                {!vide && (
                  <div className="flex flex-wrap gap-1.5">
                    {RETOUCHES.map((r) => (
                      <Button key={r} size="sm" variant="outline" className="min-h-10 rounded-full bg-card px-3.5 text-[13px] font-normal" disabled={occupe !== null} onClick={() => lancerRefaire(t(`atelier.retouches.${r}`))}>
                        {t(`atelier.retouches.${r}`)}
                      </Button>
                    ))}
                  </div>
                )}
                <form className="relative" onSubmit={(e) => { e.preventDefault(); if (retouche.trim()) void lancerRefaire(retouche); }}>
                  <Sparkles className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-primary" />
                  <Input value={retouche} onChange={(e) => setRetouche(e.target.value)} maxLength={300} disabled={occupe === "refaire"} className="h-11 rounded-full border border-[rgb(var(--naya-olive-rgb)/0.12)] bg-card pl-10 pr-12 text-base shadow-none sm:text-sm"
                    placeholder={occupe === "refaire" ? t("atelier.carte.nayaReecrit") : t(vide ? "atelier.carte.demanderVide" : "atelier.carte.demander")} aria-label={t(vide ? "atelier.carte.demanderVide" : "atelier.carte.demander")} />
                  <Button type="submit" size="icon" className="absolute right-1 top-1 h-9 w-9 rounded-full" disabled={occupe !== null || !retouche.trim()} aria-label={t("atelier.actions.envoyer")}>
                    {occupe === "refaire" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                  </Button>
                </form>
              </div>
            )}
          </Etape>

          {!post.externe && caseAMontrer(post) && (
            <div>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox checked={vu.etat === "publie"} aria-describedby={`publie-aide-${post.id}`} onCheckedChange={(v) => void marquerPubliee(v === true)} data-testid="post-publie-editeur" />
                {t(`${clePublie}.case`)}
              </label>
              <p id={`publie-aide-${post.id}`} className="pl-[26px] text-[12px] text-muted-foreground">{t(`${clePublie}.aide`)}</p>
              {refusPubliee?.postId === post.id && (
                <p role="alert" className="text-[12px] text-destructive" data-testid="post-publie-refus-editeur">{refusPubliee.raison}</p>
              )}
            </div>
          )}

          <section className="divide-y divide-border overflow-hidden rounded-2xl border border-border" aria-label={t("atelier.carte.options")} data-testid="options-carte">
            {lignes.map((l) => {
              if (l === "couverture") return retirees.includes("couverture") ? (
                <p key={l} className="px-4 py-3 text-[12px] text-muted-foreground" data-testid="compte-sans-couverture">{t("atelier.compte.couverture")}</p>
              ) : (
                <LigneOption key={l} icone={Wallpaper} titre={t("atelier.carte.couverture")} testId="ligne-couverture"
                  valeur={vu.couvertureUrl ? t("atelier.carte.couvertureTonImage") : vu.couvertureOffsetMs != null ? t("atelier.carte.aSecondes", { s: secondes(vu.couvertureOffsetMs, i18n.language) }) : t("atelier.carte.automatique")}>
                  <Couverture url={post.medias[0].url} imageUrl={vu.couvertureUrl} instantMs={vu.couvertureOffsetMs} verticale={couvertureVerticale(reseau, format)} modifiable={modifiable} envoi={occupe === "couverture"}
                    onApercu={setApercuMs} onChoisir={(ms) => void changerChamp({ couvertureOffsetMs: ms })} onImporter={(f) => void importerCouverture(f)} onRetirer={() => void changerChamp({ couvertureUrl: null })} />
                </LigneOption>
              );
              if (l === "musique") return (
                <LigneOption key={l} icone={estReel ? Music : UserPlus} titre={t(estReel ? "atelier.carte.musique" : "atelier.carte.identifies")} testId="ligne-musique"
                  valeur={!estReel ? court(post.metricool!.identifications.join(", ")) : post.metricool!.musique === null ? t("atelier.envoiMetricool.sansMusique") : `${post.metricool!.musique?.titre ?? t("atelier.envoiMetricool.proposee")}${volumeMusique === 100 ? "" : ` · ${volumeMusique} %`}`}>
                  <ChoixMetricool postId={post.id} carte={post.metricool!} estReel={estReel} sansMusique={retirees.includes("musique")} onChange={onChange} />
                </LigneOption>
              );
              if (l === "script") return (
                <LigneOption key={l} icone={FileText} titre={t("articles.script.titre")} valeur={script ? script.slice(0, 60) : t("atelier.carte.aucun")} testId="ligne-script">
                  {/* Script collé et légende vide : la semaine se relit, Naya écrit la légende. */}
                  <ChampScript postId={post.id} initial={post.script ?? ""} onFini={() => { void onChange(); }} />
                  <DerouleReel postId={post.id} />
                </LigneOption>
              );
              if (l === "commentaire") return (
                <LigneOption key={l} icone={MessageCircle} titre={t("atelier.premierCommentaire")} valeur={court(commentaire)} testId="ligne-commentaire">
                  <Textarea ref={zoneCommentaire} id={`commentaire-${post.id}`} aria-label={t("atelier.premierCommentaire")} rows={3} className="text-sm" disabled={!modifiable} maxLength={2200}
                    value={commentaire} onChange={(e) => setCommentaire(e.target.value)}
                    placeholder={t("atelier.premierCommentaireAide")}
                    onBlur={(e) => { if (e.target.value.trim() !== (post.premierCommentaire ?? "")) void changerChamp({ premierCommentaire: e.target.value }); }} />
                  {modifiable && (
                    <TextesEnregistres zone={zoneCommentaire} valeur={commentaire} projectId={post.projectId} reseau={post.platform} testId="textes-commentaire-atelier"
                      onChange={(v) => { const c = v.slice(0, 2200); setCommentaire(c); void changerChamp({ premierCommentaire: c }); }} />
                  )}
                </LigneOption>
              );
              if (l === "collaborateurs") return (
                <LigneOption key={l} icone={UserPlus} titre={t("atelier.collaborateurs")} valeur={court((post.collaborateurs ?? []).join(", "))} testId="ligne-collaborateurs">
                  <Input id={`collab-${post.id}`} aria-label={t("atelier.collaborateurs")} className="h-10 text-sm" disabled={!modifiable}
                    key={`k-${(post.collaborateurs ?? []).join(",")}`} defaultValue={(post.collaborateurs ?? []).join(", ")}
                    placeholder={t("atelier.collaborateursAide")} onBlur={(e) => changerCollaborateurs(e.target.value)} />
                </LigneOption>
              );
              if (l === "reseau") return (
                // Un sondage sans ses choix, une épingle sans tableau ne partent pas : ouverts d'emblée.
                <LigneOption key={`${l}-${format}`} icone={SlidersHorizontal} titre={t("atelier.carte.optionsReseau", { reseau: nomReseau(post.platform) })} ouverteDabord={format === "poll" || reseau === "pinterest"} testId="ligne-reseau">
                  <OptionsDuReseau postId={post.id} reseau={post.platform} format={format} titreCarte={post.title} options={post.optionsReseau}
                    retirees={retirees} parMetricool={parMetricool} modifiable={modifiable} onEnregistrer={(o) => void changerChamp({ optionsReseau: o })} />
                </LigneOption>
              );
              return (
                <LigneOption key={l} icone={Settings2} titre={t("atelier.carte.plus")} testId="ligne-plus">
                  {reseau === "instagram" && formatPublie !== "story" && genresMedias.includes("image") && (
                    <div className="space-y-1">
                      <Label htmlFor={`alt-${post.id}`} className="text-xs">{t("atelier.texteAlternatif")}</Label>
                      <Textarea id={`alt-${post.id}`} rows={2} className="text-sm" disabled={!modifiable} maxLength={ALT_TEXTE_MAX}
                        key={`a-${post.texteAlternatif ?? ""}`} defaultValue={post.texteAlternatif ?? ""}
                        placeholder={t("atelier.texteAlternatifAide")}
                        onBlur={(e) => { if (e.target.value.trim() !== (post.texteAlternatif ?? "")) void changerChamp({ texteAlternatif: e.target.value }); }} />
                    </div>
                  )}
                  {/* Un Reel d'essai n'est pas dans le fil : la question ne se pose pas. */}
                  {reseau === "instagram" && estReel && formatPublie !== "trial_reel" && (
                    <div className="space-y-1">
                      <Label className="text-xs">{t("atelier.reelDansLeFil")}</Label>
                      <Select disabled={!modifiable} value={vu.reelDansLeFil == null ? "defaut" : vu.reelDansLeFil ? "oui" : "non"}
                        onValueChange={(v) => void changerChamp({ reelDansLeFil: v === "defaut" ? null : v === "oui" })}>
                        <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="defaut">{t("atelier.reelDansLeFilDefaut")}</SelectItem>
                          <SelectItem value="oui">{t("atelier.reelDansLeFilOui")}</SelectItem>
                          <SelectItem value="non">{t("atelier.reelDansLeFilNon")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {/* Par Metricool, la musique se choisit dans le top du jour (plus haut). */}
                  {reseau === "instagram" && estReel && !post.metricool && (
                    <div className="space-y-1">
                      <Label htmlFor={`audio-${post.id}`} className="text-xs">{t("atelier.nomAudio")}</Label>
                      <Input id={`audio-${post.id}`} className="h-10 text-sm" disabled={!modifiable} maxLength={NOM_AUDIO_MAX}
                        key={`n-${post.nomAudio ?? ""}`} defaultValue={post.nomAudio ?? ""} placeholder={t("atelier.nomAudioAide")}
                        onBlur={(e) => { if (e.target.value.trim() !== (post.nomAudio ?? "")) void changerChamp({ nomAudio: e.target.value }); }} />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="flex min-h-10 items-center gap-2.5 text-sm">
                      <Switch disabled={!modifiable} checked={vu.finirSurTelephone === true} data-testid="finir-sur-telephone"
                        onCheckedChange={(v) => void changerChamp({ finirSurTelephone: v })} />
                      {t("atelier.finirSurTelephone")}
                    </label>
                    <p className="text-[12px] text-muted-foreground">{t("atelier.finirSurTelephoneAide")}</p>
                  </div>
                </LigneOption>
              );
            })}
          </section>

          <ValidationPost postId={post.id} siActive />
        </div>

        <aside className={cn("min-w-0", enPanneau ? "lg:sticky lg:top-6 lg:self-start" : "xl:sticky xl:top-6 xl:self-start")}>
          <ApercuPost key={format} reseau={reseau} format={format} medias={post.medias} texte={post.etat === "a_rediger" && texte === post.body ? "" : texte} nom={post.projet ?? nomReseau(post.platform)}
            instantMs={apercuMs} couvertureUrl={lignes.includes("couverture") && !retirees.includes("couverture") ? vu.couvertureUrl : null} redaction={enRedaction || occupe === "refaire"} />
        </aside>
      </div>

      {modifiable && (
        <footer className={cn("sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border bg-card px-5 py-3.5 sm:px-7", !enPanneau && "rounded-b-2xl")} data-testid="pied-carte">
          <div className="min-w-0 flex-1 basis-56 text-[13px] leading-snug text-muted-foreground" aria-live="polite">
            {manques.length > 0 && !enRedaction ? (
              <ul className="space-y-0.5 text-naya-alerte">{manques.map((m) => m === "texte" && attendNotes ? <li key={m} className="text-muted-foreground">{t("salons.posts.etat.attend_notes")}</li> : <li key={m}>{t(m === "visuel" && !formatsDu(post.platform).includes("text") ? "atelier.carte.visuelManque" : `atelier.manques.${m}`)}</li>)}</ul>
            ) : <p>{suite}</p>}
            {/* Une story pas sortie garde sa journée : son heure passée n'est ni un retard ni un manqué. */}
            {storyDuJour({ postFormat: format, scheduledFor: date }, new Date()) && (
              <p data-testid="story-du-jour">
                {/* Pas encore validée sur un projet Metricool : elle se publiera à la main. */}
                {t(post.metricool && post.metricool.etat === null ? "atelier.storyDuJourMetricool" : "atelier.storyDuJour")}
              </p>
            )}
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Popover open={dateOuverte} onOpenChange={setDateOuverte}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" aria-label={t("atelier.carte.changerDate", { quand: quandPublie })} data-testid="date-carte"
                  className={cn("min-h-11 flex-1 whitespace-nowrap rounded-full px-3 text-[13px] font-normal sm:flex-none sm:px-4 sm:text-sm", manques.includes("date") && "border-naya-alerte text-naya-alerte")}>
                  <CalendarClock className="mr-2 h-4 w-4" /><span className="first-letter:uppercase">{quandCourt}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(92vw,360px)] space-y-3">
                <div className="space-y-1">
                  <Label htmlFor={`date-${post.id}`} className="text-xs">{t("atelier.date")}</Label>
                  <Input id={`date-${post.id}`} type="datetime-local" className="h-10 text-sm"
                    key={date} defaultValue={versChampLocal(date)} onBlur={(e) => { if (e.target.value !== versChampLocal(date)) void changerDate(e.target.value); }} />
                </div>
                <MeilleursCreneaux projectId={post.projectId} reseau={post.platform} disabled={occupe !== null} onChoisir={(d) => { void changerDate(d); setDateOuverte(false); }} />
              </PopoverContent>
            </Popover>
            <Button className="min-h-11 flex-1 rounded-full px-6 sm:flex-none" title={t("atelier.raccourciValider")} onClick={() => { void lancerValidation(); }} disabled={occupe !== null || enRedaction || manques.length > 0} data-testid="valider-carte">
              {occupe === "valider" && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {t(!seul ? "atelier.valider" : enBrouillon ? "atelier.carte.envoyerBrouillon" : "atelier.carte.programmer")}
            </Button>
          </div>
        </footer>
      )}
    </article>
  );
}
