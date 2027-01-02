import { COULEUR_PROJET_DEFAUT } from "@/lib/couleurs-projet";
import { useState, useEffect, useRef } from "react";
import { voiesPlanning } from "@/lib/voies-planning";
import { CLE_MUTATION_COCHAGE, cocherDansLeCache, derniereCocheEnVol } from "@/lib/cochage-optimiste";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_TODAY_VIEW, nextPlannerDay, tasksForPlannerDay, type TodayView } from "@/lib/today-view";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { isUnauthorizedError } from "@/lib/authUtils";
import {
 Loader2, Plus, List, LayoutGrid, Clock, CheckCircle2, Circle, X, RotateCcw,
 Target, Sparkles, ClipboardList, MessageCircle, Package, Zap,
 Sunrise, Sun, Moon, Lock, Flag, AlertCircle, Check, ChevronLeft, ChevronRight, Pencil,
} from "lucide-react";
import { useProject } from "@/lib/project-context";
import { taskPaletteFor, NAYA_TASK_PALETTES } from "@/lib/task-palette";
import { useAutoRebalance } from "@/hooks/use-auto-rebalance";
import { useTranslation } from "react-i18next";
import TaskWorkspace from "@/components/task-workspace";
import { useCocherAvecLivrable } from "@/hooks/useCocherAvecLivrable";
import { estTacheDeProduction } from "@shared/livrables";
import { basculerEvenementAgenda, estEvenementAgenda } from "@/lib/agenda-api";
import GeneratingOverlay from "@/components/GeneratingOverlay";
import TaskFeedbackModal from "@/components/task-feedback-modal";
import TaskEditDialog from "@/components/task-edit-dialog";
import { useRefuserTache } from "@/hooks/useRefuserTache";
import type { Project } from "@shared/schema";

interface Task {
 id: number;
 title: string;
 description: string;
 type: string;
 category: string;
 priority: number;
 completed: boolean;
 completedAt?: string;
 dueDate?: string;
 projectId?: number;
 suggestedStartTime?: string;
 suggestedEndTime?: string;
 estimatedDuration?: number;
 source?: string;
 taskEnergyType?: string;
 setupCost?: string;
 canBeFragmented?: boolean;
 recommendedTimeOfDay?: string;
 workflowGroup?: string;
 activationPrompt?: string;
}

const ENERGY_BADGES: Record<string, { icon: React.ElementType; label: string; cls: string }> = {
 deep_work: { icon: Target, label: 'Focus', cls: 'bg-naya-olive-06 text-[color:var(--salvia-texte)] ' },
 creative: { icon: Sparkles, label: 'Créatif', cls: 'bg-[rgb(var(--ton-rose-rgb)/0.12)] text-[color:var(--mauve-texte)] ' },
 admin: { icon: ClipboardList, label: 'Admin', cls: 'bg-naya-olive-10 text-naya-cream0 ' },
 social: { icon: MessageCircle, label: 'Social', cls: 'bg-naya-olive-06 text-naya-olive ' },
 logistics: { icon: Package, label: 'Logistique', cls: 'bg-[rgb(var(--ton-jaune-rgb)/0.12)] text-[color:var(--sulphur-texte)] ' },
 execution: { icon: Zap, label: 'Action', cls: 'bg-[rgb(var(--ton-jaune-rgb)/0.12)] text-[color:var(--sulphur-texte)] ' },
};

const TIME_OF_DAY_HINTS: Record<string, { icon: React.ElementType; label: string }> = {
 morning: { icon: Sunrise, label: 'Matin' },
 afternoon: { icon: Sun, label: 'Après-midi' },
 evening: { icon: Moon, label: 'Soir' },
};

// La palette des tâches vit dans @/lib/task-palette — une seule pour toute l'application.
//
// Ce fichier portait deux tableaux locaux, clair et sombre, choisis selon `theme === 'dark'`.
// Le thème par défaut étant 'dark' alors qu'aucun vrai mode sombre n'existe en CSS, le
// dashboard peignait des teintes sombres et sourdes sur un fond clair — et surtout des
// couleurs sans rapport avec celles du planning pour les mêmes tâches.
function getTaskCardPalette(task: Task, _projects: Project[]) {
 if (task.completed) return null; // completed tasks get muted style
 if (task.projectId) return taskPaletteFor(task.projectId);
 // Repli par type d'énergie, dans la MÊME palette : une tâche sans projet reste colorée.
 const energyMap: Record<string, number> = {
 deep_work: 3, creative: 0, admin: 3, social: 2, logistics: 5, execution: 1,
 };
 const eIdx = task.taskEnergyType ? (energyMap[task.taskEnergyType] ?? 0) : 0;
 return NAYA_TASK_PALETTES[eIdx % NAYA_TASK_PALETTES.length];
}

const CATEGORY_COLORS: Record<string, string> = {
 trust: 'bg-secondary/10 text-secondary',
 conversion: 'bg-accent/10 text-accent',
 engagement: 'bg-info/10 text-info',
 visibility: 'bg-primary/10 text-primary',
 planning: 'bg-[rgb(var(--ton-rose-rgb)/0.20)] text-[color:var(--mauve-texte)] ',
};

// Icône par type de tâche (vue planner) — retourne un composant JSX
function TypeIcon({ type, className = "h-3 w-3" }: { type: string; className?: string }) {
 if (type === 'content') return <ClipboardList className={className} />;
 if (type === 'outreach') return <MessageCircle className={className} />;
 if (type === 'admin') return <Zap className={className} />;
 return <ClipboardList className={className} />;
}

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7);

function formatHour(h: number) {
 return h < 12 ? `${h}am` : h === 12 ? '12pm' : `${h - 12}pm`;
}

function getProjectColor(projectId: number | undefined, projects: Project[]): string {
 if (!projectId) return COULEUR_PROJET_DEFAUT;
 const p = projects.find(p => p.id === projectId);
 return p?.color || COULEUR_PROJET_DEFAUT;
}

function PlannerTaskPopover({ task, projects, onToggle, onOpen, onRefuse, onEdit, isToggling }: {
 task: Task;
 projects: Project[];
 onToggle: (task: Task) => void;
 onOpen: (task: Task) => void;
 onRefuse: (task: Task) => void;
 onEdit: (task: Task) => void;
 isToggling: boolean;
}) {
 const { t } = useTranslation();
 const projColor = getProjectColor(task.projectId, projects);
 const project = task.projectId ? projects.find(p => p.id === task.projectId) : null;

 return (
 <PopoverContent className="w-72 p-4" side="right" align="start">
 <div className="space-y-3">
 <div className="flex items-start gap-2">
 <TypeIcon type={task.type} className="h-4 w-4 mt-0.5 flex-shrink-0 text-muted-foreground" />
 <div className="flex-1 min-w-0">
 <p className="font-semibold text-sm text-foreground leading-tight">{task.title}</p>
 {task.description && (
 <p className="text-xs text-naya-cream0 mt-1 line-clamp-3">{task.description}</p>
 )}
 </div>
 </div>

 <div className="flex flex-wrap gap-1.5">
 {task.category && (
 <Badge className={`${CATEGORY_COLORS[task.category] || 'bg-naya-olive-10 text-naya-olive-55'} text-xs h-5 border-0`}>
 {task.category}
 </Badge>
 )}
 {task.estimatedDuration && (
 <span className="text-xs text-naya-olive-35 flex items-center gap-0.5">
 <Clock className="h-3 w-3" />
 {task.estimatedDuration}m
 </span>
 )}
 {project && (
 <span className="text-xs flex items-center gap-1" style={{ color: projColor }}>
 <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: projColor }} />
 {project.icon} {project.name}
 </span>
 )}
 </div>

 {(task as any).activationPrompt && !task.completed && (
 <div className="bg-naya-olive-06 border border-naya-olive-10 rounded-md px-2.5 py-2">
 <p className="text-[11px] text-[color:var(--salvia-texte)] leading-snug">
 <span className="font-medium">{t('todaysTasks.toStart')} </span>{(task as any).activationPrompt}
 </p>
 </div>
 )}

 {!estEvenementAgenda(task as any) && (
 <Button
 size="sm"
 variant="outline"
 className="w-full h-8 text-xs"
 onClick={() => onOpen(task)}
 >
 {estTacheDeProduction(task.title) && !task.completed ? t('todaysTasks.realizeTask') : t('todaysTasks.openTask')}
 </Button>
 )}

 {!estEvenementAgenda(task as any) && (
 <Button
 size="sm"
 variant="outline"
 className="w-full h-8 text-xs gap-1.5"
 onClick={() => onEdit(task)}
 >
 <Pencil className="h-3 w-3" />{t('taskEdit.edit')}
 </Button>
 )}

 {!estEvenementAgenda(task as any) && !task.completed && (
 <Button
 size="sm"
 variant="outline"
 className="w-full h-8 text-xs"
 onClick={() => onRefuse(task)}
 >
 {t('taskFeedback.refuse')}
 </Button>
 )}

 <Button
 size="sm"
 variant={task.completed ? "outline" : "default"}
 className="w-full h-8 text-xs gap-1.5"
 onClick={() => onToggle(task)}
 disabled={isToggling}
 >
 {isToggling ? (
 <Loader2 className="h-3 w-3 animate-spin" />
 ) : task.completed ? (
 <><Circle className="h-3 w-3" />{t('todaysTasks.markIncomplete')}</>
 ) : (
 <><CheckCircle2 className="h-3 w-3" />{t('todaysTasks.markComplete')}</>
 )}
 </Button>
 </div>
 </PopoverContent>
 );
}

export default function TodaysTasks() {
 const { t } = useTranslation();
 const { toast } = useToast();
 const queryClient = useQueryClient();
 const { activeProjectId } = useProject();
 const [isGenerating, setIsGenerating] = useState(false);
 // Vue par défaut = planning horaire (pas une to-do liste plate).
 const [viewMode, setViewMode] = useState<TodayView>(DEFAULT_TODAY_VIEW);
 // Jour affiché dans le planning : 0 = aujourd'hui, 1 = demain (bascule via flèche latérale).
 const [plannerDay, setPlannerDay] = useState<0 | 1>(0);
 const [openPopover, setOpenPopover] = useState<number | null>(null);
 const [focusLivrables, setFocusLivrables] = useState(false);
 const [workspaceTask, setWorkspaceTask] = useState<Task | null>(null);
 const { triggerAutoRebalance } = useAutoRebalance();
 const [feedbackTask, setFeedbackTask] = useState<Task | null>(null);
 const [refusTask, setRefusTask] = useState<Task | null>(null);
 const refuserMutation = useRefuserTache(() => setRefusTask(null));
 const [editTask, setEditTask] = useState<Task | null>(null);
 const [replanOpen, setReplanOpen] = useState(false);
 const [replanPreview, setReplanPreview] = useState<any>(null);
 const [replanLoading, setReplanLoading] = useState(false);

 const today = (() => {
 const d = new Date();
 const y = d.getFullYear();
 const m = String(d.getMonth() + 1).padStart(2, '0');
 const day = String(d.getDate()).padStart(2, '0');
 return `${y}-${m}-${day}`;
 })();

 // Fenêtre de 7 jours : si aujourd'hui est vide, on peut afficher le prochain jour planifié
 const weekEnd = (() => {
 const d = new Date();
 d.setDate(d.getDate() + 6);
 return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
 })();

 const tasksQueryKey = activeProjectId
 ? ['/api/tasks/range', { start: today, end: today, projectId: activeProjectId }]
 : ['/api/tasks/range', { start: today, end: today }];

 const tasksUrl = activeProjectId
 ? `/api/tasks/range?start=${today}&end=${today}&projectId=${activeProjectId}`
 : `/api/tasks/range?start=${today}&end=${today}`;

 const { data: tasks = [], isLoading } = useQuery<Task[]>({
 queryKey: tasksQueryKey,
 queryFn: async () => {
 const res = await fetch(tasksUrl, { credentials: 'include' });
 if (!res.ok) throw new Error(await res.text());
 return res.json();
 },
 retry: false,
 refetchInterval: 2 * 60 * 1000,
 });

 // Tâches des 7 prochains jours — requête conditionnelle si aujourd'hui est vide
 const upcomingQueryKey = activeProjectId
 ? ['/api/tasks/range', { start: today, end: weekEnd, projectId: activeProjectId, scope: 'week' }]
 : ['/api/tasks/range', { start: today, end: weekEnd, scope: 'week' }];

 const upcomingUrl = activeProjectId
 ? `/api/tasks/range?start=${today}&end=${weekEnd}&projectId=${activeProjectId}`
 : `/api/tasks/range?start=${today}&end=${weekEnd}`;

 const { data: upcomingRaw = [] } = useQuery<Task[]>({
 queryKey: upcomingQueryKey,
 queryFn: async () => {
 const res = await fetch(upcomingUrl, { credentials: 'include' });
 if (!res.ok) return [];
 return res.json();
 },
 enabled: !isLoading, // ne charge qu'après la query principale
 retry: false,
 });

 const { data: projects = [] } = useQuery<Project[]>({
 queryKey: ['/api/projects?limit=200'],
 });

 const { data: dependencies = [] } = useQuery<any[]>({
 queryKey: ['/api/tasks/dependencies', activeProjectId],
 queryFn: async () => {
 const url = activeProjectId ? `/api/tasks/dependencies?projectId=${activeProjectId}` : '/api/tasks/dependencies';
 const res = await fetch(url, { credentials: 'include' });
 return res.json();
 },
 });

 const blockedByMap: Record<number, number> = {};
 const followsMap: Record<number, number> = {};
 for (const dep of dependencies) {
 if (dep.relationType === 'blocked_by') blockedByMap[dep.taskId] = dep.dependsOnTaskId;
 else if (dep.relationType === 'follows') followsMap[dep.taskId] = dep.dependsOnTaskId;
 }

 const deleteFeedbackMutation = useMutation({
 mutationFn: async ({ taskId, feedbackType, reason, freeText }: { taskId: number; feedbackType: string; reason: string; freeText?: string }) => {
 if (feedbackType === 'deleted') {
 const res = await apiRequest("DELETE", `/api/tasks/${taskId}`, { feedbackType, reason, freeText });
 return res.json();
 } else {
 const res = await apiRequest("POST", `/api/tasks/${taskId}/feedback`, { feedbackType, reason, freeText });
 return res.json();
 }
 },
 onSuccess: (_, vars) => {
 if (vars.feedbackType === 'deleted') {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 toast({ title: t('todaysTasks.taskRemoved') });
 triggerAutoRebalance();
 } else {
 toast({ title: t('todaysTasks.nayaNotedFeedback') });
 }
 setFeedbackTask(null);
 },
 onError: () => {
 toast({ title: t('common.error'), description: t('todaysTasks.failedFeedback'), variant: "destructive" });
 },
 });

 const replanMutation = useMutation({
 mutationFn: async () => {
 setReplanLoading(true);
 const res = await apiRequest("POST", "/api/tasks/replan", { projectId: activeProjectId, scope: "today" });
 return res.json();
 },
 onSuccess: (data) => {
 setReplanPreview(data);
 setReplanOpen(true);
 setReplanLoading(false);
 },
 onError: () => {
 toast({ title: t('common.error'), description: t('todaysTasks.failedReplan'), variant: "destructive" });
 setReplanLoading(false);
 },
 });

 const applyReplanMutation = useMutation({
 mutationFn: async () => {
 const res = await apiRequest("POST", "/api/tasks/replan/apply", {
 tasks: replanPreview?.suggestedTasks,
 projectId: activeProjectId,
 });
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 setReplanOpen(false);
 setReplanPreview(null);
 toast({ title: t('todaysTasks.replanApplied'), description: t('todaysTasks.replanAppliedDescription') });
 },
 onError: () => {
 toast({ title: t('common.error'), description: t('todaysTasks.failedApplyReplan'), variant: "destructive" });
 },
 });

 const toggleTaskMutation = useMutation({
 mutationKey: CLE_MUTATION_COCHAGE,
 mutationFn: async (taskId: number) => {
 const res = await apiRequest("POST", `/api/tasks/${taskId}/toggle`);
 return res.json();
 },
 // Cochage instantané : la tâche se barre au clic (lib/cochage-optimiste.ts), le serveur suit.
 onMutate: async (taskId: number) => {
 setOpenPopover(null);
 return { annuler: await cocherDansLeCache(queryClient, taskId) };
 },
 // Cocher ne déplace rien d'autre : le planning ne bouge pas sous les yeux (arbitrage du 17 sept. 2026).
 onSettled: () => {
 if (!derniereCocheEnVol(queryClient)) return;
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 queryClient.invalidateQueries({ queryKey: ['/api/dashboard/schedule-preview'] });
 },
 onError: (error, _id, ctx) => {
 ctx?.annuler();
 if (isUnauthorizedError(error)) {
 toast({ title: t('todaysTasks.unauthorized'), description: t('todaysTasks.loggingIn'), variant: "destructive" });
 setTimeout(() => { window.location.href = "/"; }, 500); // "/" = Landing (login). /api/login servait le SPA → page 404 si encore authentifié.
 return;
 }
 toast({ title: t('common.error'), description: t('todaysTasks.failedUpdateTask'), variant: "destructive" });
 },
 });

 // Cocher une tâche de production sans livrable ouvre le dépôt (sans bloquer).
 const cocherAvecLivrable = useCocherAvecLivrable({
 cocher: (id) => toggleTaskMutation.mutate(id),
 ouvrirDepot: (task) => { setOpenPopover(null); setFocusLivrables(true); setWorkspaceTask(task as any); },
 });

 // « Ouvrir / Réaliser la tâche » depuis la bulle du planning : ouvre le panneau complet.
 // Pour une tâche de production non terminée, on arrive directement sur le dépôt.
 const ouvrirTache = (task: Task) => {
   setOpenPopover(null);
   setFocusLivrables(estTacheDeProduction(task.title) && !task.completed);
   setWorkspaceTask(task);
 };

 // Un événement Google Agenda se coche dans Naya seulement (jamais dans l'agenda), sans
 // dépôt de livrable ni rééquilibrage de la semaine. Les vraies tâches passent par le dépôt.
 const agendaMutation = useMutation({
   mutationFn: (task: Task) => basculerEvenementAgenda(task as any),
   onSuccess: () => {
     setOpenPopover(null);
     queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
     queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
   },
   onError: () => {
     toast({ title: t('common.error'), description: t('todaysTasks.failedUpdateTask'), variant: "destructive" });
   },
 });
 const cocherTache = (task: Task) => {
   if (estEvenementAgenda(task as any)) agendaMutation.mutate(task);
   else void cocherAvecLivrable(task);
 };

 const generateTasksMutation = useMutation({
 mutationFn: async () => {
 setIsGenerating(true);
 const now = new Date();
 const clientTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
 const d = now;
 const clientToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
 // projectId: null → le serveur génère pour TOUS les projets (pas seulement l'actif).
 const body = { projectId: null, clientToday, clientTime };
 const res = await apiRequest("POST", "/api/tasks/generate-daily", body);
 return res.json();
 },
 onSuccess: (data: any) => {
 // Invalider les deux clés — la query utilise /api/tasks/range, pas /api/tasks
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 const rr = data?.realismReport;
 if (rr && (rr.deferredCount > 0 || rr.workflowBundlesDeferredCount > 0 || rr.contextSwitchCorrected)) {
 const parts: string[] = [t('todaysTasks.tasksGenerated')];
 if (rr.deferredCount > 0) parts.push(t('todaysTasks.movedTomorrow', { count: rr.deferredCount }));
 if (rr.workflowBundlesDeferredCount > 0) parts.push(t('todaysTasks.bundlesPreserved', { count: rr.workflowBundlesDeferredCount }));
 if (rr.contextSwitchCorrected) parts.push(t('todaysTasks.contextSwitchBalanced'));
 toast({ title: parts[0], description: parts.slice(1).join(' · ') || undefined });
 } else {
 toast({ title: t('todaysTasks.newTasksGenerated'), description: t('todaysTasks.newTasksDescription') });
 }
 },
 onError: (error) => {
 if (isUnauthorizedError(error)) {
 toast({ title: t('todaysTasks.unauthorized'), variant: "destructive" });
 setTimeout(() => { window.location.href = "/"; }, 500); // "/" = Landing (login). /api/login servait le SPA → page 404 si encore authentifié.
 return;
 }
 const errMsg = error?.message || '';
 const message = errMsg.includes("429") || errMsg.includes("quota")
 ? t('todaysTasks.aiUnavailable')
 : t('todaysTasks.failedGenerateTasks');
 toast({ title: t('todaysTasks.tasksGeneration'), description: message, variant: "destructive" });
 },
 onSettled: () => setIsGenerating(false),
 });

 // Exclure les jalons virtuels (injectés par /api/tasks/range pour la vue planning)
 const realTasks = tasks.filter((t: Task) => (t as any).type !== 'milestone' && (t as any).source !== 'milestone');

 // Si aujourd'hui est vide, calculer le prochain jour planifié cette semaine
 const upcomingReal = upcomingRaw.filter((t: Task) =>
 (t as any).type !== 'milestone' && (t as any).source !== 'milestone' && !t.completed
 );
 const nextScheduledDate = realTasks.length === 0
 ? upcomingReal.reduce((min: string | null, t: Task) => {
 const d = (t as any).scheduledDate as string | undefined;
 if (!d || d === today) return min;
 return min === null || d < min ? d : min;
 }, null)
 : null;
 const nextDayTasks = nextScheduledDate
 ? upcomingReal.filter((t: Task) => (t as any).scheduledDate === nextScheduledDate)
 : [];

 const completedTasks = realTasks.filter((t: Task) => t.completed);

 // Tri par horloge : la tâche EN COURS (selon l'heure actuelle) ou la PROCHAINE remonte en
 // haut ; puis les suivantes par ordre chronologique ; les tâches en retard en bas (marquées) ;
 // les sans-heure tout en bas.
 const nowMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
 const clockInfo = (task: Task): { bucket: number; start: number; state: 'now' | 'upcoming' | 'late' | 'none' } => {
   const st = (task as any).scheduledTime as string | undefined | null;
   if (!st || !/^\d{2}:\d{2}$/.test(st)) return { bucket: 3, start: 99999, state: 'none' };
   const [h, m] = st.split(':').map(Number);
   const start = h * 60 + m;
   const et = (task as any).scheduledEndTime as string | undefined | null;
   let end = start + (task.estimatedDuration || 30);
   if (et && /^\d{2}:\d{2}$/.test(et)) { const [eh, em] = et.split(':').map(Number); end = eh * 60 + em; }
   if (start <= nowMin && nowMin < end) return { bucket: 0, start, state: 'now' };
   if (start >= nowMin) return { bucket: 1, start, state: 'upcoming' };
   return { bucket: 2, start, state: 'late' };
 };
 const pendingTasks = realTasks
   .filter((t: Task) => !t.completed)
   .slice()
   .sort((a: Task, b: Task) => {
     const ca = clockInfo(a), cb = clockInfo(b);
     if (ca.bucket !== cb.bucket) return ca.bucket - cb.bucket;
     return ca.start - cb.start;
   });
 const scheduledTasks = pendingTasks.filter((t: Task) => (t as any).scheduledTime);
 const unscheduledTasks = pendingTasks.filter((t: Task) => !(t as any).scheduledTime);

 // Tâches de DEMAIN (issues de la fenêtre 7 jours déjà chargée) — pour basculer le planning
 // sur demain sans changer de page. On ne touche ni aux tâches d'aujourd'hui ni au reste.
 const tomorrowDate = (() => {
   const d = new Date(); d.setDate(d.getDate() + 1);
   return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
 })();
 const tomorrowPending = upcomingReal.filter((t: Task) => (t as any).scheduledDate === tomorrowDate);
 const tomorrowScheduled = tomorrowPending.filter((t: Task) => (t as any).scheduledTime);
 const tomorrowUnscheduled = tomorrowPending.filter((t: Task) => !(t as any).scheduledTime);
 // Jeu de tâches rendu par le planning selon le jour sélectionné.
 // Les tâches TERMINÉES restent visibles dans le planning du jour, barrées, pour pouvoir
 // annuler une erreur (demande de Jeanne, 6 oct. 2026 : « je veux qu'elle reste dans mon
 // planning mais barrée, et pouvoir la débarrer »). Elles ne servent pas à l'auto-placement.
 const plannerScheduled = tasksForPlannerDay(
   plannerDay,
   [...scheduledTasks, ...completedTasks.filter((t: Task) => (t as any).scheduledTime)],
   tomorrowScheduled,
 );
 const plannerUnscheduled = tasksForPlannerDay(
   plannerDay,
   [...unscheduledTasks, ...completedTasks.filter((t: Task) => !(t as any).scheduledTime)],
   tomorrowUnscheduled,
 );

 // Auto-placement (une seule fois) : si des tâches du JOUR sont restées sans heure — typiquement
 // générées tardivement la veille et jamais re-placées — on les place dans les créneaux libres
 // À PARTIR DE MAINTENANT (jamais dans le passé ; ce qui ne rentre pas reste « À planifier »).
 const placedTodayRef = useRef(false);
 useEffect(() => {
   if (placedTodayRef.current || unscheduledTasks.length === 0) return;
   placedTodayRef.current = true;
   const now = new Date();
   const clientTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
   apiRequest('POST', '/api/tasks/place-today', { clientToday: today, clientTime })
     .then((r) => r.json())
     .then((res) => { if (res?.placed > 0) queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] }); })
     .catch(() => { /* best-effort */ });
 }, [unscheduledTasks.length, today]);

 // Colonnes de la journée, sur l'étendue AFFICHÉE de chaque carte (hauteur minimale comprise).
 const voies = voiesPlanning(plannerScheduled.map((task: Task) => {
   const { top, height } = getTaskPosition(task);
   return { id: task.id, debut: top, fin: top + height };
 }));

 function getTaskPosition(task: Task): { top: number; height: number } {
 // Positionne par scheduledTime (HH:MM) — le champ réel. suggestedStartTime est legacy
 // et toujours null → c'est ce qui empilait toutes les tâches à 7h.
 const st = (task as any).scheduledTime as string | undefined | null;
 if (!st || !/^\d{2}:\d{2}$/.test(st)) return { top: 0, height: 60 };
 const [h, m] = st.split(':').map(Number);
 const startHour = h + m / 60;
 const duration = task.estimatedDuration || 30;
 const slotHeight = 64;
 const top = (startHour - 7) * slotHeight;
 const height = Math.max(40, (duration / 60) * slotHeight);
 return { top, height };
 }

 if (isLoading) {
 return (
 <div className="bg-white rounded-lg shadow-card border border-border">
 <div className="p-5 border-b border-border">
 <h2 className="text-base font-semibold">{t('todaysTasks.title')}</h2>
 </div>
 <div className="p-6 space-y-3">
 {[1,2,3].map(i => (
 <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
 ))}
 </div>
 </div>
 );
 }

 const completionPct = realTasks.length > 0 ? Math.round((completedTasks.length / realTasks.length) * 100) : 0;

 return (
 <div className="bg-white rounded-lg shadow-card border border-border overflow-hidden">
 <GeneratingOverlay open={isGenerating} />
 <div className="p-5 border-b border-border">
 <div className="flex items-center justify-between mb-3">
 <div className="flex items-center gap-2.5">
 <h2 className="text-base font-semibold text-foreground">{t('todaysTasks.title')}</h2>
 <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
 {completedTasks.length}/{realTasks.length}
 </span>
 </div>
 <div className="flex items-center gap-2">
 <button
 onClick={() => generateTasksMutation.mutate()}
 disabled={isGenerating}
 title="Générer des tâches avec Naya"
 style={{ backgroundColor: 'var(--nuit)', color: 'var(--nuit-texte)' }}
 className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm hover:brightness-125 hover:shadow-md transition-all disabled:opacity-60 disabled:cursor-wait"
 >
 {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
 {isGenerating ? 'Génération…' : 'Générer mon plan'}
 </button>
 <div className="view-toggle">
 <button
 onClick={() => setViewMode('list')}
 className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
 title={t('todaysTasks.listView')}
 >
 <List className="h-3.5 w-3.5" />
 </button>
 <button
 onClick={() => setViewMode('planner')}
 className={`view-toggle-btn ${viewMode === 'planner' ? 'active' : ''}`}
 title={t('todaysTasks.timelineView')}
 >
 <LayoutGrid className="h-3.5 w-3.5" />
 </button>
 </div>
 </div>
 </div>
 {/* Progress bar */}
 {realTasks.length > 0 && (
 <div className="flex items-center gap-2">
 <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
 <div
 className="h-full rounded-full transition-all duration-500"
 style={{
 width: `${completionPct}%`,
 background: completionPct === 100
 ? 'hsl(158 64% 52%)'
 : 'hsl(252 82% 62%)',
 }}
 />
 </div>
 <span className="text-[11px] font-semibold text-muted-foreground w-8 text-right">{completionPct}%</span>
 </div>
 )}
 </div>

 <div className="p-5">
 {realTasks.length === 0 ? (
 nextDayTasks.length > 0 ? (
 /* Tâches générées mais planifiées sur le prochain jour ouvré */
 <div className="space-y-3">
 <div className="flex items-center gap-2 mb-4">
 <span className="text-xs font-semibold text-muted-foreground">
 Prochaine session — {new Date(nextScheduledDate! + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}
 </span>
 <div className="flex-1 h-px bg-border" />
 </div>
 {nextDayTasks.map((task: Task) => (
 <div key={task.id} className="flex items-start gap-3 p-4 rounded-lg border border-border/60 bg-muted/30">
 <div className="mt-0.5 w-4 h-4 rounded border-2 border-muted-foreground/30 flex-shrink-0" />
 <div className="flex-1 min-w-0">
 <p className="text-sm font-medium text-foreground">{task.title}</p>
 {task.estimatedDuration && (
 <span className="text-[11px] text-muted-foreground">{task.estimatedDuration} min</span>
 )}
 </div>
 </div>
 ))}
 <div className="pt-2 border-t border-border/50">
 <button
 onClick={() => generateTasksMutation.mutate()}
 disabled={isGenerating}
 className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors disabled:opacity-50"
 >
 <RotateCcw className="h-3 w-3" />
 {isGenerating ? 'Génération en cours…' : 'Générer pour aujourd\'hui aussi'}
 </button>
 </div>
 </div>
 ) : (
 /* Aucune tâche nulle part — état vraiment vide */
 <div className="flex flex-col items-center py-10 gap-4">
 <p className="text-naya-olive-35 text-sm">Aucune tâche planifiée pour aujourd'hui</p>
 <button
 onClick={() => generateTasksMutation.mutate()}
 disabled={isGenerating}
 className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold shadow hover:bg-primary/90 transition-all disabled:opacity-60"
 >
 {isGenerating ? (
 <><Loader2 className="h-4 w-4 animate-spin" /> Génération en cours…</>
 ) : (
 <><Plus className="h-4 w-4" /> Générer mes tâches avec Naya</>
 )}
 </button>
 <p className="text-xs text-naya-olive-35 ">Naya analyse tes projets et objectifs actifs</p>
 </div>
 )
 ) : viewMode === 'list' ? (
 <div className="space-y-3">
 {completedTasks.map((task: Task) => (
 <div
 key={task.id}
 data-task-title={task.title}
 className="flex items-start gap-3 p-3.5 rounded-lg bg-muted/50 border border-border opacity-60"
 >
 <Checkbox
 checked={true}
 onCheckedChange={() => cocherTache(task)}
 className="mt-0.5 cursor-pointer"
 />
 <div className="flex-1 min-w-0">
 <h3 className="font-medium text-sm text-muted-foreground line-through">{task.title}</h3>
 <span className="text-[11px] text-muted-foreground flex items-center gap-0.5">
 <Check className="h-3 w-3" />
 {task.completedAt ? new Date(task.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : t('todaysTasks.done')}
 </span>
 </div>
 </div>
 ))}

 {(() => {
 const grouped: { group: string | null; tasks: Task[] }[] = [];
 const seen = new Set<string>();
 for (const task of pendingTasks) {
 const g = task.workflowGroup || null;
 if (g && !seen.has(g)) {
 seen.add(g);
 grouped.push({ group: g, tasks: pendingTasks.filter(t => t.workflowGroup === g) });
 } else if (!g) {
 grouped.push({ group: null, tasks: [task] });
 }
 }
 // On garde l'ordre chronologique (tâche en cours / prochaine en haut).
 const ordered = grouped;

 return ordered.map(({ group, tasks: groupTasks }, gIdx) => {
 const groupTotalMin = group
 ? groupTasks.reduce((s, t) => s + (t.estimatedDuration || 0), 0)
 : 0;
 return (
 <div key={group ?? `ungrouped-${gIdx}`}>
 {group && (
 <div className="flex items-center gap-2 py-1.5 border-b border-dashed border-naya-olive-18 mb-1">
 <span className="text-xs text-naya-cream0">
 ▸ {group}
 </span>
 {groupTotalMin > 0 && (
 <span className="text-xs text-naya-olive-35 ">· ~{groupTotalMin}m</span>
 )}
 <span className="text-xs text-naya-olive-35 ">· {groupTasks.length} {t('todaysTasks.tasksLabel')}</span>
 </div>
 )}
 {groupTasks.map((task: Task) => {
 // Verrou de sequence, calcule par le SERVEUR (services/task-lock-annotate.ts).
 //
 // L'ancien calcul local etait `blockedByMap[task.id] !== undefined` : il verrouillait des
 // qu'une dependance EXISTAIT, sans jamais regarder si le prerequis etait coche. Tant que
 // task_dependencies est restee vide, le defaut n'avait aucun effet visible. Il se serait
 // reveille a la premiere dependance creee, en verrouillant la tache POUR TOUJOURS.
 //
 // Le serveur, lui, tient compte de la completion, des prerequis hors de la liste affichee,
 // et des liens casses. On lui fait confiance ; le calcul local ne sert plus que de repli
 // quand l'annotation est absente — et il tient compte de la completion, desormais.
 const verrouServeur = (task as any).verrouillee;
 const isBlocked = verrouServeur !== undefined
   ? Boolean(verrouServeur)
   : (() => {
       const prereqId = blockedByMap[task.id];
       if (prereqId === undefined) return false;
       const prereq = tasks.find((t: Task) => t.id === prereqId);
       return prereq ? !prereq.completed : false;
     })();
 const isMilestoneBlocked = !!(task as any).isBlockedByMilestone;
 const bloqueursServeur = ((task as any).bloqueePar ?? []) as { id: number; titre: string }[];
 const blockerTask = bloqueursServeur.length
   ? { title: bloqueursServeur.map(b => b.titre).join(', ') }
   : (blockedByMap[task.id] !== undefined
       ? tasks.find((t: Task) => t.id === blockedByMap[task.id]) ?? null
       : null);
 const followsTaskId = followsMap[task.id];
 const followsTask = followsTaskId ? tasks.find((t: Task) => t.id === followsTaskId) : null;
 const project = task.projectId ? projects.find(p => p.id === task.projectId) : null;
 const energyBadge = task.taskEnergyType ? ENERGY_BADGES[task.taskEnergyType] : null;
 const todHint = task.recommendedTimeOfDay && task.recommendedTimeOfDay !== 'flexible'
 ? TIME_OF_DAY_HINTS[task.recommendedTimeOfDay] : null;
 const palette = (isBlocked || isMilestoneBlocked) ? null : getTaskCardPalette(task, projects);
 return (
 <div
 key={task.id}
 data-task-title={task.title}
 className={`flex items-start gap-3 p-4 rounded-lg border transition-all duration-150 hover-lift ${group ? 'ml-2' : ''} ${
 isMilestoneBlocked ? 'opacity-40 bg-muted/50 border-dashed border-border cursor-not-allowed' :
 isBlocked ? 'opacity-50 bg-muted border-border' : 'border-transparent'
 }`}
 style={palette && !isBlocked ? {
 backgroundColor: palette.bg,
 borderColor: palette.border,
 } : undefined}
 >
 <div onClick={(e) => e.stopPropagation()} className="mt-0.5">
 <Checkbox
 checked={false}
 onCheckedChange={() => { if (!isBlocked) cocherTache(task); }}
 disabled={isBlocked}
 title={isBlocked && blockerTask ? t('todaysTasks.blockedBy', { title: blockerTask.title }) : undefined}
 className={isBlocked ? 'cursor-not-allowed' : 'cursor-pointer'}
 style={palette ? { '--checkbox-color': palette.text } as any : undefined}
 />
 </div>
 <div className="flex-1 min-w-0 cursor-pointer" onClick={() => { if (estEvenementAgenda(task as any)) return; setFocusLivrables(false); setWorkspaceTask(task); }}>
 <div className="flex items-start justify-between gap-2">
 <div className="flex items-center gap-1.5 min-w-0">
 {isMilestoneBlocked && <Flag className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground/60" aria-label="Bloqué par un jalon" />}
 {isBlocked && !isMilestoneBlocked && <Lock className="h-3 w-3 flex-shrink-0 text-naya-sulphur" />}
 <h3
 className="font-semibold text-sm leading-snug"
 style={palette ? { color: palette.text } : undefined}
 >
 {task.title}
 </h3>
 </div>
 <div className="flex items-center gap-1 flex-shrink-0">
 {task.priority && task.priority <= 2 && (
 <AlertCircle className="h-3.5 w-3.5 text-naya-mauve flex-shrink-0" />
 )}
 {!estEvenementAgenda(task as any) && (
 <button
 onClick={(e) => { e.stopPropagation(); setEditTask(task); }}
 className="p-0.5 opacity-40 hover:opacity-80 transition-opacity ml-0.5"
 style={palette ? { color: palette.text } : undefined}
 title={t('taskEdit.edit')}
 aria-label={t('taskEdit.edit')}
 >
 <Pencil className="h-3 w-3" />
 </button>
 )}
 <button
 onClick={(e) => { e.stopPropagation(); setFeedbackTask(task); }}
 className="p-0.5 opacity-40 hover:opacity-80 transition-opacity ml-0.5"
 style={palette ? { color: palette.text } : undefined}
 title={t('todaysTasks.removeTask')}
 >
 <X className="h-3 w-3" />
 </button>
 </div>
 </div>
 {isMilestoneBlocked && (
 <p className="text-xs text-muted-foreground/70 mt-0.5 flex items-center gap-1">
 <Flag className="h-3 w-3 flex-shrink-0" />
 Bloquée — jalon non encore débloqué
 </p>
 )}
 {isBlocked && !isMilestoneBlocked && blockerTask && (
 <p className="text-xs text-[color:var(--sulphur-texte)] mt-0.5 flex items-center gap-1">
 <Lock className="h-3 w-3 flex-shrink-0" />
 {t('todaysTasks.blockedBy', { title: blockerTask.title })}
 </p>
 )}
 {!isBlocked && followsTask && (
 <p className="text-xs opacity-60 mt-0.5" style={palette ? { color: palette.text } : undefined}>
 ↑ {t('todaysTasks.after', { title: followsTask.title })}
 </p>
 )}
 {task.description && (
 <p
 className="text-xs mt-0.5 line-clamp-2 opacity-70"
 style={palette ? { color: palette.text } : undefined}
 >
 {task.description}
 </p>
 )}
 <div className="flex items-center gap-2 mt-2 flex-wrap">
 {(() => {
 const ci = clockInfo(task);
 if (ci.state === 'none') return null;
 const st = (task as any).scheduledTime as string;
 const cls = ci.state === 'now' ? 'bg-primary text-white'
 : ci.state === 'late' ? 'bg-naya-alerte/15 text-naya-alerte'
 : 'bg-naya-olive-10 text-naya-olive-70';
 const label = ci.state === 'now' ? ' · maintenant' : ci.state === 'late' ? ' · en retard' : '';
 return (
 <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold flex items-center gap-0.5 ${cls}`}>
 <Clock className="h-2.5 w-2.5" />
 {st}{label}
 </span>
 );
 })()}
 {energyBadge && (() => {
 const EnergyIcon = energyBadge.icon;
 return (
 <span
 className="text-[10px] px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5"
 style={palette ? { backgroundColor: `${palette.border}`, color: palette.text } : undefined}
 >
 <EnergyIcon className="h-2.5 w-2.5" />
 {energyBadge.label}
 </span>
 );
 })()}
 {todHint && (() => {
 const TodIcon = todHint.icon;
 return (
 <span className="text-[10px] opacity-60 flex items-center gap-0.5" style={palette ? { color: palette.text } : undefined}>
 <TodIcon className="h-2.5 w-2.5" />
 {todHint.label}
 </span>
 );
 })()}
 {task.estimatedDuration && (
 <span
 className="text-[10px] flex items-center gap-0.5 opacity-60"
 style={palette ? { color: palette.text } : undefined}
 >
 <Clock className="h-2.5 w-2.5" />
 {task.estimatedDuration}m
 </span>
 )}
 {!activeProjectId && project && (
 <span
 className="text-[10px] font-medium opacity-70"
 style={palette ? { color: palette.text } : undefined}
 >
 {project.icon} {project.name}
 </span>
 )}
 </div>
 {task.activationPrompt && (
 <p
 className="text-[11px] mt-1.5 italic opacity-70"
 style={palette ? { color: palette.text } : undefined}
 >
 ↳ {task.activationPrompt}
 </p>
 )}
 </div>
 </div>
 );
 })}
 </div>
 );
 });
 })()}
 </div>
 ) : (
 <div>
 {/* Bascule jour — flèche latérale aujourd'hui ⇄ demain, sans changer de page */}
 <div className="flex items-center justify-between mb-3">
 <button
 onClick={() => setPlannerDay((d) => nextPlannerDay(d, -1))}
 disabled={plannerDay === 0}
 title="Aujourd'hui"
 className="p-1.5 rounded-lg text-naya-olive-70 hover:bg-naya-olive-10 disabled:opacity-30 disabled:cursor-default transition-colors"
 >
 <ChevronLeft className="h-4 w-4" />
 </button>
 <span className="text-xs font-semibold text-foreground">
 {plannerDay === 0
 ? "Aujourd'hui"
 : `Demain — ${new Date(tomorrowDate + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}`}
 </span>
 <button
 onClick={() => setPlannerDay((d) => nextPlannerDay(d, 1))}
 disabled={plannerDay === 1}
 title="Demain"
 className="p-1.5 rounded-lg text-naya-olive-70 hover:bg-naya-olive-10 disabled:opacity-30 disabled:cursor-default transition-colors"
 >
 <ChevronRight className="h-4 w-4" />
 </button>
 </div>
 <div className="flex gap-4">
 <div className="flex-1 relative">
 <div className="relative" style={{ minHeight: `${HOURS.length * 64}px` }}>
 {HOURS.map(h => (
 <div
 key={h}
 className="absolute w-full border-t border-naya-olive-10 flex items-start"
 style={{ top: `${(h - 7) * 64}px`, height: 64 }}
 >
 <span className="text-xs text-naya-olive-35 w-10 flex-shrink-0 -mt-2.5 pr-2 text-right">
 {formatHour(h)}
 </span>
 <div className="flex-1 ml-2 border-l border-naya-olive-10 h-full" />
 </div>
 ))}

 {plannerScheduled.map((task: Task) => {
 const { top, height } = getTaskPosition(task);
 // Colonnes : deux cartes qui se touchent à l'écran (hauteur minimale comprise) sont
 // posées côte à côte, jamais l'une sur l'autre.
 const v = voies.get(task.id) ?? { voie: 0, total: 1 };
 const projColor = getProjectColor(task.projectId, projects);
 const project = task.projectId ? projects.find(p => p.id === task.projectId) : null;
 return (
 <Popover
 key={task.id}
 open={openPopover === task.id}
 onOpenChange={(open) => setOpenPopover(open ? task.id : null)}
 >
 <PopoverTrigger asChild>
 <div
 data-task-title={task.title}
 className={`absolute rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity select-none ${task.completed ? 'opacity-50' : ''}`}
 style={{
   top, height, backgroundColor: `${projColor}15`, borderLeft: `3px solid ${projColor}`,
   left: `calc(3rem + (100% - 3rem) * ${v.voie} / ${v.total})`,
   width: `calc((100% - 3rem) / ${v.total} - ${v.total > 1 ? 2 : 0}px)`,
 }}
 >
 <div className="p-2">
 <div className="flex items-center gap-1.5">
 <TypeIcon type={task.type} className="h-3 w-3 opacity-70 flex-shrink-0" />
 <p className={`text-xs text-foreground truncate ${task.completed ? 'line-through' : ''}`}>{task.title}</p>
 </div>
 {task.estimatedDuration && height > 50 && (
 <p className="text-[10px] text-naya-cream0 mt-0.5 flex items-center gap-0.5">
 <Clock className="h-2.5 w-2.5" />
 {task.estimatedDuration}m
 {project ? ` · ${project.icon} ${project.name}` : ''}
 </p>
 )}
 </div>
 </div>
 </PopoverTrigger>
 <PlannerTaskPopover
 task={task}
 projects={projects}
 onToggle={cocherTache}
 onOpen={ouvrirTache}
 onRefuse={(tk) => { setOpenPopover(null); setRefusTask(tk); }}
 onEdit={(tk) => { setOpenPopover(null); setEditTask(tk); }}
 isToggling={agendaMutation.isPending}
 />
 </Popover>
 );
 })}
 </div>
 </div>

 {plannerUnscheduled.length > 0 && (
 <div className="w-48 flex-shrink-0">
 <p className="text-xs text-naya-cream0 mb-2">{t('todaysTasks.unscheduled')}</p>
 <div className="space-y-2">
 {plannerUnscheduled.map((task: Task) => {
 const projColor = getProjectColor(task.projectId, projects);
 return (
 <Popover
 key={task.id}
 open={openPopover === task.id}
 onOpenChange={(open) => setOpenPopover(open ? task.id : null)}
 >
 <PopoverTrigger asChild>
 <div
 data-task-title={task.title}
 className={`p-2.5 rounded-lg border bg-naya-olive-06 border-naya-olive-18 cursor-pointer hover:border-primary/40 transition-colors select-none ${task.completed ? 'opacity-50' : ''}`}
 style={{ borderLeftWidth: 2, borderLeftColor: projColor }}
 >
 <p className={`text-xs text-foreground line-clamp-2 ${task.completed ? 'line-through' : ''}`}>{task.title}</p>
 <div className="flex items-center gap-1 mt-1">
 <TypeIcon type={task.type} className="h-3 w-3 opacity-60 flex-shrink-0" />
 {task.estimatedDuration && (
 <span className="text-[10px] text-naya-olive-35 ">~{task.estimatedDuration}m</span>
 )}
 </div>
 </div>
 </PopoverTrigger>
 <PlannerTaskPopover
 task={task}
 projects={projects}
 onToggle={cocherTache}
 onOpen={ouvrirTache}
 onRefuse={(tk) => { setOpenPopover(null); setRefusTask(tk); }}
 onEdit={(tk) => { setOpenPopover(null); setEditTask(tk); }}
 isToggling={agendaMutation.isPending}
 />
 </Popover>
 );
 })}
 </div>
 </div>
 )}
 </div>
 </div>
 )}
 </div>

 <TaskWorkspace
 task={workspaceTask as any}
 project={workspaceTask?.projectId ? (projects.find(p => p.id === workspaceTask.projectId) ?? null) : null}
 open={!!workspaceTask}
 onClose={() => { setFocusLivrables(false); setWorkspaceTask(null); }}
 focusLivrables={focusLivrables}
 onFaitHorsNaya={() => {
 if (workspaceTask) toggleTaskMutation.mutate(workspaceTask.id);
 setFocusLivrables(false);
 setWorkspaceTask(null);
 }}
 onBasculer={(tache) => estEvenementAgenda(tache as any) ? agendaMutation.mutate(tache as any) : toggleTaskMutation.mutate(tache.id)}
 />

 <TaskFeedbackModal
 task={feedbackTask}
 open={!!feedbackTask}
 onClose={() => setFeedbackTask(null)}
 onConfirm={(feedbackType, reason, freeText) => {
 if (!feedbackTask) return;
 deleteFeedbackMutation.mutate({ taskId: feedbackTask.id, feedbackType, reason, freeText });
 }}
 isPending={deleteFeedbackMutation.isPending}
 />

 <TaskEditDialog
 task={editTask}
 open={!!editTask}
 onClose={() => setEditTask(null)}
 />

 <TaskFeedbackModal
 mode="refuser"
 task={refusTask}
 open={!!refusTask}
 onClose={() => setRefusTask(null)}
 onConfirm={(_type, reason, freeText) => {
 if (!refusTask) return;
 refuserMutation.mutate({ taskId: refusTask.id, reason, freeText });
 }}
 isPending={refuserMutation.isPending}
 />

 <Dialog open={replanOpen} onOpenChange={(v) => { if (!v) { setReplanOpen(false); setReplanPreview(null); } }}>
 <DialogContent className="max-w-lg">
 <DialogHeader>
 <DialogTitle>{t('todaysTasks.nayasReplan')}</DialogTitle>
 </DialogHeader>
 {replanPreview && (
 <div className="space-y-4">
 {replanPreview.reasoning && (
 <blockquote className="border-l-2 border-primary/40 pl-3 text-sm text-naya-olive-55 italic">
 {replanPreview.reasoning}
 </blockquote>
 )}
 {(replanPreview.blockedCount > 0 || replanPreview.deferredCount > 0) && (
 <div className="space-y-1.5">
 {replanPreview.blockedCount > 0 && (
 <p className="text-xs text-[color:var(--sulphur-texte)] ">
 ⚠ {t('todaysTasks.blockedTasksWarning', { count: replanPreview.blockedCount })}
 </p>
 )}
 {replanPreview.deferredCount > 0 && (
 <p className="text-xs text-naya-cream0 ">
 ↩ {t('todaysTasks.deferredTasksNotice', { count: replanPreview.deferredCount })}
 </p>
 )}
 </div>
 )}
 <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
 {(replanPreview.suggestedTasks || []).map((t: any, i: number) => (
 <div key={i} className="flex items-start gap-2 p-2.5 border border-naya-olive-10 rounded-lg">
 <TypeIcon type={t.type} className="h-4 w-4 flex-shrink-0 text-muted-foreground mt-0.5" />
 <div className="min-w-0">
 <p className="text-sm text-foreground ">{t.title}</p>
 {t.category && (
 <span className={`text-xs px-1.5 py-0.5 rounded-full ${CATEGORY_COLORS[t.category] || 'bg-naya-olive-10 text-naya-olive-55'}`}>
 {t.category}
 </span>
 )}
 </div>
 </div>
 ))}
 </div>
 <div className="flex gap-2 pt-1">
 <Button variant="outline" size="sm" className="flex-1" onClick={() => { setReplanOpen(false); setReplanPreview(null); }}>
 {t('todaysTasks.cancel')}
 </Button>
 <Button size="sm" className="flex-1" onClick={() => applyReplanMutation.mutate()} disabled={applyReplanMutation.isPending}>
 {applyReplanMutation.isPending ? <><Loader2 className="w-3 h-3 animate-spin mr-1" />{t('todaysTasks.applying')}</> : t('todaysTasks.applyReplan')}
 </Button>
 </div>
 </div>
 )}
 </DialogContent>
 </Dialog>
 </div>
 );
}
