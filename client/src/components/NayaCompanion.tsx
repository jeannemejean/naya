import { useState, useRef, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { formatLocalDate } from "@/lib/dateUtils";
import { useProject } from "@/lib/project-context";
import { Send, Loader2, ChevronDown } from "lucide-react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import type { ActionFaite, PropositionVue, ReponseAgent } from "@shared/agent";
import { estConsentement } from "@shared/consentement";
import { ActionsFaites } from "@/components/companion/ActionsFaites";
import { Propositions, type SuiviProposition } from "@/components/companion/Propositions";
import { SeanceBandeau, type EtatSeance } from "@/components/companion/SeanceBandeau";
import { useToast } from "@/hooks/use-toast";
import { useAccueilV2Actif } from "@/lib/accueil";
import { useStrategiesActif } from "@/lib/strategies";
import { LigneRecherches } from "@/components/companion/LigneRecherches";
import { aValiderParBouton, avecHistorique, avecMessagesEnAttente, doitInvalider, messageDepuisHistorique, propositionsAAjuster, raisonDeErreur, uneFoisALaFois, type MessageEnAttente } from "@/components/companion/companion-logique";

// ─── Types ────────────────────────────────────────────────────────────────────

// L'agent agit côté serveur (POST /api/companion/chat) : le panneau affiche ce qu'il a
// cherché, ce qu'il a fait (avec « Annuler ») et ce qu'il propose (« Valider » / « Annuler »).
// Il n'exécute plus rien lui-même.
interface Message {
 role: "user" | "assistant";
 content: string;
 faites?: ActionFaite[];
 propositions?: PropositionVue[];
 recherches?: string[];
 isLoading?: boolean;
 /** Écran à ouvrir (messages des routines : « Bilan prêt » → onglet Mesure du projet). */
 lien?: string | null;
}

const RAISONS_PROPOSITION = ["expiree", "deja_traitee", "introuvable"] as const;

// ─── Shared hook: chat state + mutation ──────────────────────────────────────

function useCompanionChat() {
 const queryClient = useQueryClient();
 const { t } = useTranslation();
 const { toast } = useToast();
 const [open, setOpen] = useState(false);
 const [input, setInput] = useState("");
 const [messages, setMessages] = useState<Message[]>([]);
 const historiquePose = useRef(false);
 const attenteMontree = useRef(new Set<number>());
 const { activeProjectId } = useProject();
 // Tout ce que lit l'assistant est secondaire : une panne ici ne touche jamais la page.
 const { data: projects = [] } = useQuery<any[]>({ queryKey: ['/api/projects?limit=200'], throwOnError: false });
 const activeProject = projects.find((p: any) => p.id === activeProjectId) ?? null;
 // Les tâches du jour ne servent qu'au message envoyé : lues à l'ouverture, pas sur chaque page (≈ 4 s).
 const tachesDuJour = () => {
 const jour = formatLocalDate(new Date());
 return { queryKey: ['/api/tasks', jour], queryFn: () => fetchJson(`/api/tasks?date=${jour}`) as Promise<any[]> };
 };
 useQuery<any[]>({ ...tachesDuJour(), enabled: open, throwOnError: false });
 const [suiviPropositions, setSuiviPropositions] = useState<Record<number, SuiviProposition | undefined>>({});
 const invaliderDonnees = () => queryClient.invalidateQueries({ predicate: (q) => doitInvalider(q.queryKey) });

 // Relu à chaque montage (staleTime 0) : le cache ne connaît pas les messages échangés depuis.
 const { data: history, isFetching: historiqueEnLecture } = useQuery<any[]>({
 queryKey: ["/api/companion/history"],
 enabled: open && !historiquePose.current,
 staleTime: 0,
 throwOnError: false,
 });

 const { data: pendingData } = useQuery<{ messages: MessageEnAttente[]; unreadCount: number }>({
 queryKey: ['/api/companion/pending'],
 queryFn: () => fetchJson('/api/companion/pending'),
 refetchInterval: 60 * 1000,
 throwOnError: false,
 });

 // L'historique arrive une à deux secondes APRÈS l'ouverture : on l'attend, une seule fois.
 useEffect(() => {
 if (!open || historiquePose.current || !Array.isArray(history) || historiqueEnLecture) return;
 historiquePose.current = true;
 const anciens = history.map((m: any): Message => messageDepuisHistorique(m));
 setMessages((prev) => avecHistorique(prev, anciens));
 }, [open, history, historiqueEnLecture]);

 // Les messages laissés par Naya : montrés dès qu'ils sont là et que le panneau est ouvert.
 useEffect(() => {
 if (!open || !pendingData) return;
 const attente = pendingData.messages ?? [];
 const { nouveaux } = avecMessagesEnAttente<Message>([], attente, attenteMontree.current);
 if (nouveaux.length === 0) return;
 const deja = new Set(attenteMontree.current);
 nouveaux.forEach((id) => attenteMontree.current.add(id));
 setMessages((prev) => avecMessagesEnAttente(prev, attente, deja).messages);
 // Lus : la pastille s'éteint tout de suite, sans attendre le relevé suivant.
 queryClient.setQueryData(['/api/companion/pending'], { messages: [], unreadCount: 0 });
 nouveaux.forEach((id) => {
 fetch(`/api/companion/pending/${id}/read`, { method: 'POST', credentials: 'include' }).catch(() => {});
 });
 }, [open, pendingData, queryClient]);

 useEffect(() => {
 const handler = async (e: Event) => {
   setOpen(true);
   const detail = (e as CustomEvent).detail;

   // Ce handler faisait `setInput(detail.message)` : il deposait une PAROLE DE NAYA dans le
   // champ de saisie de l'utilisatrice, a la place de son propre texte. Les paroles de Naya
   // passent desormais par les messages en attente, cote serveur — comme toutes les autres.
   //
   // `reloadPending` demande de relire ces messages ; l'effet ci-dessus ajoute les nouveaux.
   if (detail?.reloadPending) {
     await queryClient.refetchQueries({ queryKey: ['/api/companion/pending'] }).catch(() => {});
   }
 };
 window.addEventListener('naya:open-companion', handler);
 return () => window.removeEventListener('naya:open-companion', handler);
 }, [setOpen, queryClient]);

 // Propositions validées par un « oui » écrit, en attente de la réponse du serveur.
 const consentementEnCours = useRef<number[]>([]);
 // Lus par validerProposition (déclarée avant la séance) : l'état de séance et l'envoi d'un texte.
 const etatSeanceRef = useRef<EtatSeance | null>(null);
 // Lignes retenues des propositions sélectionnables (cases décochées) : un « oui » écrit les respecte.
 const selectionsRef = useRef<Record<number, number[] | undefined>>({});
 const noterSelection = (id: number, lignes: number[] | undefined) => { selectionsRef.current[id] = lignes; };
 const envoyerTexteRef = useRef<((texte: string, auto?: boolean) => void) | null>(null);

 const chatMutation = useMutation({
 mutationFn: async ({ message, auto }: { message: string; auto?: boolean }): Promise<ReponseAgent> => {
 const now = new Date();
 // Envoyé avant que les tâches du jour soient là : on attend la lecture déjà lancée.
 const todayTasks = await queryClient.fetchQuery({ ...tachesDuJour(), staleTime: Infinity }).catch(() => [] as any[]);
 const res = await apiRequest(
 "POST",
 "/api/companion/chat",
 {
 message,
 context: {
 currentDate: formatLocalDate(now),
 currentTime: now.toTimeString().slice(0, 5),
 platform: "web",
 ...(auto ? { seanceAuto: true } : {}),
 activeProject: activeProject ? { id: activeProject.id, name: activeProject.name } : null,
 availableProjects: projects.slice(0, 10).map((p: any) => ({ id: p.id, name: p.name })),
 todayTasks: (todayTasks ?? []).slice(0, 60).map((t: any) => ({ id: t.id, title: t.title, completed: t.completed, scheduledTime: t.scheduledTime })),
 },
 conversationHistory: messages.slice(-10).map(m => ({ role: m.role, content: m.content })),
 }
 );
 return res.json();
 },
 onSuccess: (data) => {
 // La séance de redémarrage a pu avancer ou finir pendant ce tour.
 queryClient.invalidateQueries({ queryKey: ['/api/redemarrage'] });
 const faites = Array.isArray(data.faites) ? data.faites : [];
 // « oui » : le serveur a validé les propositions affichées (ou dit qu'elles ont expiré).
 const consenties = consentementEnCours.current;
 consentementEnCours.current = [];
 if (consenties.length > 0) {
 const expiree = String(data.message || "").startsWith("Rien n'a été appliqué");
 setSuiviPropositions(s => {
 const suite = { ...s };
 for (const id of consenties) suite[id] = expiree
 ? { statut: "erreur", cle: "companion.proposition.expiree" }
 : { statut: "validee", reussis: [], echecs: [] };
 return suite;
 });
 invaliderDonnees();
 }
 setMessages(prev => {
 const withoutLoading = prev.filter(m => !m.isLoading);
 return [...withoutLoading, {
 role: "assistant",
 content: data.message,
 faites,
 propositions: Array.isArray(data.propositions) ? data.propositions : [],
 recherches: Array.isArray(data.recherches) ? data.recherches : [],
 }];
 });
 // L'agent a déjà agi côté serveur : on rafraîchit ce qu'il a pu toucher.
 if (faites.length > 0) invaliderDonnees();
 },
 onError: (err: any) => {
 if (consentementEnCours.current.length > 0) {
 const ids = consentementEnCours.current;
 consentementEnCours.current = [];
 setSuiviPropositions(s => { const suite = { ...s }; for (const id of ids) delete suite[id]; return suite; });
 }
 const limit = String(err?.message || err).includes("ai_monthly_limit_reached");
 setMessages(prev => {
 const withoutLoading = prev.filter(m => !m.isLoading);
 return [...withoutLoading, { role: "assistant", content: limit
 ? "Tu as atteint ta limite d'utilisation de l'IA pour ce mois-ci. Je serai de nouveau disponible le mois prochain."
 : "Une erreur est survenue. Réessaie dans un instant." }];
 });
 },
 });

 const validerProposition = async (id: number, lignes?: number[]) => {
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "envoi" } }));
 try {
 const res = await apiRequest("POST", `/api/agent/propositions/${id}/valider`, lignes ? { lignes } : undefined);
 const r: { reussis?: string[]; echecs?: string[] } = await res.json();
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "validee", reussis: r.reussis ?? [], echecs: r.echecs ?? [] } }));
 invaliderDonnees();
 // Séance de redémarrage : la proposition du projet validée, on passe au suivant.
 if (etatSeanceRef.current?.seance) {
 await queryClient.refetchQueries({ queryKey: ['/api/redemarrage'] }).catch(() => {});
 envoyerTexteRef.current?.(t('redemarrage.messageSuite'), true);
 }
 } catch (err) {
 const raison = raisonDeErreur(err, RAISONS_PROPOSITION);
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "erreur", cle: `companion.proposition.${raison ?? "erreur"}` } }));
 }
 };

 const annulerProposition = async (id: number) => {
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "envoi" } }));
 try {
 await apiRequest("POST", `/api/agent/propositions/${id}/annuler`);
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "annulee" } }));
 } catch (err) {
 const raison = raisonDeErreur(err, RAISONS_PROPOSITION);
 setSuiviPropositions(s => ({ ...s, [id]: { statut: "erreur", cle: `companion.proposition.${raison ?? "erreur"}` } }));
 }
 };

 // Envoie un texte (saisi, ou envoyé par la séance de redémarrage).
 // `auto` : message envoyé par la séance de redémarrage, pas un récit de l'utilisatrice.
 const envoyerTexte = (texte: string, auto = false) => {
 const msg = texte.trim();
 if (!msg || chatMutation.isPending) return;
 // « Ajuster » : un nouveau message met de côté les propositions encore en attente.
 const aMettreDeCote = propositionsAAjuster(messages, Object.fromEntries(
 Object.entries(suiviPropositions).map(([k, v]) => [k, v?.statut]),
 ), new Date());
 // « oui » à une proposition sélectionnable (séance de redémarrage) : même chemin que le bouton,
 // avec les lignes cochées ; la séance avance ensuite d'elle-même.
 const selectionnables = new Set(messages.flatMap((m: any) => (m.propositions ?? []).filter((p: PropositionVue) => p.selectionnable).map((p: PropositionVue) => p.id)));
 for (const p of [etatSeanceRef.current?.seance?.propositionEnAttente].filter(Boolean) as PropositionVue[]) selectionnables.add(p.id);
 const parBouton = aValiderParBouton(msg, aMettreDeCote, etatSeanceRef.current?.seance?.propositionEnAttente?.id, selectionnables, suiviPropositions);
 if (parBouton.length > 0) {
 setMessages(prev => [...prev, { role: "user", content: msg }]);
 for (const id of parBouton) validerProposition(id, selectionsRef.current[id]);
 return;
 }
 if (aMettreDeCote.length > 0 && estConsentement(msg)) {
 // « oui » : on ne met rien de côté, le serveur valide la proposition en attente.
 consentementEnCours.current = aMettreDeCote;
 setSuiviPropositions(s => {
 const suite = { ...s };
 for (const id of aMettreDeCote) suite[id] = { statut: "envoi" };
 return suite;
 });
 } else if (aMettreDeCote.length > 0) {
 setSuiviPropositions(s => {
 const suite = { ...s };
 for (const id of aMettreDeCote) suite[id] = { statut: "ajustee" };
 return suite;
 });
 for (const id of aMettreDeCote) {
 apiRequest("POST", `/api/agent/propositions/${id}/annuler`).catch(() => {});
 }
 }
 setMessages(prev => [
 ...prev,
 { role: "user", content: msg },
 { role: "assistant", content: "", isLoading: true },
 ]);
 chatMutation.mutate({ message: msg, auto });
 };

 const handleSend = () => {
 const msg = input.trim();
 if (!msg || chatMutation.isPending) return;
 setInput("");
 envoyerTexte(msg);
 };

 // ─── Séance de redémarrage ───
 const { data: etatSeance, refetch: relireSeance } = useQuery<EtatSeance | null>({
 queryKey: ['/api/redemarrage'],
 queryFn: async () => {
 const res = await fetch('/api/redemarrage', { credentials: 'include' });
 return res.ok ? res.json() : null; // 404 : séance non activée pour ce compte
 },
 enabled: open,
 retry: false,
 throwOnError: false,
 });
 const seanceEnCours = !!etatSeance?.seance;
 const [demarrage, setDemarrage] = useState(false);
 const corpsDemarrage = async () => {
 setDemarrage(true);
 try {
 await apiRequest("POST", "/api/redemarrage/demarrer");
 await relireSeance();
 envoyerTexte(t('redemarrage.messageDepart'), true);
 } catch {
 toast({ title: t('redemarrage.erreur'), variant: 'destructive' });
 } finally {
 setDemarrage(false);
 }
 };
 const corpsDemarrageRef = useRef(corpsDemarrage);
 corpsDemarrageRef.current = corpsDemarrage;
 const demarrerUneFois = useRef(uneFoisALaFois(() => corpsDemarrageRef.current()));
 const demarrerSeance = () => { void demarrerUneFois.current(); };
 const abandonnerSeance = async () => {
 await apiRequest("POST", "/api/redemarrage/abandonner").catch(() => {});
 relireSeance();
 };

 const handleKeyDown = (e: React.KeyboardEvent) => {
 if (e.key === "Enter" && !e.shiftKey) {
 e.preventDefault();
 handleSend();
 }
 };

 etatSeanceRef.current = etatSeance ?? null;
 envoyerTexteRef.current = envoyerTexte;

 return {
 open, setOpen,
 input, setInput,
 etatSeance: etatSeance ?? null, seanceEnCours, demarrerSeance, demarrage, abandonnerSeance, noterSelection,
 messages,
 activeProject,
 chatMutation,
 suiviPropositions,
 validerProposition,
 annulerProposition,
 handleSend,
 handleKeyDown,
 unreadCount: pendingData?.unreadCount ?? 0,
 };
}

// ─── Messages panel (shared between modes) ───────────────────────────────────

function MessagesPanel({ messages, messagesEndRef, suivi, onValider, onAnnuler, onSelection }: {
 messages: Message[];
 messagesEndRef: React.RefObject<HTMLDivElement>;
 suivi: Record<number, SuiviProposition | undefined>;
 onSelection?: (id: number, lignes: number[] | undefined) => void;
 onValider: (id: number, lignes?: number[]) => void;
 onAnnuler: (id: number) => void;
}) {
 const { t } = useTranslation();
 const [, navigate] = useLocation();
 return (
 <div
 className="flex-1 overflow-y-auto min-h-0"
 style={{
 maxHeight: 400,
 padding: '16px',
 display: 'flex',
 flexDirection: 'column',
 gap: 10,
 background: 'var(--background)',
 }}
 >
 {messages.length === 0 && (
 <div style={{ textAlign: 'center', paddingTop: 32, paddingBottom: 32 }}>
 <p
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontSize: '1rem',
 color: 'var(--muted-foreground)',
 marginBottom: 6,
 }}
 >
 Comment puis-je t'aider ?
 </p>
 <p
 style={{
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.625rem',
 letterSpacing: '0.02em',
 fontWeight: 300,
 color: 'var(--muted-foreground)',
 opacity: 0.6,
 }}
 >
 Crée des tâches · Planifie · Réfléchis
 </p>
 </div>
 )}

 {messages.map((msg, i) => (
 <div
 key={i}
 style={{
 display: 'flex',
 justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
 }}
 >
 <div
 style={{
 maxWidth: '82%',
 padding: '10px 13px',
 background: msg.role === "user"
 ? 'var(--primary)'
 : 'var(--card)',
 color: msg.role === "user"
 ? 'var(--primary-foreground)'
 : 'var(--foreground)',
 border: msg.role === "user"
 ? 'none'
 : '1px solid var(--border)',
 borderRadius: msg.role === "user" ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
 }}
 >
 {msg.isLoading ? (
 <span
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontSize: '0.9rem',
 color: 'var(--muted-foreground)',
 letterSpacing: '0.02em',
 }}
 >
 {t('companion.cherche')}
 </span>
 ) : (
 <p
 style={{
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.75rem',
 fontWeight: 300,
 lineHeight: 1.6,
 whiteSpace: 'pre-wrap',
 margin: 0,
 }}
 >
 {msg.content}
 </p>
 )}
 {msg.lien && msg.lien.startsWith('/') && (
 <button
 type="button"
 onClick={() => navigate(msg.lien!)}
 className="mt-2 text-xs underline underline-offset-2 text-foreground hover:opacity-80"
 >
 {t('companion.ouvrir')}
 </button>
 )}
 {!msg.isLoading && msg.role === "assistant" && (
 <>
 <LigneRecherches recherches={msg.recherches ?? []} />
 <ActionsFaites faites={msg.faites ?? []} />
 <Propositions
 propositions={msg.propositions ?? []}
 suivi={suivi}
 onValider={onValider}
 onAnnuler={onAnnuler}
 onSelection={onSelection}
 />
 </>
 )}
 </div>
 </div>
 ))}
 <div ref={messagesEndRef} />
 </div>
 );
}

// ─── Mode "header" — barre inline dans le dashboard ──────────────────────────

export function NayaCompanionBar() {
 const { open, setOpen, input, setInput, messages, activeProject, chatMutation, handleSend, handleKeyDown, unreadCount, suiviPropositions, validerProposition, annulerProposition, etatSeance, demarrerSeance, demarrage, abandonnerSeance, noterSelection } = useCompanionChat();
 const [seanceMiseDeCote, setSeanceMiseDeCote] = useState(false);
 const { t } = useTranslation();
 const messagesEndRef = useRef<HTMLDivElement>(null);
 const inputRef = useRef<HTMLInputElement>(null);
 const containerRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
 messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
 }, [messages]);

 // Close on outside click
 useEffect(() => {
 if (!open) return;
 const handler = (e: MouseEvent) => {
 if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
 setOpen(false);
 }
 };
 document.addEventListener("mousedown", handler);
 return () => document.removeEventListener("mousedown", handler);
 }, [open, setOpen]);

 const openAndFocus = () => {
 setOpen(true);
 setTimeout(() => inputRef.current?.focus(), 50);
 };

 return (
 <div ref={containerRef} className="relative">
 {/* Barre de saisie permanente */}
 <div
 onClick={openAndFocus}
 style={{
 display: 'flex',
 alignItems: 'center',
 gap: 8,
 height: 36,
 paddingLeft: 12,
 paddingRight: 8,
 border: `1px solid ${open ? 'var(--primary)' : 'var(--border)'}`,
 background: 'var(--muted)',
 borderRadius: 20,
 cursor: 'text',
 width: open ? 300 : 240,
 transition: 'width 200ms ease, border-color 150ms ease',
 boxShadow: open ? '0 0 0 3px rgba(43,45,28,0.10)' : 'none',
 }}
 >
 <div style={{ position: 'relative', flexShrink: 0 }}>
 <span
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontSize: '0.875rem',
 fontWeight: 500,
 color: open ? 'var(--accent)' : 'var(--muted-foreground)',
 lineHeight: 1,
 }}
 >
 N
 </span>
 {!open && unreadCount > 0 && (
 <span
 style={{
 position: 'absolute',
 top: -4,
 right: -4,
 width: 8,
 height: 8,
 background: 'var(--accent)',
 }}
 />
 )}
 </div>
 <input
 ref={inputRef}
 value={input}
 onChange={e => setInput(e.target.value)}
 onKeyDown={handleKeyDown}
 onFocus={() => setOpen(true)}
 placeholder="Parle à Naya…"
 style={{
 flex: 1,
 background: 'transparent',
 border: 'none',
 outline: 'none',
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.75rem',
 fontWeight: 300,
 color: 'var(--foreground)',
 minWidth: 0,
 }}
 disabled={chatMutation.isPending}
 />
 {input.trim() && (
 <button
 onClick={e => { e.stopPropagation(); handleSend(); }}
 disabled={chatMutation.isPending}
 style={{
 flexShrink: 0,
 width: 22,
 height: 22,
 background: 'var(--primary)',
 border: 'none',
 borderRadius: '50%',
 cursor: 'pointer',
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 }}
 >
 {chatMutation.isPending
 ? <Loader2 style={{ width: 10, height: 10, color: 'var(--primary-foreground)' }} className="animate-spin" />
 : <Send style={{ width: 10, height: 10, color: 'var(--primary-foreground)' }} />
 }
 </button>
 )}
 </div>

 {/* Dropdown panel */}
 {open && (
 <div
 className="fixed top-14 right-4 z-50 flex flex-col overflow-hidden"
 style={{
 width: 380,
 maxWidth: 'calc(100vw - 32px)',
 maxHeight: 'min(560px, calc(100dvh - 72px))',
 background: 'var(--card)',
 border: '1px solid var(--border)',
 borderRadius: 16,
 boxShadow: '0 24px 60px -36px rgba(43,45,28,0.40), 0 4px 16px rgba(43,45,28,0.12)',
 }}
 >
 {/* Header */}
 <div
 className="flex items-center justify-between px-4 py-2.5"
 style={{ borderBottom: '1px solid var(--border)', background: 'var(--primary)' }}
 >
 <div className="flex items-center gap-2">
 <span
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontWeight: 600,
 fontSize: '0.9375rem',
 color: 'var(--primary-foreground)',
 }}
 >
 Naya
 </span>
 {activeProject && (
 <span
 style={{
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.5625rem',
 letterSpacing: '0.02em',
 fontWeight: 300,
 color: 'var(--primary-foreground)',
 opacity: 0.6,
 border: '1px solid var(--primary-foreground)',
 padding: '1px 5px',
 }}
 >
 {activeProject.name}
 </span>
 )}
 </div>
 <button
 onClick={() => setOpen(false)}
 style={{
 background: 'none',
 border: 'none',
 cursor: 'pointer',
 color: 'var(--primary-foreground)',
 opacity: 0.7,
 display: 'flex',
 alignItems: 'center',
 }}
 >
 <ChevronDown style={{ width: 14, height: 14 }} />
 </button>
 </div>

 <SeanceBandeau
 etat={etatSeance && !(seanceMiseDeCote && !etatSeance.seance) ? etatSeance : etatSeance && { ...etatSeance, proposer: false }}
 envoiEnCours={chatMutation.isPending || demarrage}
 propositionsAffichees={new Set(messages.flatMap((m: any) => (m.propositions ?? []).map((p: PropositionVue) => p.id)))}
 suivi={suiviPropositions}
 onCommencer={demarrerSeance}
 onPlusTard={() => (etatSeance?.seance ? setOpen(false) : setSeanceMiseDeCote(true))}
 onAbandonner={abandonnerSeance}
 onValider={validerProposition}
 onAnnuler={annulerProposition}
 onSelection={noterSelection}
 />

 <MessagesPanel messages={messages} messagesEndRef={messagesEndRef} suivi={suiviPropositions} onValider={validerProposition} onAnnuler={annulerProposition} onSelection={noterSelection} />

 {/* Input dans le panel */}
 <div style={{ borderTop: '1px solid var(--border)', padding: 10 }}>
 <div className="flex items-end gap-2">
 <Textarea
 value={input}
 onChange={e => setInput(e.target.value)}
 onKeyDown={handleKeyDown}
 placeholder={t('companion.placeholder')}
 className="resize-none min-h-[38px] max-h-[100px] text-sm py-2 px-3"
 rows={1}
 disabled={chatMutation.isPending}
 />
 <Button
 size="icon"
 onClick={handleSend}
 disabled={!input.trim() || chatMutation.isPending}
 className="h-9 w-9 flex-shrink-0"
 >
 {chatMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
 </Button>
 </div>
 </div>
 </div>
 )}
 </div>
 );
}

// ─── Mode "floating" — bouton flottant (toutes les autres pages) ──────────────

export default function NayaCompanion() {
 const { open, setOpen, input, setInput, messages, activeProject, chatMutation, handleSend, handleKeyDown, unreadCount, suiviPropositions, validerProposition, annulerProposition, etatSeance, demarrerSeance, demarrage, abandonnerSeance, noterSelection } = useCompanionChat();
 const [seanceMiseDeCote, setSeanceMiseDeCote] = useState(false);
 const { t } = useTranslation();
 // Avec les stratégies, « Demander à Naya » est dans le menu : plus de bouton posé sur le contenu.
 const [v2, strategies] = [useAccueilV2Actif(), useStrategiesActif()];
 const dansLeMenu = v2 && strategies;
 const messagesEndRef = useRef<HTMLDivElement>(null);
 const textareaRef = useRef<HTMLTextAreaElement>(null);

 useEffect(() => {
 messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
 }, [messages]);

 // Ouvert : on peut écrire tout de suite (pas au téléphone, où le clavier cacherait la conversation),
 // et Échap ferme, sauf si une fenêtre posée par-dessus vient déjà de s'en servir.
 useEffect(() => {
 if (!open) return;
 if (window.matchMedia('(min-width: 768px)').matches) textareaRef.current?.focus();
 const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setOpen(false); };
 window.addEventListener('keydown', surTouche);
 return () => window.removeEventListener('keydown', surTouche);
 }, [open, setOpen]);

 return (
 <>
 {/* Bouton flottant Naya — sous 768 px, remonté au-dessus de la pilule de navigation du bas */}
 {!open && !dansLeMenu && (
 <div className="fixed bottom-[88px] md:bottom-6 right-6 z-50">
 <div className="relative">
 <button
 onClick={() => setOpen(true)}
 style={{
 width: 52,
 height: 52,
 background: 'var(--primary)',
 border: '1px solid rgba(43,45,28,0.18)',
 borderRadius: 14,
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 cursor: 'pointer',
 transition: 'all 150ms ease',
 boxShadow: '0 8px 28px rgba(43,45,28,0.16)',
 }}
 onMouseEnter={e => ((e.currentTarget as HTMLElement).style.background = 'var(--accent)')}
 onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = 'var(--primary)')}
 aria-label="Ouvrir Naya"
 >
 <span
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontWeight: 600,
 fontSize: '1.375rem',
 color: 'var(--primary-foreground)',
 lineHeight: 1,
 letterSpacing: '-0.02em',
 }}
 >
 N
 </span>
 </button>
 {unreadCount > 0 && (
 <span
 style={{
 position: 'absolute',
 top: -4,
 right: -4,
 width: 16,
 height: 16,
 background: 'var(--accent)',
 display: 'flex',
 alignItems: 'center',
 justifyContent: 'center',
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.5rem',
 fontWeight: 400,
 color: 'var(--primary-foreground)',
 }}
 >
 {unreadCount > 9 ? '9+' : unreadCount}
 </span>
 )}
 </div>
 </div>
 )}

 {/* Panneau de chat */}
 {open && (
 <div
 role="dialog"
 aria-label={t('companion.title')}
 className="fixed bottom-6 right-4 sm:right-6 z-50 flex flex-col overflow-hidden"
 style={{
 width: 380,
 maxWidth: 'calc(100vw - 32px)',
 maxHeight: 'min(600px, calc(100dvh - 48px))',
 background: 'var(--card)',
 border: '1px solid var(--border)',
 borderRadius: 16,
 boxShadow: '0 24px 60px -36px rgba(43,45,28,0.40), 0 4px 16px rgba(43,45,28,0.12)',
 }}
 >
 {/* Header */}
 <div
 className="flex items-center justify-between px-4 py-3"
 style={{
 borderBottom: '1px solid var(--border)',
 background: 'var(--primary)',
 }}
 >
 <div className="flex items-center gap-3">
 <span
 style={{
 fontFamily: '"Questrial", system-ui, sans-serif',
 fontWeight: 600,
 fontSize: '1rem',
 color: 'var(--primary-foreground)',
 letterSpacing: '-0.01em',
 }}
 >
 {t('companion.title')}
 </span>
 {activeProject && (
 <span
 style={{
 fontFamily: '"IBM Plex Mono", monospace',
 fontSize: '0.5625rem',
 letterSpacing: '0.02em',
 fontWeight: 300,
 color: 'var(--primary-foreground)',
 opacity: 0.6,
 border: '1px solid var(--primary-foreground)',
 padding: '1px 6px',
 }}
 >
 {activeProject.name}
 </span>
 )}
 </div>
 <button
 type="button"
 onClick={() => setOpen(false)}
 aria-label={t('companion.fermer')}
 style={{
 color: 'var(--primary-foreground)',
 opacity: 0.7,
 background: 'none',
 border: 'none',
 cursor: 'pointer',
 padding: 0,
 display: 'flex',
 alignItems: 'center',
 }}
 >
 <ChevronDown style={{ width: 16, height: 16 }} />
 </button>
 </div>

 <SeanceBandeau
 etat={etatSeance && !(seanceMiseDeCote && !etatSeance.seance) ? etatSeance : etatSeance && { ...etatSeance, proposer: false }}
 envoiEnCours={chatMutation.isPending || demarrage}
 propositionsAffichees={new Set(messages.flatMap((m: any) => (m.propositions ?? []).map((p: PropositionVue) => p.id)))}
 suivi={suiviPropositions}
 onCommencer={demarrerSeance}
 onPlusTard={() => (etatSeance?.seance ? setOpen(false) : setSeanceMiseDeCote(true))}
 onAbandonner={abandonnerSeance}
 onValider={validerProposition}
 onAnnuler={annulerProposition}
 onSelection={noterSelection}
 />

 <MessagesPanel messages={messages} messagesEndRef={messagesEndRef} suivi={suiviPropositions} onValider={validerProposition} onAnnuler={annulerProposition} onSelection={noterSelection} />

 {/* Input */}
 <div style={{ borderTop: '1px solid var(--border)', padding: 12 }}>
 <div className="flex items-end gap-2">
 <Textarea
 ref={textareaRef}
 value={input}
 onChange={e => setInput(e.target.value)}
 onKeyDown={handleKeyDown}
 placeholder={t('companion.placeholder')}
 className="resize-none min-h-[40px] max-h-[120px] text-sm py-2 px-3"
 rows={1}
 disabled={chatMutation.isPending}
 />
 <Button
 size="icon"
 onClick={handleSend}
 disabled={!input.trim() || chatMutation.isPending}
 className="h-9 w-9 rounded-lg flex-shrink-0"
 aria-label={t('companion.send')}
 >
 {chatMutation.isPending ? (
 <Loader2 className="h-4 w-4 animate-spin" />
 ) : (
 <Send className="h-4 w-4" />
 )}
 </Button>
 </div>
 </div>
 </div>
 )}
 </>
 );
}
