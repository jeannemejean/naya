import { jourAffiche } from "@/lib/date-affichee";
import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import { fetchJson } from '@/lib/fetchJson';
import { tenterUneFois } from '@/lib/one-shot-guard';
import { mediasDuPost, estVideo, formatNouveauPost, type MediaDuPost } from "./content-calendar-medias";
import ProgrammationPost from "@/components/content/ProgrammationPost";
import GestionPost from "@/components/content/GestionPost";
import ValidationPost, { BadgeValidation } from "@/components/validation/ValidationPost";
import CorbeillePosts from "@/components/content/CorbeillePosts";
import Bibliotheque from "@/components/content/Bibliotheque";
import Autolistes from "@/components/content/Autolistes";
import ApercuInstagram from "@/components/content/ApercuInstagram";
import { PanneauMeilleuresHeures } from "@/components/content/MeilleuresHeures";
import ActionsGroupees from "@/components/content/ActionsGroupees";
import { GestionGroupesMarques, marquesDuGroupe, useGroupesMarques } from "@/components/groupes/GroupesMarques";
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from 'react-i18next';
import { throwApiError, translateError } from '@/lib/api-error';
import { Calendar, dateFnsLocalizer } from 'react-big-calendar';
import withDragAndDrop from 'react-big-calendar/lib/addons/dragAndDrop';
import { format } from 'date-fns/format';
import { parse } from 'date-fns/parse';
import { startOfWeek } from 'date-fns/startOfWeek';
import { getDay } from 'date-fns/getDay';
import { enUS } from 'date-fns/locale/en-US';
import { fr } from 'date-fns/locale/fr';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Calendar as CalendarIcon, List, Search, Settings, Check, X, ExternalLink, Image, Upload, Trash2, ChevronLeft, ChevronRight, ChevronDown, Sparkles, Lightbulb, RefreshCw, Target, ThumbsDown, PenLine, Library, LayoutGrid, Repeat, Clock, Layers, MoreHorizontal, ClipboardPaste } from 'lucide-react';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';

import Sidebar from '@/components/sidebar';
import OngletsEspace from '@/components/navigation/OngletsEspace';
import { SocialComposer } from '@/components/SocialComposer';
import { ImportCalendrier } from '@/components/content/import-calendrier';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { BoutonFichiers } from '@/components/BoutonFichiers';
import MediasFenetre from '@/components/content/MediasFenetre';
import { deposerDansMediatheque } from '@/lib/mediatheque';
import { formatMontre } from '@shared/options-reseau';
import { etatPost } from '@shared/atelier';
import { pastillePublication } from '@shared/programmation';
import { lundiDuPost } from './atelier/navigation';

import type { Content, ContentReception, SocialAccount, MediaLibrary, TargetPersona, PersonaAnalysisResult, Project } from '@shared/schema';
import { PLATFORMS, CONTENT_TYPES } from './content-calendar-platforms';
import { reseauDuCalendrier } from './content-calendar-reseau';
import { demanderTexte } from './content-calendar-texte';
import VersionsPost, { CasesReseaux } from '@/components/content/VersionsPost';
import { ajouterVersions, lireReseauxDuProjet, liste, postCharge } from '@/lib/versions-post';
import { formatPermis, nomReseau, reseauDe } from '@shared/formats-reseaux';
import { normalizeReceptionImportErrors, type ReceptionImportRawError } from '@/lib/reception-import-errors';
import { apiRequest } from '@/lib/queryClient';
import RefusPostModal from '@/components/refus-post-modal';
import { useRefuserPost } from '@/hooks/useRefuserPost';
import CarteRetenir from '@/components/regles/CarteRetenir';
import type { PropositionVue } from '@shared/agent';
import { postRefusable } from '@/lib/refus-post';
import { cleRefusModification } from '@/lib/refus-modification';
import { estCleAtelier } from '@/pages/atelier/api';
import { estExterne } from '@shared/posts-externes';
import { LIMITE_CONTENUS_PAGE, plafondAtteint } from './content-calendar-limit';
const locales = { 'en-US': enUS, fr };

// Semaine du lundi au dimanche, comme le reste de Naya.
const localizer = dateFnsLocalizer({
 format, parse, getDay, locales,
 startOfWeek: (d: Date) => startOfWeek(d, { weekStartsOn: 1 }),
});

const DragAndDropCalendar = withDragAndDrop(Calendar);

interface ContentEvent {
 id: number;
 title: string;
 start: Date;
 end: Date;
 resource: Content;
}

interface PostFormData {
 title: string;
 body: string;
 platform: string;
 contentType: string;
 pillar: string;
 goal: string;
 // Intention (Fil 3) : "awareness" | "consideration" | "conversion" | '' (non renseignée
 // dans le formulaire → envoyée comme `null`, jamais devinée). Ne pas confondre avec `goal`
 // ci-dessus, qui est un champ libre requis, distinct de l'intention.
 intent: string;
 contentStatus: string;
 scheduledFor?: Date;
}

type StrategyReportResponse = {
 id: number;
 weeklyFocus: string;
 insights: string[];
 recommendations: string[];
 nextWeekPlan: Record<string, string>;
};

const GOALS = [
 { value: 'visibility', label: 'Visibility' },
 { value: 'trust', label: 'Trust Building' },
 { value: 'conversion', label: 'Conversion' },
 { value: 'engagement', label: 'Engagement' },
];

// Intention (Fil 3) : contre quoi la réception de ce contenu sera jugée. `none` est le
// sentinel UI pour « non renseigné » — jamais envoyé tel quel à l'API (converti en `null`).
const INTENTS = [
 { value: 'none', i18nKey: 'contentCalendar.intent.unset' },
 { value: 'awareness', i18nKey: 'contentCalendar.intent.awareness' },
 { value: 'consideration', i18nKey: 'contentCalendar.intent.consideration' },
 { value: 'conversion', i18nKey: 'contentCalendar.intent.conversion' },
];

const CONTENT_STATUS_STEPS = ['idea', 'draft', 'ready', 'published'] as const;
type ContentStatusStep = typeof CONTENT_STATUS_STEPS[number];


const CONTENT_STATUS_COLORS: Record<ContentStatusStep, string> = {
 idea: 'bg-[rgb(var(--ton-jaune-rgb)/0.20)] text-[color:var(--sulphur-texte)] border-[rgb(var(--ton-jaune-rgb)/0.35)]',
 draft: 'bg-[rgb(var(--ton-bleu-rgb)/0.20)] text-[color:var(--salvia-texte)] border-[rgb(var(--ton-bleu-rgb)/0.35)]',
 ready: 'bg-naya-olive-10 text-naya-olive border-naya-olive-18',
 published: 'bg-[rgb(var(--ton-rose-rgb)/0.20)] text-[color:var(--mauve-texte)] border-[rgb(var(--ton-rose-rgb)/0.35)]',
};

const formatFileSize = (bytes: number): string => {
 if (bytes === 0) return '0 Bytes';
 const k = 1024;
 const sizes = ['Bytes', 'KB', 'MB', 'GB'];
 const i = Math.floor(Math.log(bytes) / Math.log(k));
 return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// Le champ `collision` lu ci-dessous vient de POST /api/content et PATCH /api/content/:id
// (voir server/services/brand-links/collision.ts, `Collision`) : { marque, scheduledFor,
// pourquoi } — validé champ par champ plus bas plutôt que typé, la valeur venant du réseau.
/**
 * Le texte de l'alerte de collision : sobre, factuel, jamais un reproche — elle décrit
 * ce qui a été trouvé et laisse l'utilisatrice décider, le contenu étant déjà écrit
 * quand elle s'affiche. Rend `null` sur une forme inattendue (champs absents ou du
 * mauvais type) : sur une réponse mal formée, on n'affiche rien plutôt que d'afficher
 * une phrase à moitié vraie, et surtout jamais une affirmation qu'il n'y a pas de collision.
 */
function messageCollision(brut: unknown): { titre: string; description: string } | null {
 if (!brut || typeof brut !== 'object') return null;
 const { marque, scheduledFor, pourquoi } = brut as Record<string, unknown>;
 if (typeof marque !== 'string' || !marque.trim()) return null;
 if (typeof pourquoi !== 'string' || !pourquoi.trim()) return null;
 const date = typeof scheduledFor === 'string' ? new Date(scheduledFor) : null;
 const dateLisible = date && !isNaN(date.getTime()) ? format(date, 'd MMMM', { locale: fr }) : null;
 const lieu = dateLisible ? `le ${dateLisible} sur « ${marque.trim()} »` : `sur « ${marque.trim()} »`;
 return {
 titre: 'Angle proche sur une marque liée',
 description: `Un contenu déjà programmé ${lieu} couvre un angle proche : ${pourquoi.trim()}`,
 };
}

interface ContentCalendarProps {
 onSearchClick?: () => void;
}

// État de publication sur la carte : programmé, en cours, publié par Naya, ou en échec.
function PastillePublication({ item }: { item: Content }) {
 const { t } = useTranslation();
 const pastille = pastillePublication(item as any);
 if (!pastille) return null;
 const ton = {
 publie: 'bg-naya-olive-10 text-naya-olive',
 echec: 'bg-[rgb(var(--ton-rose-rgb)/0.15)] text-[color:var(--erreur-texte)]',
 enCours: 'bg-naya-olive-10 text-naya-olive-70',
 programme: 'bg-naya-olive text-white',
 }[pastille];
 return <span className={`text-[10px] px-1.5 py-0.5 rounded ${ton}`}>{t(`programmation.pastille.${pastille}`)}</span>;
}

// Vignettes des visuels d'un post sur sa carte (les quatre premiers, puis « +n »).
function VignettesMedias({ medias }: { medias: MediaDuPost[] }) {
 if (medias.length === 0) return null;
 const visibles = medias.slice(0, 4);
 const reste = medias.length - visibles.length;
 return (
 <div className="flex items-center gap-1 mb-2">
 {visibles.map(m => (
 <div key={`${m.id}-${m.url}`} className="w-9 h-9 rounded overflow-hidden border border-naya-olive-18 bg-naya-olive-06 flex-shrink-0">
 {estVideo(m)
 ? <video src={m.url} className="w-full h-full object-cover" muted />
 : <img src={m.url} alt="" loading="lazy" className="w-full h-full object-cover" />}
 </div>
 ))}
 {reste > 0 && <span className="text-xs text-naya-olive-55 ml-1">+{reste}</span>}
 </div>
 );
}

export default function ContentCalendar({ onSearchClick }: ContentCalendarProps) {
 const { t, i18n } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const [location, navigate] = useLocation();

 // Parse ?campaignId= deep link
 const urlCampaignId = useMemo(() => {
 const params = new URLSearchParams(window.location.search);
 const v = params.get('campaignId');
 return v ? Number(v) : null;
 }, [location]);

 const [view, setView] = useState<'pipeline' | 'calendar' | 'accounts' | 'media'>('pipeline');
 const [campaignFilter, setCampaignFilter] = useState<number | null>(null);
 const [searchQuery, setSearchQuery] = useState('');
 const [showCreateDialog, setShowCreateDialog] = useState(false);
 const [showComposer, setShowComposer] = useState(false);
 const [selectedPost, setSelectedPost] = useState<Content | null>(null);
 // Le post ouvert au moment où le serveur répond : peut-être plus celui qui a été enregistré.
 const postOuvert = useRef<number | null>(null);
 postOuvert.current = selectedPost?.id ?? null;
 // Actions groupées (vue pipeline) : les posts cochés, et la corbeille.
 const [selection, setSelection] = useState<number[]>([]);
 const [showCorbeille, setShowCorbeille] = useState(false);
 // Bibliothèque (textes enregistrés, modèles) et aperçu de la grille Instagram de la marque.
 const [showBibliotheque, setShowBibliotheque] = useState(false);
 const [showAutolistes, setShowAutolistes] = useState(false);
 const [showImportCalendrier, setShowImportCalendrier] = useState(false);
 const [showApercuInstagram, setShowApercuInstagram] = useState(false);
 // Meilleures heures pour publier (lot 7) : grille jour × heure du réseau choisi.
 const [showMeilleuresHeures, setShowMeilleuresHeures] = useState(false);
 const [showStrategyRecs, setShowStrategyRecs] = useState(false);
 const [formData, setFormData] = useState<PostFormData>({
 title: '',
 body: '',
 platform: 'instagram',
 contentType: 'post',
 pillar: '',
 goal: 'engagement',
 intent: '',
 contentStatus: 'idea',
 });

 const { data: projects = [] } = useQuery<Project[]>({ queryKey: ['/api/projects?limit=200'] });
 const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
 // Groupe de marques (lot 9) : quand il est choisi, le calendrier montre toutes ses marques ;
 // `selectedProjectId` reste la marque des nouveaux posts (une marque du groupe).
 const [selectedGroupeId, setSelectedGroupeId] = useState<number | null>(null);
 const { data: groupes = [] } = useGroupesMarques();
 const groupe = selectedGroupeId != null ? groupes.find(g => g.id === selectedGroupeId) ?? null : null;
 const marquesGroupe = useMemo(() => marquesDuGroupe(groupe, projects), [groupe, projects]);
 const marqueDe = (id: number | null | undefined) => projects.find(p => p.id === id);

 useEffect(() => {
 if (projects.length > 0 && selectedProjectId === null) {
 const primary = projects.find(p => p.isPrimary) || projects[0];
 setSelectedProjectId(primary.id);
 }
 }, [projects, selectedProjectId]);

 // Apply campaign filter from URL on mount
 useEffect(() => {
 if (urlCampaignId) setCampaignFilter(urlCampaignId);
 }, [urlCampaignId]);

 const selectedProject = projects.find(p => p.id === selectedProjectId);

 // Un groupe disparu (supprimé ailleurs) : retour à la marque. Une marque hors du groupe choisi :
 // la première du groupe devient la marque des nouveaux posts.
 useEffect(() => {
 if (selectedGroupeId != null && groupes.length > 0 && !groupe) setSelectedGroupeId(null);
 }, [selectedGroupeId, groupes, groupe]);
 useEffect(() => {
 if (groupe && marquesGroupe.length > 0 && !marquesGroupe.some(m => m.id === selectedProjectId)) setSelectedProjectId(marquesGroupe[0].id);
 }, [groupe, marquesGroupe, selectedProjectId]);

 const now = new Date();
 const currentWeek = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-W' + Math.ceil(now.getDate() / 7);

 const { data: content = [], isLoading } = useQuery<Content[]>({
 queryKey: ['/api/content', selectedGroupeId != null ? `groupe-${selectedGroupeId}` : selectedProjectId, campaignFilter],
 queryFn: () => {
 const params = new URLSearchParams();
 if (selectedGroupeId != null) params.set('groupeId', String(selectedGroupeId));
 else if (selectedProjectId) params.set('projectId', String(selectedProjectId));
 if (campaignFilter) params.set('campaignId', String(campaignFilter));
 // Le plafond serveur est maintenant explicite (voir server/routes.ts) : on
 // demande ce qu'il accepte au maximum, plutôt que le défaut silencieux de 50.
 params.set('limit', String(LIMITE_CONTENUS_PAGE));
 return fetchJson(`/api/content?${params}`);
 },
 enabled: !!selectedProjectId || selectedGroupeId != null,
 });

 // `true` seulement quand la réponse rend EXACTEMENT le plafond demandé — signe
 // qu'il a mordu, pas une estimation. Voir content-calendar-limit.ts.
 const plafondContenuAtteint = plafondAtteint(content.length);

 const { data: strategyReport } = useQuery<StrategyReportResponse | null>({
 queryKey: ['/api/strategy/report', selectedProjectId, currentWeek],
 queryFn: async () => {
 if (!selectedProjectId) return null;
 const res = await apiRequest('GET', `/api/strategy/report?week=${currentWeek}&projectId=${selectedProjectId}`);
 const data = await res.json();
 return data && data.id ? data : null;
 },
 enabled: !!selectedProjectId,
 });

 // « Il sort aussi sur » : les autres réseaux d'un nouveau post. Naya y crée sa version, remplie pareil.
 const [aussiSur, setAussiSur] = useState<string[]>([]);
 const { data: reseauxDuProjet = [] } = useQuery({
 queryKey: ['/api/content/reseaux-du-projet', selectedProjectId],
 queryFn: () => lireReseauxDuProjet(selectedProjectId),
 enabled: showCreateDialog && !selectedPost,
 });
 const autresReseaux = !selectedPost && reseauDe(formData.platform) && ['post', 'story'].includes(formData.contentType)
 ? reseauxDuProjet.filter(r => r.reseau !== reseauDe(formData.platform) && (formData.contentType !== 'story' || formatPermis(r.reseau, 'story')))
 : [];
 /** Les réseaux où le post existe, et s'il en manque un (le post, lui, est créé). */
 const creerVersions = async (id: number): Promise<{ noms: string[]; incomplet: boolean }> => {
 const voulus = aussiSur.filter(r => autresReseaux.some(a => a.reseau === r));
 if (!voulus.length) return { noms: [], incomplet: false };
 try {
 const { crees } = await ajouterVersions(id, voulus);
 return { noms: crees.map(c => c.nom), incomplet: crees.length < voulus.length };
 } catch { return { noms: [], incomplet: true }; }
 };

 // L'atelier garde ses semaines en mémoire : sans ça, il montrerait encore l'ancien état du post.
 const rafraichirAtelier = () => void queryClient.invalidateQueries({ predicate: (q) => estCleAtelier(q.queryKey) });

 const createContentMutation = useMutation({
 mutationFn: async (data: PostFormData) => {
 const cree = await fetchJson<any>('/api/content', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 // '' (non renseignée dans le formulaire) devient `null` : jamais une chaîne vide en
 // base, jamais une intention devinée.
 body: JSON.stringify({ ...data, ...visuelsACreer(), intent: data.intent || null, projectId: selectedProjectId }),
 });
 return { ...cree, versions: await creerVersions(cree.id) };
 },
 onSuccess: (data, form) => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 rafraichirAtelier();
 setShowCreateDialog(false);
 resetForm();
 // L'alerte de collision (Tâche 7 : POST /api/content peut rendre un champ `collision`)
 // s'ajoute en description du toast de succès existant — elle ne bloque rien, le
 // contenu est déjà créé. `messageCollision` rend `null` sans lien ni collision, la
 // description reste alors absente comme avant ce chantier.
 const collision = messageCollision((data as any)?.collision);
 const { noms, incomplet } = data.versions as { noms: string[]; incomplet: boolean };
 toast({
 title: noms.length ? t('versionsPost.cree', { reseaux: liste([nomReseau(form.platform), ...noms], i18n.language) }) : t('contentCalendar.contentCreated'),
 description: [incomplet ? t('versionsPost.creationIncomplete') : null, collision?.description].filter(Boolean).join(' ') || undefined,
 });
 },
 onError: () => {
 toast({ title: t('contentCalendar.failedToCreate'), variant: 'destructive' });
 },
 });

 const updateContentMutation = useMutation({
 mutationFn: ({ id, data }: { id: number; data: Partial<Content> }) =>
 fetch(`/api/content/${id}`, {
 method: 'PATCH',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(data),
 }).then(async (res) => {
 // Refus du serveur (post publié ou en train de partir) : une erreur, jamais un faux succès.
 if (!res.ok) {
 const refus = await res.json().catch(() => ({}));
 throw Object.assign(new Error(refus?.message || 'update_failed'), { detail: refus?.detail });
 }
 return res.json();
 }),
 onError: (e: unknown) => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 const m = e instanceof Error ? e.message : '';
 // `detail` : la phrase de Metricool quand il n'a pas pu retirer le post.
 const detail = (e as { detail?: unknown })?.detail;
 toast({ title: t(cleRefusModification(m)), description: typeof detail === 'string' ? detail : undefined, variant: 'destructive' });
 },
 onSuccess: (data) => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 rafraichirAtelier();
 // Alerte de collision : informative, jamais bloquante — la mise à jour (donc une
 // reprogrammation éventuelle) est déjà appliquée quand ce toast s'affiche. Rien ne
 // s'affiche si le serveur n'a rien trouvé, ou si la réponse n'a pas la forme attendue.
 const collision = messageCollision((data as any)?.collision);
 if (collision) {
 toast({ title: collision.titre, description: collision.description, variant: 'info' });
 }
 },
 });

 // Supprimer = mettre à la corbeille (restaurable 30 jours). Un post en train de partir est refusé.
 const deleteContentMutation = useMutation({
 mutationFn: (id: number) =>
 fetch(`/api/content/${id}`, { method: 'DELETE' }).then(async (res) => {
 if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message || 'delete_failed');
 return res.json();
 }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 toast({ title: t('gestionPost.misALaCorbeille') });
 },
 onError: (e: unknown) => {
 const m = e instanceof Error ? e.message : '';
 toast({ title: t(m === 'publication_en_cours' ? 'gestionPost.enCours' : 'gestionPost.corbeille.erreur'), variant: 'destructive' });
 },
 });

 const [regeneratingId, setRegeneratingId] = useState<number | null>(null);
 const [regenerateFeedback, setRegenerateFeedback] = useState('');
 const [showRegenerateFor, setShowRegenerateFor] = useState<number | null>(null);

 const regenerateMutation = useMutation({
 mutationFn: ({ id, feedback }: { id: number; feedback: string }) =>
 fetch(`/api/content/${id}/regenerate`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 credentials: 'include',
 body: JSON.stringify({ feedback }),
 }).then(async res => {
 if (!res.ok) throw new Error('Erreur lors de la régénération');
 return res.json();
 }),
 onMutate: ({ id }) => setRegeneratingId(id),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 setShowRegenerateFor(null);
 setRegenerateFeedback('');
 setRegeneratingId(null);
 toast({ title: 'Post régénéré avec un nouvel angle' });
 },
 onError: () => {
 setRegeneratingId(null);
 toast({ title: 'Impossible de régénérer le post', variant: 'destructive' });
 },
 });

 const { data: socialAccounts = [] } = useQuery({
 queryKey: ['/api/social-accounts'],
 queryFn: () => fetchJson<any[]>('/api/social-accounts'),
 });

 const connectAccountMutation = useMutation({
 mutationFn: (data: { platform: string; accessToken: string; accountId: string; accountName: string }) =>
 fetchJson<any>('/api/social-accounts', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify(data),
 }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/social-accounts'] });
 toast({ title: t('contentCalendar.accountConnected') });
 },
 onError: () => {
 toast({ title: t('contentCalendar.failedToCreate'), variant: 'destructive' });
 },
 });

 const disconnectAccountMutation = useMutation({
 mutationFn: (id: number) =>
 fetchJson<any>(`/api/social-accounts/${id}`, { method: 'DELETE' }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/social-accounts'] });
 toast({ title: t('contentCalendar.accountDisconnected') });
 },
 });

 const { data: mediaLibrary = [], isLoading: mediaLoading } = useQuery({
 queryKey: ['/api/media-library'],
 queryFn: () => fetchJson<any[]>('/api/media-library'),
 });
 // Les visuels de la fenêtre ouverte : ceux du post, ou ceux posés sur un post pas encore enregistré.
 const [visuelsNouveau, setVisuelsNouveau] = useState<MediaDuPost[]>([]);
 const [envoiVisuels, setEnvoiVisuels] = useState(false);
 const visuelsACreer = () => ({
 mediaIds: visuelsNouveau.map(m => m.id),
 postFormat: formatNouveauPost(formData.platform, formData.contentType, visuelsNouveau.map(m => (estVideo(m) ? 'video' : 'image'))),
 });
 const visuelsOuverts = selectedPost ? mediasDuPost(selectedPost as any, mediaLibrary) : visuelsNouveau;
 const apercuMedia = visuelsOuverts.find(m => !estVideo(m))?.url;
 const etatOuvert = selectedPost ? etatPost(selectedPost as any) : null;
 const changerVisuels = async (medias: MediaDuPost[], format?: string) => {
 if (!selectedPost) { setVisuelsNouveau(medias); return; }
 const id = selectedPost.id;
 // La médiathèque d'abord : c'est elle qui donne l'image d'un numéro.
 await queryClient.invalidateQueries({ queryKey: ['/api/media-library'] });
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 const ancien = medias.find(m => m.id === 0);
 setSelectedPost(p => (p && p.id === id ? {
 ...p, mediaIds: medias.filter(m => m.id !== 0).map(m => m.id), mediaUrl: ancien?.url ?? null, ...(format ? { postFormat: format } : {}),
 } as any : p));
 };

 const [envoiMedias, setEnvoiMedias] = useState<{ fait: number; total: number } | null>(null);
 const ajouterALaMediatheque = async (fichiers: File[]) => {
 try {
 for (const [n, f] of fichiers.entries()) {
 setEnvoiMedias({ fait: n, total: fichiers.length });
 await deposerDansMediatheque(f);
 }
 toast({ title: t('contentCalendar.mediaUploaded') });
 } catch (e: any) {
 toast({ title: t(`atelier.erreurs.${e?.message}`, { defaultValue: t('atelier.erreurs.inconnue') }), variant: 'destructive' });
 } finally {
 // Ce qui est déjà rangé se voit, même si la suite a échoué.
 setEnvoiMedias(null);
 queryClient.invalidateQueries({ queryKey: ['/api/media-library'] });
 }
 };

 const deleteMediaMutation = useMutation({
 mutationFn: (id: number) =>
 fetchJson<any>(`/api/media-library/${id}`, { method: 'DELETE' }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/media-library'] });
 toast({ title: t('contentCalendar.mediaDeleted') });
 },
 });

 const { data: personaResult } = useQuery<PersonaAnalysisResult | null>({
 queryKey: ['/api/persona/my-persona'],
 });
 const { data: targetPersonas = [] } = useQuery<TargetPersona[]>({
 queryKey: ['/api/persona/target-personas', selectedProjectId],
 queryFn: () => {
 const url = selectedProjectId
 ? `/api/persona/target-personas?projectId=${selectedProjectId}`
 : '/api/persona/target-personas';
 return fetchJson(url);
 },
 });

 // « Générer par IA » : le texte arrive dans le formulaire, enregistré seulement ensuite. Le jeton
 // change dès qu'on ferme ou change de post : un texte arrivé trop tard n'entre jamais dans un autre.
 const [jeton, setJeton] = useState(0);
 const jetonTexte = useRef(jeton);
 jetonTexte.current = jeton;
 const [texteAvant, setTexteAvant] = useState<string | null>(null);
 useEffect(() => { setJeton(n => n + 1); setTexteAvant(null); }, [selectedPost?.id, showCreateDialog]);
 const generateContentMutation = useMutation({
 mutationFn: ({ postId, form }: { jeton: number; postId: number | null; form: PostFormData }) =>
 demanderTexte({ postId, projectId: selectedProjectId, form }),
 onSuccess: (data, { jeton, form }) => {
 if (jeton !== jetonTexte.current) return;
 setTexteAvant(form.body.trim() ? form.body : null);
 setFormData(prev => ({ ...prev, ...data }));
 toast({ title: t('contentCalendar.aiContentGenerated') });
 },
 onError: (e: Error, { jeton }) => {
 if (jeton !== jetonTexte.current) return;
 toast({ title: t(`atelier.erreurs.${e.message}`, { defaultValue: t('common.gesteRate') }), variant: 'destructive' });
 },
 });
 const texteEnCours = generateContentMutation.isPending && generateContentMutation.variables?.jeton === jeton;

 // Porte l'alerte de collision entre la création « créer et publier » (qui la reçoit
 // dans la réponse de POST /api/content) et publishContentMutation (seul endroit de ce
 // chemin qui affiche un toast de succès) — TOAST_LIMIT === 1 (client/src/hooks/use-toast.ts)
 // veut qu'un second toast() REMPLACE le premier plutôt que de s'y ajouter, donc les deux
 // faits doivent tenir dans le MÊME toast plutôt que dans deux appels successifs.
 // publishContentMutation n'est mutée que depuis handleCreateAndPublish (vérifié : aucun
 // autre appel de `.mutate()` sur cette mutation dans ce fichier) : cette variable n'est
 // donc jamais lue pour une publication qui ne vient pas de ce chemin.
 const collisionEnAttentePublication = useRef<{ titre: string; description: string } | null>(null);

 const publishContentMutation = useMutation({
 mutationFn: async (contentId: number) => {
 const response = await fetch(`/api/content/${contentId}/publish`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 });
 if (!response.ok) {
 await throwApiError(response, 'content_publish_failed');
 }
 return response.json();
 },
 onSuccess: (data: { platform: string; enCours?: boolean }) => {
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 const collision = collisionEnAttentePublication.current;
 collisionEnAttentePublication.current = null;
 // Vidéo en traitement côté réseau, ou réessai prévu : pas encore publié, on le dit.
 if (data.enCours) { toast({ title: t('contentCalendar.publicationEnCours') }); return; }
 // Alerte de collision, même formulation qu'ailleurs sur ce fichier, ajoutée au SEUL
 // toast de ce chemin plutôt que dans un second appel (voir le commentaire sur la ref
 // ci-dessus) : ne bloque rien (le contenu est déjà publié), ne s'affiche que si
 // `collision` est réellement présent, n'est pas un reproche.
 toast({
 title: t('contentCalendar.contentPublished'),
 description: collision
 ? `${t('contentCalendar.postedTo', { platform: data.platform })}. ${collision.description}`
 : t('contentCalendar.postedTo', { platform: data.platform }),
 });
 },
 onError: (error: unknown) => {
 // La publication a échoué : la collision éventuellement détectée à la création ne
 // concerne plus rien qui vienne d'être publié. On l'efface plutôt que de la laisser
 // s'attacher par erreur à une publication ultérieure sans rapport.
 collisionEnAttentePublication.current = null;
 toast({
 title: t('contentCalendar.failedToPublish'),
 description: translateError(t, error, 'content_publish_failed'),
 variant: 'destructive',
 });
 },
 });

 // ---- Réception (Fil 3) ------------------------------------------------------------
 // Saisie manuelle par contenu + import CSV en masse. Restitution = score contre
 // l'intention + sa raison, jamais un ré-affichage des compteurs saisis.
 const [receptionFor, setReceptionFor] = useState<Content | null>(null);
 const [refusFor, setRefusFor] = useState<Content | null>(null);
 // Naya t'écoute : la règle proposée après un refus expliqué (« Je retiens ça pour la suite ? »).
 const [regleRefus, setRegleRefus] = useState<PropositionVue | null>(null);
 const refuserPost = useRefuserPost((postId, r) => {
 setRefusFor(cur => (cur && cur.id === postId ? null : cur));
 if (r.propositionRegle) setRegleRefus(r.propositionRegle);
 });
 const [receptionForm, setReceptionForm] = useState({ saves: '', shares: '', comments: '', reach: '', measuredAt: '' });
 const [receptionResult, setReceptionResult] = useState<ContentReception | null>(null);
 const [receptionCsv, setReceptionCsv] = useState('');
 const [receptionImportResult, setReceptionImportResult] = useState<{ imported: number; errors: ReceptionImportRawError[] } | null>(null);
 // L'import CSV est GLOBAL : il porte n'importe quel content_id. Il lui faut donc sa propre
 // porte d'entrée — logé dans la fiche d'un contenu, il n'était atteignable qu'en
 // sélectionnant un contenu déjà publié, donc pas du tout sur une base où aucun contenu ne
 // porte publishedAt.
 const [receptionImportOpen, setReceptionImportOpen] = useState(false);

 const openReceptionDialog = (item: Content) => {
 setReceptionFor(item);
 setReceptionForm({ saves: '', shares: '', comments: '', reach: '', measuredAt: format(new Date(), 'yyyy-MM-dd') });
 setReceptionResult(null);
 // L'onglet CSV de cette fiche partage son état avec l'import global : on repart propre,
 // sans le résultat d'un import précédent qui n'a rien à voir avec ce contenu.
 setReceptionCsv('');
 setReceptionImportResult(null);
 };

 const openReceptionImport = () => {
 setReceptionCsv('');
 setReceptionImportResult(null);
 setReceptionImportOpen(true);
 };

 // Ce que Naya a DÉJÀ retenu de ce contenu. Sans cette lecture, rouvrir la fiche d'un
 // contenu déjà mesuré rendait un formulaire vierge, et le chemin CSV — qui ne passe jamais
 // par ce formulaire — ne restituait jamais rien de ce qu'il avait appris. La route
 // GET /api/content/:id/reception existait déjà et n'avait aucun consommateur.
 const { data: receptionHistory = [] } = useQuery<ContentReception[]>({
 queryKey: ['/api/content', receptionFor?.id, 'reception'],
 queryFn: () => fetchJson<ContentReception[]>(`/api/content/${receptionFor!.id}/reception`),
 enabled: !!receptionFor,
 });

 // La mesure qu'on vient de saisir prime sur l'historique relu ; sinon la plus récente (la
 // route les renvoie déjà triées du plus récent au plus ancien). On n'en montre QU'UNE : le
 // verdict du moment, pas une chronique de compteurs.
 const receptionVerdict: ContentReception | null = receptionResult ?? receptionHistory[0] ?? null;

 const receptionMutation = useMutation({
 // Les champs numériques voyagent tels quels (chaîne, éventuellement vide) : la route
 // normalise "" en `null`, jamais un zéro fabriqué. Ne JAMAIS faire `Number(x) || 0` ici.
 mutationFn: async (vars: { contentId: number; platform: string; saves: string; shares: string; comments: string; reach: string; measuredAt: string }) => {
 const res = await fetch(`/api/content/${vars.contentId}/reception`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 platform: vars.platform,
 saves: vars.saves,
 shares: vars.shares,
 comments: vars.comments,
 reach: vars.reach,
 measuredAt: vars.measuredAt,
 }),
 });
 const data = await res.json().catch(() => ({}));
 if (!res.ok) throw new Error(typeof data?.message === 'string' ? data.message : 'reception_failed');
 return data as ContentReception;
 },
 onSuccess: (data) => {
 setReceptionResult(data);
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 queryClient.invalidateQueries({ queryKey: ['/api/content', data.contentId, 'reception'] });
 },
 onError: () => {
 toast({ title: t('contentCalendar.reception.saveFailed'), variant: 'destructive' });
 },
 });

 const receptionImportMutation = useMutation({
 // La route répond toujours 200 (imported/errors) sauf CSV totalement vide, écarté côté
 // client par le bouton désactivé — voir bloc JSX.
 mutationFn: async (csv: string) => {
 const res = await fetch('/api/content/reception/import', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ csv }),
 });
 const data = await res.json().catch(() => ({}));
 if (!res.ok) throw new Error(typeof data?.message === 'string' ? data.message : 'import_failed');
 return data as { imported: number; errors: ReceptionImportRawError[] };
 },
 onSuccess: (data) => {
 setReceptionImportResult(data);
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 // Un import peut avoir mesuré le contenu dont la fiche est ouverte : son verdict doit
 // se rafraîchir, pas rester sur ce qu'il montrait avant.
 if (receptionFor) queryClient.invalidateQueries({ queryKey: ['/api/content', receptionFor.id, 'reception'] });
 },
 onError: () => {
 toast({ title: t('contentCalendar.reception.saveFailed'), variant: 'destructive' });
 },
 });

 // Le panneau d'import CSV, rendu à DEUX endroits — l'onglet de la fiche d'un contenu et la
 // porte d'entrée globale de l'en-tête. Un seul bloc, jamais deux copies à faire diverger.
 const renderReceptionCsvPanel = () => (
 <>
 <div>
 <Label htmlFor="reception-csv">{t('contentCalendar.reception.importCsvLabel')}</Label>
 <Textarea
 id="reception-csv"
 rows={5}
 placeholder={t('contentCalendar.reception.importCsvPlaceholder')}
 value={receptionCsv}
 onChange={(e) => setReceptionCsv(e.target.value)}
 className="font-mono text-xs"
 />
 </div>
 <div className="flex justify-end">
 <Button
 variant="outline"
 disabled={!receptionCsv.trim() || receptionImportMutation.isPending}
 onClick={() => receptionImportMutation.mutate(receptionCsv)}
 >
 {receptionImportMutation.isPending ? t('contentCalendar.reception.importing') : t('contentCalendar.reception.importButton')}
 </Button>
 </div>

 {receptionImportResult && (
 <div className="space-y-2">
 <p className="text-sm text-naya-olive-70">
 {t('contentCalendar.reception.importedCount', { count: receptionImportResult.imported })}
 </p>
 {receptionImportResult.errors.length > 0 && (
 <div className="bg-[rgb(var(--ton-rose-rgb)/0.08)] border border-[rgb(var(--ton-rose-rgb)/0.25)] rounded-lg p-3 space-y-1.5 max-h-40 overflow-y-auto">
 <p className="text-xs text-naya-alerte">{t('contentCalendar.reception.importErrorsTitle')}</p>
 {normalizeReceptionImportErrors(receptionImportResult.errors).map(row => (
 <p key={row.key} className="text-xs text-naya-olive-55">
 {row.kind === 'line'
 ? t('contentCalendar.reception.importErrorLine', { line: row.line })
 : t('contentCalendar.reception.importErrorContent', { contentId: row.contentId, platform: row.platform })}
 {' — '}{row.message}
 </p>
 ))}
 </div>
 )}
 </div>
 )}
 </>
 );

 /**
  * La restitution : le verdict contre l'intention et SA RAISON — jamais un ré-affichage des
  * compteurs saisis, jamais une comparaison entre contenus. Un score `null` est une sortie
  * légitime (portée manquante, intention absente ou illisible), rendue avec le même calme
  * que le cas noté. La raison porte l'emphase dans les DEUX cas : on enseigne, on ne note pas.
  */
 const renderReceptionVerdict = (verdict: ContentReception) => (
 <div className="bg-naya-olive-06 border border-naya-olive-18 rounded-lg p-4 space-y-1.5">
 <p className="text-sm text-naya-olive-70">{t('contentCalendar.reception.resultTitle')}</p>
 {verdict.receivedVsIntentScore === null ? (
 <>
 <p className="text-sm text-naya-olive-55">{t('contentCalendar.reception.noScoreIntro')}</p>
 <p className="text-sm text-foreground">{verdict.rationale}</p>
 </>
 ) : (
 <>
 <p className="text-sm text-naya-olive-55">
 {t('contentCalendar.reception.scoreLine', { score: Math.round(verdict.receivedVsIntentScore * 100) })}
 </p>
 <p className="text-sm text-foreground">{verdict.rationale}</p>
 </>
 )}
 <p className="text-xs text-naya-olive-55 pt-1">
 {t('contentCalendar.reception.measuredOn', { date: format(new Date(verdict.measuredAt), 'dd/MM/yyyy') })}
 </p>
 </div>
 );
 // ---- fin Réception (Fil 3) --------------------------------------------------------

 // Les cochés encore présents (un post supprimé ou d'une autre marque sort de la sélection).
 const selectionVisible = selection.filter(id => content.some((c: Content) => c.id === id));
 const basculerSelection = (id: number) => setSelection(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

 const filteredContent = content.filter((item: Content) => {
 if (searchQuery && !item.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
 !item.body.toLowerCase().includes(searchQuery.toLowerCase())) return false;
 return true;
 });

 const events: ContentEvent[] = filteredContent
 .filter((item: Content) => item.scheduledFor)
 .map((item: Content) => ({
 id: item.id,
 title: item.title,
 start: new Date(item.scheduledFor!),
 end: new Date(new Date(item.scheduledFor!).getTime() + 60 * 60 * 1000),
 resource: item,
 }));

 const resetForm = () => {
 setFormData({
 title: '', body: '', platform: 'instagram', contentType: 'post',
 pillar: '', goal: 'engagement', intent: '', contentStatus: 'idea',
 });
 setSelectedPost(null);
 setVisuelsNouveau([]);
 setAussiSur([]);
 setShowStrategyRecs(false);
 };

 const handleCreatePost = () => {
 createContentMutation.mutate(formData);
 };

 // Garde contre le double clic : handleCreateAndPublish ne passe par AUCUNE des deux
 // mutations existantes pour sa création (fetch brut), donc ni createContentMutation.isPending
 // ni publishContentMutation.isPending ne couvrent cette phase — le bouton restait cliquable
 // pendant elle. Deux clics rapprochés lançaient deux créations concurrentes qui écrivaient
 // toutes deux dans collisionEnAttentePublication (un seul emplacement) : la seconde pouvait
 // écraser la première avant que son onSuccess ne l'ait lue, associant la collision du premier
 // contenu à la notification du second, ou la perdant. `creationEtPublicationVerrou` (une ref,
 // voir `@/lib/one-shot-guard`, testé isolément) ferme la fenêtre ; `creationEtPublicationEnCours`
 // (un state) ne sert qu'à désactiver visuellement le bouton pendant ce temps.
 const creationEtPublicationVerrou = useRef(false);
 const [creationEtPublicationEnCours, setCreationEtPublicationEnCours] = useState(false);

 const handleCreateAndPublish = () => {
 const tache = tenterUneFois(creationEtPublicationVerrou, async () => {
 try {
 const response = await fetch('/api/content', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 // C'est Naya qui le publie : noté « Publié » dès sa création, le serveur refuserait de le faire partir.
 body: JSON.stringify({ ...formData, ...visuelsACreer(), ...(formData.contentStatus === 'published' ? { contentStatus: 'draft' } : {}), projectId: selectedProjectId }),
 });
 if (!response.ok) throw new Error('Failed to create content');
 const createdContent = await response.json();
 // Le serveur calcule la collision sur CE chemin aussi (POST /api/content, Tâche 7) —
 // paie l'appel modèle que `detecterCollision` implique que la réponse soit lue ou non.
 // C'est le chemin où elle compte le plus : « créer et publier » met le contenu en
 // ligne immédiatement, donc c'est maintenant qu'il faut savoir qu'un angle proche
 // sort au même moment sur la marque liée — pas au prochain passage dans le calendrier.
 // Affichée par publishContentMutation.onSuccess (voir la ref juste au-dessus de sa
 // définition) : la publication est le seul appel de ce chemin qui montre un toast.
 const { incomplet } = await creerVersions(createdContent.id);
 const collision = messageCollision(createdContent?.collision);
 collisionEnAttentePublication.current = incomplet
 ? { titre: collision?.titre ?? '', description: [t('versionsPost.creationIncomplete'), collision?.description].filter(Boolean).join(' ') }
 : collision;
 publishContentMutation.mutate(createdContent.id);
 queryClient.invalidateQueries({ queryKey: ['/api/content'] });
 setShowCreateDialog(false);
 resetForm();
 } catch {
 toast({ title: t('contentCalendar.failedToCreateAndPublish'), variant: 'destructive' });
 }
 });
 // `tache` est `null` quand un passage est déjà en cours (verrou déjà posé) : second clic
 // ignoré silencieusement, rien de plus à faire — le premier passage est seul maître.
 if (tache) {
 setCreationEtPublicationEnCours(true);
 tache.finally(() => setCreationEtPublicationEnCours(false));
 }
 };

 const handleSelectEvent = (event: ContentEvent) => {
 setSelectedPost(event.resource);
 setFormData({
 title: event.resource.title,
 body: event.resource.body,
 platform: event.resource.platform,
 contentType: event.resource.contentType,
 pillar: event.resource.pillar,
 goal: event.resource.goal,
 intent: event.resource.intent || '',
 contentStatus: event.resource.contentStatus || 'idea',
 scheduledFor: event.resource.scheduledFor ? new Date(event.resource.scheduledFor) : undefined,
 });
 setShowCreateDialog(true);
 };

 const handleConnectAccount = async (platform: string) => {
 try {
 const res = await fetch(`/api/social/oauth/${platform}/url`, { credentials: 'include' });
 const data = await res.json();
 if (!res.ok || data.notConfigured) {
 toast({
 title: `${platform.charAt(0).toUpperCase() + platform.slice(1)} non configuré`,
 description: 'Va dans Paramètres → Réseaux sociaux pour connecter ton compte.',
 variant: 'destructive',
 });
 return;
 }
 window.location.href = data.url;
 } catch {
 toast({ title: 'Erreur', description: 'Impossible de lancer la connexion.', variant: 'destructive' });
 }
 };

 const handleGenerateContent = () => {
 if (!formData.platform) {
 toast({ title: t('contentCalendar.fillFieldsFirst'), variant: 'destructive' });
 return;
 }
 generateContentMutation.mutate({ jeton, postId: selectedPost?.id ?? null, form: formData });
 };

 const handleDeleteMedia = (id: number) => {
 if (confirm(t('contentCalendar.deleteMediaConfirm'))) {
 deleteMediaMutation.mutate(id);
 }
 };

 // Le post se pose tout de suite à sa nouvelle place ; « déplacé » n'est dit qu'une fois enregistré.
 // Refusé ou coupé : la relecture de la mutation le remet où il était, avec le message d'erreur.
 const deplacerPost = (id: number, start: Date, titre: string) => {
 void queryClient.cancelQueries({ queryKey: ['/api/content'] });
 queryClient.setQueriesData<Content[]>({ queryKey: ['/api/content'] }, (liste) =>
 Array.isArray(liste) ? liste.map((p) => (p.id === id ? { ...p, scheduledFor: start } : p)) : liste);
 updateContentMutation.mutate({ id, data: { scheduledFor: start } }, {
 onSuccess: () => toast({ title: titre, description: t('contentCalendar.rescheduledTo', { date: jourAffiche(start, i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) }),
 });
 };

 const handleEventDrop = ({ event, start }: { event: ContentEvent; start: Date; end: Date }) => deplacerPost(event.id, start, t('contentCalendar.eventMoved'));

 const handleEventResize = ({ event, start }: { event: ContentEvent; start: Date; end: Date }) => deplacerPost(event.id, start, t('contentCalendar.eventUpdated'));

 const handleSelectSlot = ({ start }: { start: Date }) => {
 setFormData(prev => ({ ...prev, scheduledFor: start }));
 setShowCreateDialog(true);
 };

 const getPlatformInfo = (platform: string) => {
 return PLATFORMS.find(p => p.value === platform) || PLATFORMS[0];
 };

 const getCharacterCount = (text: string | undefined) => (text ?? '').length;

 const getCharacterStatus = (count: number, limit: number) => {
 const percentage = (count / limit) * 100;
 if (percentage >= 100) return { status: 'error', color: 'text-[color:var(--erreur-texte)]' };
 if (percentage >= 90) return { status: 'warning', color: 'text-[color:var(--sulphur-texte)]' };
 if (percentage >= 75) return { status: 'caution', color: 'text-[color:var(--sulphur-texte)]' };
 return { status: 'ok', color: 'text-naya-cream0' };
 };

 const formatTextWithHighlights = (text: string) => {
 // Lettres accentuées comprises (#rentrée) ; les sauts de ligne sont gardés par le conteneur.
 const parts = text.split(/([#@][\p{L}\p{N}_]+)/gu);
 return parts.map((part, index) => {
 if (part.startsWith('#') || part.startsWith('@')) {
 return <span key={index} className="text-naya-salvia">{part}</span>;
 }
 return part;
 });
 };

 const moveContentStatus = (item: Content, direction: 'left' | 'right') => {
 const current = (item.contentStatus || 'idea') as ContentStatusStep;
 const idx = CONTENT_STATUS_STEPS.indexOf(current);
 const nextIdx = direction === 'right' ? idx + 1 : idx - 1;
 if (nextIdx < 0 || nextIdx >= CONTENT_STATUS_STEPS.length) return;
 const newStatus = CONTENT_STATUS_STEPS[nextIdx];
 const updates: Partial<Content> = { contentStatus: newStatus };
 if (newStatus === 'published') {
 updates.status = 'published';
 updates.publishedAt = new Date();
 }
 updateContentMutation.mutate({ id: item.id, data: updates }, {
 onSuccess: () => toast({ title: t('contentCalendar.movedTo', { status: t(`contentCalendar.${newStatus}`) }) }),
 });
 };

 const openEditModal = (item: Content) => {
 setSelectedPost(item);
 setFormData({
 title: item.title,
 body: item.body,
 platform: item.platform,
 contentType: item.contentType,
 pillar: item.pillar,
 goal: item.goal,
 intent: item.intent || '',
 contentStatus: item.contentStatus || 'idea',
 scheduledFor: item.scheduledFor ? new Date(item.scheduledFor) : undefined,
 });
 setShowCreateDialog(true);
 };

 // Le même post sur un autre réseau (bloc en haut de la fenêtre).
 // Le post ouvert a pu changer d'état (validé, programmé) : la fenêtre suit, sans perdre la frappe.
 const suivrePostOuvert = (ouvert: Content) => {
 const frais = postCharge(queryClient, ouvert.id);
 if (!frais) return;
 setSelectedPost(p => (p?.id === frais.id ? frais : p));
 if (frais.contentStatus !== ouvert.contentStatus) setFormData(f => ({ ...f, contentStatus: frais.contentStatus || 'idea' }));
 };
 const formulaireModifie = () => {
 if (!selectedPost) return false;
 const memeDate = (selectedPost.scheduledFor ? new Date(selectedPost.scheduledFor).getTime() : null) === (formData.scheduledFor?.getTime() ?? null);
 return !memeDate || formData.contentStatus !== (selectedPost.contentStatus || 'idea') || (formData.intent || '') !== (selectedPost.intent || '')
 || (['title', 'body', 'platform', 'contentType', 'pillar', 'goal'] as const).some(k => formData[k] !== selectedPost[k]);
 };
 const ouvrirVersion = ({ id, date }: { id: number; date: string | null }) => {
 if (formulaireModifie() && !window.confirm(t('versionsPost.perdre'))) return;
 const post = postCharge(queryClient, id);
 if (post) openEditModal(post);
 // Hors de ce que le calendrier a chargé : l'atelier l'ouvre dans sa semaine.
 else navigate(date ? `/atelier?semaine=${lundiDuPost(date)}&post=${id}` : '/atelier?sansDate=1');
 };

 const ContentCard = ({ item }: { item: Content }) => {
 const platform = getPlatformInfo(item.platform);
 const status = (item.contentStatus || 'idea') as ContentStatusStep;
 const statusIdx = CONTENT_STATUS_STEPS.indexOf(status);
 const canMoveLeft = statusIdx > 0;
 const canMoveRight = statusIdx < CONTENT_STATUS_STEPS.length - 1;
 const isRegenerating = regeneratingId === item.id;
 const showRegenForm = showRegenerateFor === item.id;

 return (
 <div
 className="group bg-white border border-naya-olive-18 rounded-lg p-3 hover:shadow-rest transition-all relative"
 onClick={() => !showRegenForm && openEditModal(item)}
 style={{ cursor: showRegenForm ? 'default' : 'pointer' }}
 >
 <div className="flex items-center gap-2 mb-2">
 <span onClick={e => e.stopPropagation()} className="flex items-center">
 <Checkbox
 checked={selection.includes(item.id)}
 onCheckedChange={() => basculerSelection(item.id)}
 aria-label={t('gestionPost.groupe.selectionner')}
 data-testid={`selection-${item.id}`}
 />
 </span>
 <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: platform.dotColor }} />
 <span className="text-xs text-naya-cream0">{platform.label}</span>
 {groupe && marqueDe(item.projectId) && (
 <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-naya-olive-70 max-w-[50%]" data-testid={`marque-${item.id}`}>
 <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: marqueDe(item.projectId)!.color || 'var(--accent)' }} />
 <span className="truncate">{marqueDe(item.projectId)!.name}</span>
 </span>
 )}
 </div>
 <h4 className="text-sm text-foreground line-clamp-1 mb-2">{item.title}</h4>
 <VignettesMedias medias={mediasDuPost(item as any, mediaLibrary)} />
 <div className="flex items-center gap-2 flex-wrap">
 {item.pillar && (
 <span className="text-xs px-1.5 py-0.5 border border-naya-olive-18 rounded text-naya-cream0">{item.pillar}</span>
 )}
 {item.scheduledFor && (
 <span className="text-xs text-naya-olive-35">{jourAffiche(item.scheduledFor, i18n.language, { day: 'numeric', month: 'short' })}</span>
 )}
 <PastillePublication item={item} />
 <BadgeValidation statut={(item as any).validationStatut} />
 </div>

 {/* Inline regenerate form */}
 {showRegenForm && (
 <div className="mt-3 pt-3 border-t border-[rgb(var(--ton-jaune-rgb)/0.35)] bg-[rgb(var(--ton-jaune-rgb)/0.12)] rounded-b-lg -mx-3 -mb-3 px-3 pb-3" onClick={e => e.stopPropagation()}>
 <p className="text-xs text-[color:var(--sulphur-texte)] mb-2">Ce qui ne te convient pas (optionnel)</p>
 <textarea
 className="w-full text-xs border border-[rgb(var(--ton-jaune-rgb)/0.35)] rounded p-2 bg-white resize-none focus:outline-none focus:ring-1 focus:ring-[color:var(--attente-anneau)]"
 rows={2}
 placeholder="Ex: je ne veux pas critiquer d'autres marques, préfère rester sur mon expertise..."
 value={regenerateFeedback}
 onChange={e => setRegenerateFeedback(e.target.value)}
 />
 <div className="flex gap-2 mt-2">
 <button
 className="flex-1 text-xs py-1.5 bg-[rgb(var(--ton-jaune-rgb)/0.12)]0 hover:bg-naya-sulphur text-foreground rounded flex items-center justify-center gap-1 disabled:opacity-50"
 disabled={isRegenerating}
 onClick={() => regenerateMutation.mutate({ id: item.id, feedback: regenerateFeedback })}
 >
 {isRegenerating ? (
 <RefreshCw className="w-3 h-3 animate-spin" />
 ) : (
 <RefreshCw className="w-3 h-3" />
 )}
 Régénérer
 </button>
 <button
 className="text-xs px-3 py-1.5 border border-naya-olive-18 rounded hover:bg-naya-olive-06 text-naya-olive-55"
 onClick={() => { setShowRegenerateFor(null); setRegenerateFeedback(''); }}
 >
 Annuler
 </button>
 </div>
 </div>
 )}

 <div className="absolute top-2 right-2 flex [@media(hover:hover)]:hidden [@media(hover:hover)]:group-hover:flex group-focus-within:flex items-center gap-1" onClick={e => e.stopPropagation()}>
 {canMoveLeft && (
 <button
 className="w-6 h-6 rounded bg-naya-olive-10 hover:bg-naya-olive-18 flex items-center justify-center"
 onClick={() => moveContentStatus(item, 'left')}
 title={t('affichage.deplacerVers', { colonne: t(`contentCalendar.${CONTENT_STATUS_STEPS[statusIdx - 1]}`) })}
 >
 <ChevronLeft className="w-3.5 h-3.5 text-naya-olive-55" />
 </button>
 )}
 {canMoveRight && (
 <button
 className="w-6 h-6 rounded bg-naya-olive-10 hover:bg-naya-olive-18 flex items-center justify-center"
 onClick={() => moveContentStatus(item, 'right')}
 title={t('affichage.deplacerVers', { colonne: t(`contentCalendar.${CONTENT_STATUS_STEPS[statusIdx + 1]}`) })}
 >
 <ChevronRight className="w-3.5 h-3.5 text-naya-olive-55" />
 </button>
 )}
 {item.publishedAt && (
 <button
 className="w-6 h-6 rounded bg-naya-olive-10 hover:bg-naya-olive-18 flex items-center justify-center"
 onClick={() => openReceptionDialog(item)}
 title={t('contentCalendar.reception.open')}
 >
 <Target className="w-3.5 h-3.5 text-naya-olive-55" />
 </button>
 )}
 {postRefusable(item) && !estExterne(item) && (
 <button
 className="w-6 h-6 rounded bg-naya-olive-10 hover:bg-naya-olive-18 flex items-center justify-center"
 onClick={() => setRefusFor(item)}
 aria-label={t('refusPost.refuse')}
 title={t('refusPost.refuse')}
 >
 <ThumbsDown className="w-3.5 h-3.5 text-naya-olive-55" />
 </button>
 )}
 <button
 className="w-6 h-6 rounded bg-[rgb(var(--ton-jaune-rgb)/0.12)] hover:bg-[rgb(var(--ton-jaune-rgb)/0.20)] flex items-center justify-center"
 onClick={() => { setShowRegenerateFor(item.id); setRegenerateFeedback(''); }}
 title="Régénérer ce post"
 >
 <RefreshCw className="w-3.5 h-3.5 text-naya-sulphur" />
 </button>
 {/* Écrit hors de Naya : il se supprime dans Metricool, pas d'ici. */}
 {!estExterne(item) && (
 <button
 className="w-6 h-6 rounded bg-[rgb(var(--ton-rose-rgb)/0.12)] hover:bg-[rgb(var(--ton-rose-rgb)/0.20)] flex items-center justify-center"
 onClick={() => deleteContentMutation.mutate(item.id)}
 >
 <Trash2 className="w-3.5 h-3.5 text-naya-alerte" />
 </button>
 )}
 </div>
 </div>
 );
 };

 const PipelineColumn = ({ status, items }: { status: ContentStatusStep; items: Content[] }) => (
 <div className="colonne-pipeline flex-1 min-w-[240px] bg-naya-olive-06 rounded-lg border border-naya-olive-18 flex flex-col max-h-full">
 <div className="px-4 py-3 border-b border-naya-olive-18 flex items-center justify-between flex-shrink-0">
 <div className="flex items-center gap-2">
 <h3 className="text-sm text-naya-olive-70">{t(`contentCalendar.${status}`)}</h3>
 <span className="text-xs bg-naya-olive-18 text-naya-olive-55 rounded-full px-2 py-0.5">{items.length}</span>
 </div>
 {status === 'idea' && (
 <button
 className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center hover:bg-primary/90"
 onClick={() => {
 resetForm();
 setShowCreateDialog(true);
 }}
 >
 <Plus className="w-3.5 h-3.5" />
 </button>
 )}
 </div>
 <div className="flex-1 overflow-y-auto p-3 space-y-2">
 {items.map(item => <ContentCard key={item.id} item={item} />)}
 {items.length === 0 && (
 <p className="text-xs text-naya-olive-35 text-center py-4">{t('contentCalendar.noItems')}</p>
 )}
 </div>
 </div>
 );

 const renderCreateEditModal = () => (
 <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
 <DialogHeader>
 <DialogTitle>{selectedPost ? t('contentCalendar.editPost') : t('contentCalendar.createNewPost')}</DialogTitle>
 </DialogHeader>
 {selectedPost && !estExterne(selectedPost) && (
 <VersionsPost
 key={selectedPost.id}
 postId={selectedPost.id}
 signature={`${selectedPost.contentStatus}|${(selectedPost as any).mediaIds?.length ?? 0}`}
 texteModifie={formData.body !== selectedPost.body ? formData.body : null}
 modifs={() => ({ body: formData.body, title: formData.title, ...(formData.scheduledFor ? { scheduledFor: formData.scheduledFor.toISOString() } : {}) })}
 disabled={texteEnCours || (!formData.body.trim() && !!selectedPost.body.trim())}
 onOuvrir={ouvrirVersion}
 onChange={() => suivrePostOuvert(selectedPost)}
 onRempli={() => { const post = postCharge(queryClient, selectedPost.id); if (post) openEditModal(post); }}
 onValide={() => { setShowCreateDialog(false); resetForm(); }}
 />
 )}
 <div className="grid grid-cols-1 gap-6 h-full md:grid-cols-2">
 <div className="min-w-0 space-y-4">
 {/* Groupe de marques : un nouveau post se range dans la marque choisie ici. */}
 {groupe && !selectedPost && marquesGroupe.length > 0 && (
 <div>
 <Label>{t('groupesMarques.marqueDuPost')}</Label>
 <Select value={selectedProjectId != null ? String(selectedProjectId) : undefined} onValueChange={(v) => setSelectedProjectId(Number(v))}>
 <SelectTrigger className="mt-1.5" data-testid="marque-nouveau-post"><SelectValue /></SelectTrigger>
 <SelectContent>
 {marquesGroupe.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
 </SelectContent>
 </Select>
 </div>
 )}
 {/* Le titre (l'accroche du post) en tête : c'est ce qui dit de quoi parle le post.
 Sur plusieurs lignes — les accroches générées sont longues et l'ancien champ
 d'une ligne les coupait. */}
 <div>
 <Label htmlFor="title">{t('contentCalendar.titleCaption')}</Label>
 <Textarea
 id="title"
 placeholder={t('contentCalendar.titleCaptionPlaceholder')}
 value={formData.title}
 onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
 rows={3}
 className="mt-1.5 text-base font-medium leading-snug resize-y"
 />
 </div>
 <div>
 <Label>{t('contentCalendar.editorialStatus')}</Label>
 <div className="flex gap-2 mt-1.5">
 {CONTENT_STATUS_STEPS.map(s => (
 <button
 key={s}
 className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
 formData.contentStatus === s
 ? CONTENT_STATUS_COLORS[s]
 : 'bg-white text-naya-cream0 border-naya-olive-18 hover:bg-naya-olive-06'
 }`}
 onClick={() => setFormData(prev => ({ ...prev, contentStatus: s }))}
 >
 {t(`contentCalendar.${s}`)}
 </button>
 ))}
 </div>
 </div>

 {strategyReport && strategyReport.recommendations && strategyReport.recommendations.length > 0 && (
 <div className="border border-naya-olive-18 rounded-lg overflow-hidden">
 <button
 className="w-full flex items-center justify-between px-3 py-2 bg-naya-olive-06 hover:bg-naya-olive-10 transition-colors text-sm"
 onClick={() => setShowStrategyRecs(!showStrategyRecs)}
 >
 <span className="flex items-center gap-2 text-[color:var(--salvia-texte)]">
 <Lightbulb className="w-4 h-4" />
 {t('contentCalendar.fromThisWeeksStrategy')}
 </span>
 <ChevronDown className={`w-4 h-4 text-naya-salvia transition-transform ${showStrategyRecs ? 'rotate-180' : ''}`} />
 </button>
 {showStrategyRecs && (
 <div className="p-2 space-y-1 bg-white">
 {strategyReport.recommendations.map((rec, i) => (
 <button
 key={i}
 className="w-full text-left px-3 py-2 text-sm rounded hover:bg-naya-olive-06 text-naya-olive-70 transition-colors"
 onClick={() => setFormData(prev => ({ ...prev, title: rec }))}
 >
 {rec}
 </button>
 ))}
 </div>
 )}
 </div>
 )}

 <div className="grid grid-cols-2 gap-4">
 <div>
 <Label htmlFor="platform">{t('contentCalendar.platform')}</Label>
 <Select value={formData.platform} onValueChange={(value) => setFormData(prev => ({ ...prev, platform: value }))}>
 <SelectTrigger><SelectValue /></SelectTrigger>
 <SelectContent>
 {PLATFORMS.map(platform => (
 <SelectItem key={platform.value} value={platform.value}>
 <div className="flex items-center gap-2">
 <div className={`w-3 h-3 rounded-full ${platform.color}`} />
 {platform.label}
 </div>
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div>
 <Label htmlFor="contentType">{t('contentCalendar.contentType')}</Label>
 <Select value={formData.contentType} onValueChange={(value) => setFormData(prev => ({ ...prev, contentType: value }))}>
 <SelectTrigger><SelectValue /></SelectTrigger>
 <SelectContent>
 {CONTENT_TYPES.map(type => (
 <SelectItem key={type.value} value={type.value}>{
 type.value === 'post' ? t('contentCalendar.socialPost') :
 type.value === 'story' ? t('contentCalendar.story') :
 type.value === 'email' ? t('contentCalendar.email') :
 t('contentCalendar.article')
 }</SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 </div>

 {autresReseaux.length > 0 && (
 <div role="group" aria-label={t('versionsPost.nouveau')} data-testid="aussi-sur">
 <p className="text-sm font-medium">{t('versionsPost.nouveau')}</p>
 <CasesReseaux reseaux={autresReseaux} choisis={aussiSur} onChange={setAussiSur} />
 <p className="text-[13px] text-muted-foreground">{t('versionsPost.nouveauAide')}</p>
 </div>
 )}

 <div className="grid grid-cols-2 gap-4">
 <div>
 <Label htmlFor="goal">{t('contentCalendar.goal')}</Label>
 <Select value={formData.goal} onValueChange={(value) => setFormData(prev => ({ ...prev, goal: value }))}>
 <SelectTrigger><SelectValue /></SelectTrigger>
 <SelectContent>
 {GOALS.map(goal => (
 <SelectItem key={goal.value} value={goal.value}>{
 goal.value === 'visibility' ? t('contentCalendar.visibility') :
 goal.value === 'trust' ? t('contentCalendar.trustBuilding') :
 goal.value === 'conversion' ? t('contentCalendar.conversion') :
 t('contentCalendar.engagement')
 }</SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div>
 <Label htmlFor="pillar">{t('contentCalendar.contentPillar')}</Label>
 <Input
 placeholder={t('contentCalendar.contentPillarPlaceholder')}
 value={formData.pillar}
 onChange={(e) => setFormData(prev => ({ ...prev, pillar: e.target.value }))}
 />
 </div>
 </div>

 <div>
 <Label htmlFor="intent">{t('contentCalendar.intent.label')}</Label>
 <Select
 value={formData.intent || 'none'}
 onValueChange={(value) => setFormData(prev => ({ ...prev, intent: value === 'none' ? '' : value }))}
 >
 <SelectTrigger><SelectValue /></SelectTrigger>
 <SelectContent>
 {INTENTS.map(intent => (
 <SelectItem key={intent.value} value={intent.value}>{t(intent.i18nKey)}</SelectItem>
 ))}
 </SelectContent>
 </Select>
 <p className="text-xs text-naya-olive-55 mt-1">{t('contentCalendar.intent.help')}</p>
 </div>

 {(() => {
 const userPersona = (personaResult?.analysisResult as Record<string, string>)?.personaName;
 const targetPersona = targetPersonas[0];
 if (!userPersona && !targetPersona) return null;
 return (
 <div className="bg-[rgb(var(--ton-rose-rgb)/0.12)] border border-[rgb(var(--ton-rose-rgb)/0.35)] rounded-lg p-3 text-xs space-y-1">
 <p className="font-semibold text-[color:var(--mauve-texte)] ">{t('contentCalendar.personaContext')}</p>
 {userPersona && <p className="text-naya-olive-55 ">{t('contentCalendar.yourArchetype')} <span className="font-medium">{userPersona}</span></p>}
 {targetPersona && (
 <>
 <p className="text-naya-olive-55 ">{t('contentCalendar.targetPersonaLabel')} <span className="font-medium">{targetPersona.name}</span></p>
 {targetPersona.decisionTriggers?.[0] && (
 <p className="text-naya-cream0 ">{t('contentCalendar.decisionTrigger')} {targetPersona.decisionTriggers[0]}</p>
 )}
 </>
 )}
 <p className="text-[color:var(--mauve-texte)] ">{t('contentCalendar.aiAdaptMessage')}</p>
 </div>
 );
 })()}

 <div>
 <div className="flex items-center justify-between mb-2">
 <Label htmlFor="body">{t('contentCalendar.contentLabel')}</Label>
 <Button variant="outline" size="sm" onClick={handleGenerateContent} disabled={texteEnCours}>
 {texteEnCours ? t('common.generating') : (
 <><Sparkles className="w-3.5 h-3.5 mr-1" /> {t('contentCalendar.aiGenerate')}</>
 )}
 </Button>
 </div>
 <Textarea
 id="body"
 readOnly={texteEnCours}
 placeholder={t('contentCalendar.writePlaceholder')}
 value={formData.body}
 onChange={(e) => setFormData(prev => ({ ...prev, body: e.target.value }))}
 rows={6}
 />
 {texteAvant != null && !texteEnCours && (
 <button type="button" data-testid="remettre-texte" className="mt-1 min-h-6 text-xs text-naya-olive underline underline-offset-2"
 onClick={() => { setFormData(prev => ({ ...prev, body: texteAvant })); setTexteAvant(null); }}>
 {t('contentCalendar.remettreTexte')}
 </button>
 )}
 {formData.platform && (
 <div className="flex justify-between items-center mt-1 text-xs">
 <div className="text-naya-cream0">{t('contentCalendar.mentionTip')}</div>
 {(() => {
 const platform = getPlatformInfo(formData.platform);
 const count = getCharacterCount(formData.body);
 const status = getCharacterStatus(count, platform.charLimit);
 return (
 <div className={`font-medium ${status.color}`}>
 {count}/{platform.charLimit}
 {status.status === 'error' && <span className="ml-1">{t('contentCalendar.tooLong')}</span>}
 {status.status === 'warning' && <span className="ml-1">{t('contentCalendar.almostLimit')}</span>}
 </div>
 );
 })()}
 </div>
 )}
 </div>

 <MediasFenetre
 key={selectedPost?.id ?? 'nouveau'}
 postId={selectedPost?.id ?? null}
 medias={visuelsOuverts}
 reseau={formData.platform}
 format={selectedPost
 ? (formData.platform === selectedPost.platform ? formatMontre(selectedPost.platform, (selectedPost as any).postFormat, (selectedPost as any).linkedinDocument) : null)
 : formData.contentType === 'story' ? 'story' : null}
 modifiable={!selectedPost || (!estExterne(selectedPost) && !['valide', 'publie'].includes(etatOuvert!) && !['uploading', 'processing', 'posting'].includes((selectedPost as any).postStatus ?? ''))}
 valide={etatOuvert === 'valide'}
 onChange={changerVisuels}
 onEnvoi={setEnvoiVisuels}
 />

 <div>
 <Label htmlFor="scheduledFor">{t('contentCalendar.scheduleDateAndTime')}</Label>
 <Input
 type="datetime-local"
 value={formData.scheduledFor && formData.scheduledFor instanceof Date && !isNaN(formData.scheduledFor.getTime()) ? format(formData.scheduledFor, "yyyy-MM-dd'T'HH:mm") : ''}
 onChange={(e) => {
 try {
 setFormData(prev => ({ ...prev, scheduledFor: e.target.value ? new Date(e.target.value) : undefined }));
 } catch {
 console.error('Invalid date value:', e.target.value);
 }
 }}
 />
 </div>

 {selectedPost && (
 <ProgrammationPost
 postId={selectedPost.id}
 body={formData.body}
 title={formData.title}
 scheduledFor={formData.scheduledFor}
 onComptes={() => { setShowCreateDialog(false); resetForm(); setView('accounts'); }}
 onValide={() => { setShowCreateDialog(false); resetForm(); }}
 onModifier={() => {
 setFormData(prev => ({ ...prev, contentStatus: 'draft' }));
 setSelectedPost(p => p && ({ ...p, contentStatus: 'draft', autoPost: false, postStatus: 'pending' } as Content));
 }}
 />
 )}

 {selectedPost && <ValidationPost postId={selectedPost.id} />}

 {selectedPost && (
 <GestionPost
 postId={selectedPost.id}
 projets={projects.map(p => ({ id: p.id, name: p.name }))}
 projetCourantId={selectedPost.projectId ?? null}
 />
 )}

 <div className="flex flex-wrap justify-end gap-2 pt-4">
 {/* Refuser depuis la fenêtre d'édition : c'est là qu'on arrive en cliquant sur un post
     (la barre d'actions de la carte n'apparaît qu'au survol). */}
 {selectedPost && postRefusable(selectedPost) && (
 <Button
 variant="outline"
 className="mr-auto gap-1.5"
 onClick={() => {
 const post = selectedPost;
 setShowCreateDialog(false);
 resetForm();
 setRefusFor(post);
 }}
 >
 <ThumbsDown className="w-3.5 h-3.5" />
 {t('refusPost.title')}
 </Button>
 )}
 <Button variant="outline" onClick={() => setShowCreateDialog(false)}>{t('common.cancel')}</Button>
 {selectedPost ? (
 <Button
 onClick={() => {
 const { id } = selectedPost;
 updateContentMutation.mutate({
 id,
 data: {
 title: formData.title,
 body: formData.body,
 platform: formData.platform,
 contentType: formData.contentType,
 pillar: formData.pillar,
 goal: formData.goal,
 intent: formData.intent || null,
 contentStatus: formData.contentStatus,
 scheduledFor: formData.scheduledFor,
 },
 }, {
 // Refusé, la fenêtre reste ouverte : ce qui vient d'être écrit n'est pas perdu.
 onSuccess: () => {
 if (postOuvert.current !== id) return;
 setShowCreateDialog(false);
 resetForm();
 },
 });
 }}
 disabled={updateContentMutation.isPending}
 >
 {updateContentMutation.isPending ? t('contentCalendar.updating') : t('contentCalendar.updatePost')}
 </Button>
 ) : (
 <>
 <Button onClick={handleCreatePost} disabled={createContentMutation.isPending || envoiVisuels}>
 {createContentMutation.isPending ? t('contentCalendar.creating') : t('common.save')}
 </Button>
 <Button
 onClick={handleCreateAndPublish}
 disabled={createContentMutation.isPending || publishContentMutation.isPending || creationEtPublicationEnCours || envoiVisuels}
 className="bg-naya-olive hover:opacity-90"
 >
 {publishContentMutation.isPending ? t('contentCalendar.publishing') : t('contentCalendar.publishNow')}
 </Button>
 </>
 )}
 </div>
 </div>

 <div className="bg-naya-olive-06 rounded-lg p-4">
 <div className="pb-4 border-b border-naya-olive-18 mb-4">
 <h3 className="text-lg text-foreground">{t('contentCalendar.preview')}</h3>
 <p className="text-sm text-naya-olive-55">{t('contentCalendar.previewDescription', { platform: getPlatformInfo(formData.platform).label })}</p>
 </div>
 <div className="space-y-4">
 {formData.platform === 'instagram' && (
 <div className="bg-white rounded-lg border border-naya-olive-18 max-w-sm mx-auto">
 <div className="flex items-center p-3 border-b border-naya-olive-18">
 <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
 <span className="text-white text-sm">B</span>
 </div>
 <div className="ml-3">
 <div className="font-semibold text-sm">{t('contentCalendar.tonCompte')}</div>
 <div className="text-xs text-naya-cream0">{t('contentCalendar.sponsored')}</div>
 </div>
 </div>
 <div className="aspect-square bg-gradient-to-br from-[color:var(--apercu-1)] to-[color:var(--apercu-2)] flex items-center justify-center relative">
 {apercuMedia ? (
 <img src={apercuMedia} alt={t('affichage.apercuPost')} className="w-full h-full object-cover" />
 ) : (
 <div className="text-naya-olive-35 text-center">
 <p className="text-xs">{t('contentCalendar.yourMediaWillAppear')}</p>
 </div>
 )}
 </div>
 <div className="p-3">
 <div className="flex items-center gap-4 mb-3 text-xl">
 <span>♥</span><span>◯</span><span>↗</span>
 </div>
 <div className="text-sm whitespace-pre-wrap">
 <span className="font-semibold">{t('contentCalendar.tonCompte')}</span>
 <span className="ml-1">{formData.body ? formatTextWithHighlights(formData.body) : t('contentCalendar.yourCaptionWillAppear')}</span>
 </div>
 </div>
 </div>
 )}
 {formData.platform === 'linkedin' && (
 <div className="bg-white rounded-lg border border-naya-olive-18 max-w-lg mx-auto">
 <div className="flex items-center p-4 border-b border-naya-olive-18">
 <div className="w-12 h-12 bg-naya-salvia rounded-full flex items-center justify-center">
 <span className="text-white">B</span>
 </div>
 <div className="ml-3">
 <div className="font-semibold text-sm">{t('contentCalendar.tonCompte')}</div>
 <div className="text-xs text-naya-cream0">2 h</div>
 </div>
 </div>
 <div className="p-4">
 {formData.title && <h3 className="font-semibold text-lg mb-2">{formData.title}</h3>}
 <div className="text-sm text-naya-olive-70 whitespace-pre-wrap">
 {formData.body ? formatTextWithHighlights(formData.body) : t('contentCalendar.linkedinPostPlaceholder')}
 </div>
 </div>
 <div className="flex items-center justify-around py-3 border-t border-naya-olive-18">
 <button className="flex items-center gap-2 text-sm text-naya-olive-55"><span>▷</span> {t('contentCalendar.like')}</button>
 <button className="flex items-center gap-2 text-sm text-naya-olive-55"><span>◯</span> {t('contentCalendar.comment')}</button>
 <button className="flex items-center gap-2 text-sm text-naya-olive-55"><span>↺</span> {t('contentCalendar.repost')}</button>
 </div>
 </div>
 )}
 {formData.platform === 'twitter' && (
 <div className="bg-white rounded-lg border border-naya-olive-18 max-w-lg mx-auto">
 <div className="flex items-start p-4">
 <div className="w-12 h-12 bg-naya-salvia rounded-full flex items-center justify-center mr-3">
 <span className="text-white">B</span>
 </div>
 <div className="flex-1">
 <div className="flex items-center gap-1">
 <span className="font-bold text-sm">{t('contentCalendar.tonCompte')}</span>
 <span className="text-naya-salvia">✓</span>
 <span className="text-naya-cream0 text-sm">2 h</span>
 </div>
 <div className="mt-1 text-sm whitespace-pre-wrap">
 {formData.body ? formatTextWithHighlights(formData.body) : t('contentCalendar.tweetPlaceholder')}
 </div>
 </div>
 </div>
 </div>
 )}
 {(!formData.platform || !['instagram', 'linkedin', 'twitter', 'facebook'].includes(formData.platform)) && (
 <div className="text-center py-8 text-naya-cream0">
 <p>{t('contentCalendar.selectPlatformPreview')}</p>
 </div>
 )}
 </div>
 </div>
 </div>
 </DialogContent>
 );

 return (
 <div className="flex h-screen bg-background">
 <Sidebar onSearchClick={onSearchClick} />
 <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden overflow-y-auto md:overflow-hidden">
 <OngletsEspace />
 <header className="bg-card border-b border-border px-4 md:px-6 pt-5 pb-4 flex-shrink-0">
 <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
 <div className="min-w-0">
 <h1 className="font-accueil text-[28px] leading-tight text-foreground whitespace-nowrap">
 {t('contentCalendar.title')}
 </h1>
 <p className="text-sm text-muted-foreground mt-1">{t('contentCalendar.subtitle')}</p>
 </div>
 <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:h-10 max-sm:[&>*]:px-3 max-sm:[&>*]:text-xs">
 <Button asChild variant="outline" className="flex items-center gap-2 whitespace-nowrap">
 <Link href="/atelier"><PenLine className="h-4 w-4" />{t('atelier.lienCalendrier')}</Link>
 </Button>
 <Button variant="outline" className="flex items-center gap-2 whitespace-nowrap" onClick={() => setShowCreateDialog(true)}>
 <Plus className="h-4 w-4" />
 {t('contentCalendar.newPiece')}
 </Button>
 <Button variant="default" className="flex items-center gap-2 whitespace-nowrap" onClick={() => setShowComposer(true)}>
 <Sparkles className="h-4 w-4" />
 {t('contentCalendar.composer')}
 </Button>
 {/* Les outils moins quotidiens, rangés dans un menu plutôt qu'en rangée de boutons. */}
 <DropdownMenu modal={false}>
 <DropdownMenuTrigger asChild>
 <Button variant="outline" className="flex items-center gap-2 whitespace-nowrap" aria-label={t('contentCalendar.outilsAide')} data-testid="ouvrir-outils">
 <MoreHorizontal className="h-4 w-4" />
 {t('contentCalendar.outils')}
 <ChevronDown className="h-3.5 w-3.5 opacity-60" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-60">
 <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('contentCalendar.outilsImporter')}</DropdownMenuLabel>
 <DropdownMenuItem onSelect={() => openReceptionImport()}>
 <Upload className="h-4 w-4 mr-2" />{t('contentCalendar.reception.openImport')}
 </DropdownMenuItem>
 <DropdownMenuItem onSelect={() => setShowImportCalendrier(true)}>
 <ClipboardPaste className="h-4 w-4 mr-2" />{t('contentCalendar.importCalendrier.openImport')}
 </DropdownMenuItem>
 <DropdownMenuSeparator />
 <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('contentCalendar.outilsOrganiser')}</DropdownMenuLabel>
 <DropdownMenuItem onSelect={() => setShowBibliotheque(true)} data-testid="ouvrir-bibliotheque">
 <Library className="h-4 w-4 mr-2" />{t('bibliotheque.ouvrir')}
 </DropdownMenuItem>
 <DropdownMenuItem onSelect={() => setShowAutolistes(true)} data-testid="ouvrir-autolistes">
 <Repeat className="h-4 w-4 mr-2" />{t('autolistes.ouvrir')}
 </DropdownMenuItem>
 <DropdownMenuItem onSelect={() => setShowCorbeille(true)} data-testid="ouvrir-corbeille">
 <Trash2 className="h-4 w-4 mr-2" />{t('gestionPost.corbeille.ouvrir')}
 </DropdownMenuItem>
 <DropdownMenuSeparator />
 <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('contentCalendar.outilsAnalyser')}</DropdownMenuLabel>
 <DropdownMenuItem onSelect={() => setShowApercuInstagram(true)} data-testid="ouvrir-apercu-instagram">
 <LayoutGrid className="h-4 w-4 mr-2" />{t('apercuInstagram.ouvrir')}
 </DropdownMenuItem>
 <DropdownMenuItem onSelect={() => setShowMeilleuresHeures(true)} data-testid="ouvrir-meilleures-heures">
 <Clock className="h-4 w-4 mr-2" />{t('meilleuresHeures.ouvrir')}
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 </div>
 </div>
 <ImportCalendrier projectId={selectedProjectId} open={showImportCalendrier} onOpenChange={setShowImportCalendrier} />
 <Dialog open={showBibliotheque} onOpenChange={setShowBibliotheque}>
 {showBibliotheque && <Bibliotheque projets={projects.map(p => ({ id: p.id, name: p.name }))} projetCourantId={selectedProjectId} marquesFiltre={groupe ? groupe.projectIds : null} />}
 </Dialog>
 <Dialog open={showAutolistes} onOpenChange={setShowAutolistes}>
 {showAutolistes && <Autolistes projets={projects.map(p => ({ id: p.id, name: p.name }))} projetCourantId={selectedProjectId} marquesFiltre={groupe ? groupe.projectIds : null} />}
 </Dialog>
 <Dialog open={showApercuInstagram} onOpenChange={setShowApercuInstagram}>
 {showApercuInstagram && (
 <ApercuInstagram
 projectId={selectedProjectId}
 marques={groupe ? marquesGroupe.map(p => ({ id: p.id, name: p.name })) : undefined}
 onOuvrir={(id) => {
 const post = content.find((c: Content) => c.id === id);
 if (!post) { toast({ title: t('apercuInstagram.horsVue') }); return; }
 setShowApercuInstagram(false);
 setSelectedPost(post);
 }}
 />
 )}
 </Dialog>
 <Dialog open={showMeilleuresHeures} onOpenChange={setShowMeilleuresHeures}>
 {showMeilleuresHeures && <PanneauMeilleuresHeures projectId={selectedProjectId} groupeId={groupe ? groupe.id : null} />}
 </Dialog>
 <Dialog open={showCorbeille} onOpenChange={setShowCorbeille}>
 {showCorbeille && <CorbeillePosts />}
 </Dialog>
 <Dialog open={showCreateDialog} onOpenChange={(open) => { setShowCreateDialog(open); if (!open) resetForm(); }}>
 {renderCreateEditModal()}
 </Dialog>
 <SocialComposer open={showComposer} onClose={() => setShowComposer(false)} projectId={selectedProjectId}
 groupe={groupe ? { id: groupe.id, marques: marquesGroupe.map(p => ({ id: p.id, name: p.name, color: p.color })) } : null} />

 <RefusPostModal
 post={refusFor}
 open={!!refusFor}
 onClose={() => setRefusFor(null)}
 isPending={refuserPost.isPending}
 onConfirm={(reason, freeText, remplacer) => refusFor && refuserPost.mutate({ postId: refusFor.id, reason, freeText, remplacer })}
 />
 <Dialog open={!!regleRefus} onOpenChange={(open) => { if (!open) setRegleRefus(null); }}>
 {regleRefus && (
 <DialogContent className="max-w-md" key={regleRefus.id}>
 <DialogHeader><DialogTitle>{t('regles.encadre.titre')}</DialogTitle></DialogHeader>
 <CarteRetenir proposition={regleRefus} onFini={() => setRegleRefus(null)} />
 </DialogContent>
 )}
 </Dialog>
 <Dialog open={!!receptionFor} onOpenChange={(open) => { if (!open) setReceptionFor(null); }}>
 {receptionFor && (
 <DialogContent className="max-w-lg" key={receptionFor.id}>
 <DialogHeader>
 <DialogTitle>{t('contentCalendar.reception.title')}</DialogTitle>
 </DialogHeader>
 <p className="text-sm text-naya-cream0 line-clamp-1 -mt-2">{receptionFor.title}</p>

 <Tabs defaultValue="manual" className="mt-2">
 <TabsList>
 <TabsTrigger value="manual">{t('contentCalendar.reception.manualTab')}</TabsTrigger>
 <TabsTrigger value="csv">{t('contentCalendar.reception.csvTab')}</TabsTrigger>
 </TabsList>

 <TabsContent value="manual" className="space-y-4 pt-2">
 <div className="grid grid-cols-2 gap-4">
 <div>
 <Label htmlFor="reception-saves">{t('contentCalendar.reception.saves')}</Label>
 <Input
 id="reception-saves"
 type="number"
 min={0}
 value={receptionForm.saves}
 onChange={(e) => setReceptionForm(prev => ({ ...prev, saves: e.target.value }))}
 />
 </div>
 <div>
 <Label htmlFor="reception-shares">{t('contentCalendar.reception.shares')}</Label>
 <Input
 id="reception-shares"
 type="number"
 min={0}
 value={receptionForm.shares}
 onChange={(e) => setReceptionForm(prev => ({ ...prev, shares: e.target.value }))}
 />
 </div>
 <div>
 <Label htmlFor="reception-comments">{t('contentCalendar.reception.comments')}</Label>
 <Input
 id="reception-comments"
 type="number"
 min={0}
 value={receptionForm.comments}
 onChange={(e) => setReceptionForm(prev => ({ ...prev, comments: e.target.value }))}
 />
 </div>
 <div>
 <Label htmlFor="reception-reach">{t('contentCalendar.reception.reach')}</Label>
 <Input
 id="reception-reach"
 type="number"
 min={0}
 value={receptionForm.reach}
 onChange={(e) => setReceptionForm(prev => ({ ...prev, reach: e.target.value }))}
 />
 </div>
 </div>
 <div>
 <Label htmlFor="reception-measured-at">{t('contentCalendar.reception.measuredAt')}</Label>
 <Input
 id="reception-measured-at"
 type="date"
 value={receptionForm.measuredAt}
 onChange={(e) => setReceptionForm(prev => ({ ...prev, measuredAt: e.target.value }))}
 />
 </div>
 <div className="flex justify-end">
 <Button
 disabled={receptionMutation.isPending}
 onClick={() => receptionMutation.mutate({
 contentId: receptionFor.id,
 platform: receptionFor.platform,
 saves: receptionForm.saves,
 shares: receptionForm.shares,
 comments: receptionForm.comments,
 reach: receptionForm.reach,
 measuredAt: receptionForm.measuredAt,
 })}
 >
 {receptionMutation.isPending ? t('contentCalendar.reception.saving') : t('contentCalendar.reception.save')}
 </Button>
 </div>

 {/* Le verdict : celui qu'on vient de saisir, ou — à la réouverture d'un contenu
 déjà mesuré, y compris mesuré par import CSV — le dernier connu. */}
 {receptionVerdict && renderReceptionVerdict(receptionVerdict)}
 </TabsContent>

 <TabsContent value="csv" className="space-y-3 pt-2">
 {renderReceptionCsvPanel()}
 </TabsContent>
 </Tabs>
 </DialogContent>
 )}
 </Dialog>

 {/* Import CSV GLOBAL — indépendant de toute sélection de contenu. Le CSV porte ses
 propres content_id : rien ici n'a besoin qu'un contenu publié soit sélectionné. */}
 <Dialog open={receptionImportOpen} onOpenChange={setReceptionImportOpen}>
 <DialogContent className="max-w-lg">
 <DialogHeader>
 <DialogTitle>{t('contentCalendar.reception.importTitle')}</DialogTitle>
 </DialogHeader>
 <p className="text-sm text-naya-olive-55 -mt-2">{t('contentCalendar.reception.importIntro')}</p>
 <div className="space-y-3 pt-1">
 {renderReceptionCsvPanel()}
 </div>
 </DialogContent>
 </Dialog>

 {projects.length > 0 && (
 <div className="flex items-center gap-2 mt-3 flex-wrap">
 {projects.slice(0, 5).map(p => (
 <button
 key={p.id}
 onClick={() => { setSelectedGroupeId(null); setSelectedProjectId(p.id); }}
 className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
 selectedGroupeId == null && selectedProjectId === p.id
 ? 'bg-primary text-white'
 : 'bg-naya-olive-10 text-naya-olive-55 hover:bg-naya-olive-18'
 }`}
 >
 {p.name}
 </button>
 ))}
 {projects.length > 5 && (
 <select
 className="px-2 py-1 text-sm rounded-lg border border-naya-olive-18 bg-white text-naya-olive-70"
 value={selectedGroupeId == null && selectedProjectId && projects.findIndex(p => p.id === selectedProjectId) >= 5 ? selectedProjectId : ''}
 onChange={e => { setSelectedGroupeId(null); setSelectedProjectId(parseInt(e.target.value)); }}
 >
 <option value="" disabled>{t('common.more')}</option>
 {projects.slice(5).map(p => (
 <option key={p.id} value={p.id}>{p.name}</option>
 ))}
 </select>
 )}
 {/* Groupes de marques (lot 9) : un clic montre toutes les marques du groupe. */}
 {groupes.map(g => (
 <button
 key={`g-${g.id}`}
 onClick={() => setSelectedGroupeId(g.id)}
 aria-pressed={selectedGroupeId === g.id}
 aria-label={t('groupesMarques.filtre', { nom: g.nom })}
 data-testid={`filtre-groupe-${g.id}`}
 className={`px-3 py-1.5 rounded-full text-sm transition-colors inline-flex items-center gap-1.5 border ${
 selectedGroupeId === g.id
 ? 'bg-primary text-white border-primary'
 : 'bg-white text-naya-olive-70 border-naya-olive-18 hover:bg-naya-olive-06'
 }`}
 >
 <Layers className="h-3.5 w-3.5" style={{ color: selectedGroupeId === g.id ? undefined : g.couleur }} />
 {g.nom}
 </button>
 ))}
 <GestionGroupesMarques projets={projects.map(p => ({ id: p.id, name: p.name, color: p.color }))} compact />
 </div>
 )}
 {groupe && marquesGroupe.length === 0 && (
 <p className="text-xs text-naya-olive-55 mt-2">{t('groupesMarques.groupeVide')}</p>
 )}
 </header>

 <div className="max-md:flex-none md:flex-1 md:min-h-0 flex flex-col md:overflow-hidden">
 <div className="bg-white border-b border-naya-olive-18 px-4 md:px-6 py-3">
 {plafondContenuAtteint && (
 <p className="text-xs text-naya-cream0 mb-2" data-testid="content-limit-warning">
 {t('contentCalendar.limitReachedWarning', { n: LIMITE_CONTENUS_PAGE })}
 </p>
 )}
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="flex items-center gap-4 max-md:w-full">
 <div className="flex items-center gap-2 max-md:w-full">
 <Search className="h-4 w-4 text-naya-cream0" />
 <Input
 placeholder={t('contentCalendar.searchPosts')}
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className="w-full md:w-64"
 />
 </div>
 </div>

 <Tabs value={view} onValueChange={(value) => setView(value as typeof view)} className="max-md:w-full max-md:overflow-x-auto">
 <TabsList>
 <TabsTrigger value="pipeline" className="flex items-center gap-2">
 <List className="h-4 w-4" />
 {t('contentCalendar.pipeline')}
 </TabsTrigger>
 <TabsTrigger value="calendar" className="flex items-center gap-2">
 <CalendarIcon className="h-4 w-4" />
 {t('contentCalendar.calendar')}
 </TabsTrigger>
 <TabsTrigger value="accounts" className="flex items-center gap-2">
 <Settings className="h-4 w-4" />
 {t('contentCalendar.accounts')}
 </TabsTrigger>
 <TabsTrigger value="media" className="flex items-center gap-2">
 <Image className="h-4 w-4" />
 {t('contentCalendar.mediaUrl')}
 </TabsTrigger>
 </TabsList>
 </Tabs>
 </div>
 </div>

 <main className="max-md:h-[75vh] max-md:flex-none md:flex-1 overflow-hidden flex flex-col">
 {campaignFilter && (
 <div className="mx-6 mt-4 flex items-center gap-2 px-3 py-2 bg-naya-olive-06 border border-naya-olive-18 rounded-lg text-sm text-[color:var(--salvia-texte)] ">
 <span className="text-xs">→ Filtre campagne actif — uniquement les posts de cette campagne</span>
 <button
 onClick={() => setCampaignFilter(null)}
 className="ml-auto text-[10px] px-2 py-0.5 rounded bg-naya-olive-10 hover:bg-naya-olive-18 transition-colors"
 >
 Voir tous les posts ×
 </button>
 </div>
 )}
 {view === 'pipeline' ? (
 <div className="flex-1 overflow-hidden p-4 md:p-6">
 {isLoading ? (
 <div className="flex items-center justify-center h-full">
 <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--ardoise)]" />
 </div>
 ) : (
 <div className="flex flex-col h-full">
 {selectionVisible.length > 0 && (
 <ActionsGroupees
 ids={selectionVisible}
 projets={projects.map(p => ({ id: p.id, name: p.name }))}
 onFini={() => setSelection([])}
 />
 )}
 <div className="flex gap-4 flex-1 min-h-0 overflow-x-auto">
 {CONTENT_STATUS_STEPS.map(status => {
 const items = filteredContent.filter(c => (c.contentStatus || 'idea') === status);
 return <PipelineColumn key={status} status={status} items={items} />;
 })}
 </div>
 </div>
 )}
 </div>
 ) : view === 'calendar' ? (
 <div className="h-full p-6">
 <div className="calendrier-naya h-full bg-card rounded-2xl border border-border p-4 sm:p-5">
 <DragAndDropCalendar
 localizer={localizer}
 culture={i18n.language?.startsWith('en') ? 'en-US' : 'fr'}
 messages={{
 today: t('contentCalendar.cal.aujourdhui'), previous: '‹', next: '›',
 month: t('contentCalendar.cal.mois'), week: t('contentCalendar.cal.semaine'), day: t('contentCalendar.cal.jour'),
 agenda: t('contentCalendar.cal.liste'), date: t('contentCalendar.cal.date'), time: t('contentCalendar.cal.heure'),
 event: t('contentCalendar.cal.post'), allDay: t('contentCalendar.cal.journee'),
 noEventsInRange: t('contentCalendar.cal.rien'),
 showMore: (n: number) => t('contentCalendar.cal.plus', { n }),
 }}
 formats={{
 weekdayFormat: (d: Date, c?: string, l?: any) => l.format(d, 'EEE', c),
 timeGutterFormat: (d: Date, c?: string, l?: any) => l.format(d, 'HH:mm', c),
 eventTimeRangeFormat: () => '',
 }}
 views={['month', 'week', 'agenda']}
 min={new Date(1970, 0, 1, 7, 0)}
 max={new Date(1970, 0, 1, 23, 0)}
 scrollToTime={new Date(1970, 0, 1, 8, 0)}
 showAllEvents
 events={events}
 startAccessor={(event: object) => (event as ContentEvent).start}
 endAccessor={(event: object) => (event as ContentEvent).end}
 style={{ height: '100%' }}
 onSelectEvent={(event: object) => handleSelectEvent(event as ContentEvent)}
 onEventDrop={handleEventDrop as any}
 onEventResize={handleEventResize as any}
 onSelectSlot={handleSelectSlot as any}
 selectable
 resizable={false}
 draggableAccessor={(e: any) => !((e as ContentEvent).resource?.publishedAt || ['posted', 'posting', 'processing'].includes(((e as ContentEvent).resource as any)?.postStatus ?? ''))}
 eventPropGetter={(event: object) => {
 const ce = event as ContentEvent;
 const r = reseauDuCalendrier(ce.resource.platform);
 return { className: 'post-cal', style: { '--reseau': r.couleur } as React.CSSProperties };
 }}
 components={{
 event: ({ event }: { event: object }) => {
 const ce = event as ContentEvent;
 const r = reseauDuCalendrier(ce.resource.platform);
 const marque = groupe ? marqueDe(ce.resource.projectId) : null;
 return (
 <div className="post-cal-contenu">
 <div className="post-cal-meta">
 <span className="post-cal-point" />
 <span className="post-cal-heure">{format(ce.start, 'HH:mm')}</span>
 <span className="truncate">{r.libelle}</span>
 <BadgeValidation statut={(ce.resource as any).validationStatut} compact />
 </div>
 <div className="post-cal-titre">{ce.title}</div>
 {marque && <div className="post-cal-marque truncate">{marque.name}</div>}
 </div>
 );
 },
 }}
 />
 </div>
 </div>
 ) : view === 'accounts' ? (
 <div className="p-6 h-full overflow-y-auto">
 <div className="space-y-6">
 <div>
 <h2 className="text-xl text-foreground mb-2">{t('contentCalendar.socialMediaAccounts')}</h2>
 <p className="text-naya-olive-55">{t('contentCalendar.socialMediaAccountsDescription')}</p>
 </div>
 <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
 {PLATFORMS.filter(p => ['instagram', 'linkedin', 'twitter', 'facebook'].includes(p.value)).map(platform => {
 const connectedAccount = socialAccounts.find((acc: SocialAccount) => acc.platform === platform.value);
 const isConnected = !!connectedAccount;
 return (
 <Card key={platform.value} className="relative">
 <CardHeader className="pb-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <div className={`w-10 h-10 rounded-lg ${platform.color} flex items-center justify-center text-white text-lg`}>
 {platform.label[0]}
 </div>
 <div>
 <CardTitle className="text-lg">{platform.label}</CardTitle>
 <p className="text-sm text-naya-cream0 mt-1">{isConnected ? t('contentCalendar.connected') : t('contentCalendar.notConnected')}</p>
 </div>
 </div>
 {isConnected ? <Check className="h-5 w-5 text-naya-olive" /> : <X className="h-5 w-5 text-naya-olive-35" />}
 </div>
 </CardHeader>
 <CardContent>
 {isConnected ? (
 <div className="space-y-3">
 <div className="p-3 bg-naya-olive-06 rounded-lg border border-naya-olive-18">
 <div className="flex items-center gap-2 text-naya-olive">
 <Check className="h-4 w-4" />
 <span className="text-sm">{t('contentCalendar.accountConnectedLabel')}</span>
 </div>
 <p className="text-naya-olive text-sm mt-1">{connectedAccount.accountName}</p>
 </div>
 <Button
 variant="outline"
 size="sm"
 onClick={() => disconnectAccountMutation.mutate(connectedAccount.id)}
 disabled={disconnectAccountMutation.isPending}
 className="w-full text-[color:var(--erreur-texte)] border-[rgb(var(--ton-rose-rgb)/0.35)] hover:bg-[rgb(var(--ton-rose-rgb)/0.12)]"
 data-testid={`disconnect-${platform.value}`}
 >
 {disconnectAccountMutation.isPending ? t('contentCalendar.disconnecting') : t('contentCalendar.disconnect')}
 </Button>
 </div>
 ) : (
 <div className="space-y-3">
 <div className="p-3 bg-naya-olive-06 rounded-lg border border-naya-olive-18">
 <p className="text-naya-olive-55 text-sm">{t('contentCalendar.connectTo', { platform: platform.label })}</p>
 </div>
 <Button
 size="sm"
 onClick={() => handleConnectAccount(platform.value)}
 disabled={connectAccountMutation.isPending}
 className="w-full bg-[color:var(--ardoise-bouton)] hover:bg-[color:var(--ardoise-survol)]"
 data-testid={`connect-${platform.value}`}
 >
 {connectAccountMutation.isPending ? t('contentCalendar.connecting') : t('contentCalendar.connecterReseau', { platform: platform.label })}
 <ExternalLink className="h-4 w-4 ml-2" />
 </Button>
 </div>
 )}
 </CardContent>
 </Card>
 );
 })}
 </div>
 <div className="mt-8 p-4 bg-naya-olive-06 rounded-lg border border-naya-olive-18">
 <h3 className="font-medium text-foreground mb-2">{t('contentCalendar.connectionStatus')}</h3>
 <div className="flex items-center gap-4 text-sm text-naya-olive-55">
 <span>{t('contentCalendar.connectedCount', { count: socialAccounts.length })}</span>
 <span>•</span>
 <span>{t('contentCalendar.readyForPosting')}</span>
 </div>
 </div>
 </div>
 </div>
 ) : (
 <div className="p-6 h-full overflow-y-auto">
 <div className="space-y-6">
 <div className="flex items-center justify-between">
 <div>
 <h2 className="text-xl text-foreground mb-2">{t('contentCalendar.mediaLibrary')}</h2>
 <p className="text-naya-olive-55">{t('contentCalendar.mediaLibraryDescription')}</p>
 </div>
 <BoutonFichiers onFichiers={ajouterALaMediatheque} envoi={envoiMedias} className="flex items-center gap-2">
 <Upload className="h-4 w-4" />
 {t('contentCalendar.uploadMedia')}
 </BoutonFichiers>
 </div>
 {mediaLoading ? (
 <div className="text-center py-12">
 <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--ardoise)] mx-auto" />
 <p className="text-naya-olive-55 mt-2">{t('contentCalendar.loadingMedia')}</p>
 </div>
 ) : mediaLibrary.length === 0 ? (
 <div className="text-center py-12">
 <Image className="h-12 w-12 text-naya-olive-35 mx-auto mb-4" />
 <h3 className="text-lg text-foreground mb-2">{t('contentCalendar.noMediaFiles')}</h3>
 <p className="text-naya-olive-55 mb-4">{t('contentCalendar.noMediaDescription')}</p>
 <BoutonFichiers onFichiers={ajouterALaMediatheque} envoi={envoiMedias} className="mx-auto">
 <div className="flex items-center gap-2">
 <Upload className="h-4 w-4" />
 {t('contentCalendar.uploadFirstMedia')}
 </div>
 </BoutonFichiers>
 </div>
 ) : (
 <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
 {mediaLibrary.map((media: MediaLibrary) => {
 const isImage = media.mimeType?.startsWith('image/');
 const isVideo = media.mimeType?.startsWith('video/');
 return (
 <Card key={media.id} className="group relative overflow-hidden hover:shadow-lift transition-all">
 <div className="aspect-square relative bg-naya-olive-10">
 {isImage ? (
 <img src={media.url} alt={media.filename} className="w-full h-full object-cover"
 onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
 ) : isVideo ? (
 <video src={media.url} className="w-full h-full object-cover" muted
 onError={(e) => { (e.target as HTMLVideoElement).style.display = 'none'; }} />
 ) : null}
 <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-30 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
 <div className="flex gap-2">
 <Button size="sm" variant="secondary" className="bg-white text-foreground hover:bg-naya-olive-10"
 onClick={() => window.open(media.url, '_blank')} data-testid={`view-media-${media.id}`}>
 <ExternalLink className="h-3 w-3" />
 </Button>
 <Button size="sm" variant="destructive" onClick={() => handleDeleteMedia(media.id)}
 disabled={deleteMediaMutation.isPending} data-testid={`delete-media-${media.id}`}>
 <Trash2 className="h-3 w-3" />
 </Button>
 </div>
 </div>
 {isVideo && (
 <div className="absolute top-2 right-2 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded">VIDEO</div>
 )}
 </div>
 <CardContent className="p-3">
 <div className="space-y-1">
 <p className="text-sm text-foreground truncate" title={media.filename}>{media.filename}</p>
 <div className="flex items-center justify-between text-xs text-naya-cream0">
 <span>{media.mimeType}</span>
 <span>{formatFileSize(media.size)}</span>
 </div>
 <p className="text-xs text-naya-olive-35">
 {media.createdAt ? jourAffiche(media.createdAt, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) : t('contentCalendar.unknownDate')}
 </p>
 </div>
 </CardContent>
 </Card>
 );
 })}
 </div>
 )}
 {mediaLibrary.length > 0 && (
 <div className="mt-8 p-4 bg-naya-olive-06 rounded-lg border border-naya-olive-18">
 <h3 className="font-medium text-foreground mb-2">{t('contentCalendar.libraryStats')}</h3>
 <div className="flex items-center gap-4 text-sm text-naya-olive-55">
 <span>{t('contentCalendar.totalFiles', { count: mediaLibrary.length })}</span>
 <span>•</span>
 <span>{t('contentCalendar.images', { count: mediaLibrary.filter((m: MediaLibrary) => m.mimeType?.startsWith('image/')).length })}</span>
 <span>•</span>
 <span>{t('contentCalendar.videos', { count: mediaLibrary.filter((m: MediaLibrary) => m.mimeType?.startsWith('video/')).length })}</span>
 </div>
 </div>
 )}
 </div>
 </div>
 )}
 </main>
 </div>
 </div>
 </div>
 );
}
