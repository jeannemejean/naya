import { useState, useMemo } from "react";
import { CLE_MUTATION_COCHAGE, cocherDansLeCache, derniereCocheEnVol } from "@/lib/cochage-optimiste";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { raisonRefusTache } from "@/lib/refus-tache";
import { fetchJson } from "@/lib/fetchJson";
import { useProject } from "@/lib/project-context";
import { Plus, Target, TrendingUp, Star, Settings, CheckCircle2, Circle, Archive, Loader2, Clock, Sparkles, Dna } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { BrandDnaEditor } from "@/components/brand-dna-editor";
import MilestoneRoadmap from "@/pages/project/MilestoneRoadmap";
import { ProjectStatusNote, StatusNotePopover, SUCCESS_MODE_COLORS } from "@/components/accueil-retire/ActiveProjectBand";
import { useLocation } from "wouter";
import { formatLocalDate, jourLocalDans } from "@/lib/dateUtils";
import type { Project, ProjectGoal, Client, Task } from "@shared/schema";
import { GestionGroupesMarques } from "@/components/groupes/GroupesMarques";

const createClientSchema = (t: (k: string) => string) => z.object({
 name: z.string().min(1, t('projectsPage.validation.clientNameRequired')),
 contactName: z.string().optional(),
 email: z.string().email(t('projectsPage.validation.invalidEmail')).optional().or(z.literal("")),
 lifecycleStage: z.string().default("active"),
 urgencyLevel: z.string().default("medium"),
});

const PROJECT_COLORS = [
 "#6366f1", "#8b5cf6", "#ec4899", "#f97316", 
 "#10b981", "#06b6d4", "#f59e0b", "#64748b"
];

const PROJECT_TYPE_ICONS: Record<string, string> = {
 "Business": "▶",
 "Personal Brand": "◇",
 "Passion Project": "◯",
 "Client Project": "▷",
 "Agency": "◆",
 "Internal": "—",
 "Lifestyle": "◇",
};

/** La valeur enregistrée (« Personal Brand ») est un identifiant ; un type écrit à la main s'affiche tel quel. */
const typeProjetAffiche = (t: (c: string, o?: any) => string, type: string) => t(`typesProjet.${type}`, { defaultValue: type });

const MONETIZATION_LABELS: Record<string, { labelKey: string; color: string }> = {
 "revenue-now": { labelKey: "projectsPage.monetization.revenueNow", color: "bg-[rgba(158,126,135,0.20)] text-[#6E2F3A] " },
 "authority-building": { labelKey: "projectsPage.monetization.authorityBuilding", color: "bg-[rgba(125,143,168,0.20)] text-[#2D4683] " },
 "exploratory": { labelKey: "projectsPage.monetization.exploratory", color: "bg-[rgba(212,201,122,0.20)] text-[#2E4652] " },
 "none": { labelKey: "projectsPage.monetization.nonCommercial", color: "bg-naya-olive-10 text-naya-olive " },
};

/** Clés de traduction : la valeur (`revenue`, `visibility`…) est enregistrée en base. */
const SUCCESS_MODE_KEYS: Record<string, string> = {
 "revenue": "projectsPage.successMode.revenue",
 "visibility": "projectsPage.successMode.visibility",
 "consistency": "projectsPage.successMode.consistency",
 "exploration": "projectsPage.successMode.exploration",
 "learning": "projectsPage.successMode.learning",
 "wellbeing": "projectsPage.successMode.wellbeing",
};

const createProjectSchema = (t: (k: string) => string) => z.object({
 name: z.string().min(1, t('projectsPage.validation.projectNameRequired')),
 type: z.string().min(1, t('projectsPage.validation.projectTypeRequired')),
 description: z.string().optional(),
 monetizationIntent: z.string().default("exploratory"),
 priorityLevel: z.string().default("secondary"),
 category: z.string().optional(),
 dailyTimeBudgetHours: z.coerce.number().int().min(0).max(16).optional(),
 icon: z.string().default("◇"),
 color: z.string().default("#6366f1"),
 // Perso vs client (axe orthogonal à type/category). Les champs client ne sont
 // pertinents que si projectKind === 'client' (clientName alors obligatoire).
 projectKind: z.enum(["personal", "client"]).default("personal"),
 clientName: z.string().optional(),
 clientContact: z.string().optional(),
 clientBrief: z.string().optional(),
}).refine(
 (d) => d.projectKind !== "client" || !!(d.clientName && d.clientName.trim()),
 { message: t('projectsPage.validation.clientNameRequiredForClientProject'), path: ["clientName"] },
);

const createGoalSchema = (t: (k: string) => string) => z.object({
 title: z.string().min(1, t('projectsPage.validation.goalTitleRequired')),
 description: z.string().optional(),
 goalType: z.string().default("monthly"),
 successMode: z.string().default("visibility"),
 targetValue: z.string().optional(),
 timeframe: z.string().optional(),
 dueDate: z.string().optional(),
});

const TYPE_ICONS: Record<string, string> = {
 content: '—', outreach: '◇', admin: '▷', planning: '→',
};
const CATEGORY_COLORS: Record<string, string> = {
 trust: 'bg-secondary/10 text-secondary',
 conversion: 'bg-accent/10 text-accent',
 engagement: 'bg-info/10 text-info',
 visibility: 'bg-primary/10 text-primary',
 planning: 'bg-[rgba(158,126,135,0.20)] text-[#6E2F3A] ',
};

function ClientsTab({ project }: { project: Project }) {
 const { t } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const [addOpen, setAddOpen] = useState(false);
 const [expandedClientId, setExpandedClientId] = useState<number | null>(null);

 const { data: clients = [], isLoading } = useQuery<Client[]>({
 queryKey: ["/api/clients", { projectId: project.id }],
 queryFn: async () => {
 return fetchJson(`/api/clients?projectId=${project.id}`);
 }
 });

 const createMutation = useMutation({
 mutationFn: (data: z.infer<ReturnType<typeof createClientSchema>>) =>
 apiRequest("POST", "/api/clients", { ...data, parentProjectId: project.id }),
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["/api/clients", { projectId: project.id }] });
 setAddOpen(false);
 form.reset();
 toast({ title: t('settings.saved') });
 },
 onError: () => toast({ title: t('common.error'), variant: "destructive" }),
 });

 const schemaClient = useMemo(() => createClientSchema(t), [t]);
 const form = useForm<z.infer<ReturnType<typeof createClientSchema>>>({
 resolver: zodResolver(schemaClient),
 defaultValues: {
 name: "",
 contactName: "",
 email: "",
 lifecycleStage: "active",
 urgencyLevel: "medium",
 }
 });

 if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-naya-olive-35" /></div>;

 return (
 <div className="space-y-6">
 <div className="flex items-center justify-between">
 <h3 className="text-lg text-foreground">{t('projects.clients')}</h3>
 <Dialog open={addOpen} onOpenChange={setAddOpen}>
 <DialogTrigger asChild>
 <Button size="sm" className="gap-2">
 <Plus className="h-4 w-4" />
 {t('projects.addClient')}
 </Button>
 </DialogTrigger>
 <DialogContent>
 <DialogHeader>
 <DialogTitle>{t('projects.addClient')}</DialogTitle>
 </DialogHeader>
 <Form {...form}>
 <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4">
 <FormField
 control={form.control}
 name="name"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.clientName')}</FormLabel>
 <FormControl><Input placeholder={t('projectsPage.companyName')} {...field} /></FormControl>
 <FormMessage />
 </FormItem>
 )}
 />
 <FormField
 control={form.control}
 name="contactName"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.contactName')}</FormLabel>
 <FormControl><Input placeholder={t('projectsPage.johnDoe')} {...field} /></FormControl>
 </FormItem>
 )}
 />
 <FormField
 control={form.control}
 name="email"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.email')}</FormLabel>
 <FormControl><Input type="email" placeholder={t('projectsPage.johnExampleCom')} {...field} /></FormControl>
 </FormItem>
 )}
 />
 <div className="grid grid-cols-2 gap-4">
 <FormField
 control={form.control}
 name="lifecycleStage"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.lifecycleStage')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="onboarding">{t('projectsPage.onboarding')}</SelectItem>
 <SelectItem value="active">{t('projectsPage.active')}</SelectItem>
 <SelectItem value="retention">{t('projectsPage.retention')}</SelectItem>
 <SelectItem value="campaign">{t('projectsPage.campaign')}</SelectItem>
 <SelectItem value="offboarding">{t('projectsPage.offboarding')}</SelectItem>
 </SelectContent>
 </Select>
 </FormItem>
 )}
 />
 <FormField
 control={form.control}
 name="urgencyLevel"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.urgency')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="low">{t('projectsPage.low')}</SelectItem>
 <SelectItem value="medium">{t('projectsPage.medium')}</SelectItem>
 <SelectItem value="high">{t('projectsPage.high')}</SelectItem>
 <SelectItem value="critical">{t('projectsPage.critical')}</SelectItem>
 </SelectContent>
 </Select>
 </FormItem>
 )}
 />
 </div>
 <Button type="submit" className="w-full" disabled={createMutation.isPending}>
 {createMutation.isPending ? t('common.loading') : t('projects.addClient')}
 </Button>
 </form>
 </Form>
 </DialogContent>
 </Dialog>
 </div>

 <div className="grid gap-4">
 {clients.length === 0 ? (
 <div className="text-center py-12 border-2 border-dashed rounded-lg">
 <p className="text-naya-cream0">{t('projectsPage.noClientsInThisProjectYet')}</p>
 </div>
 ) : (
 clients.map(client => (
 <ClientCard 
 key={client.id} 
 client={client} 
 isExpanded={expandedClientId === client.id}
 onToggle={() => setExpandedClientId(expandedClientId === client.id ? null : client.id)}
 />
 ))
 )}
 </div>
 </div>
 );
}

function ClientCard({ client, isExpanded, onToggle }: { client: Client, isExpanded: boolean, onToggle: () => void }) {
 const { t } = useTranslation();
 const { data: tasks = [], isLoading } = useQuery<Task[]>({
 queryKey: ["/api/clients", client.id, "tasks"],
 queryFn: async () => {
 return fetchJson(`/api/clients/${client.id}/tasks`);
 },
 enabled: isExpanded
 });

 return (
 <Card className="overflow-hidden">
 <CardHeader className="p-4 cursor-pointer hover:bg-naya-olive-06 :bg-naya-olive/50 transition-colors" onClick={onToggle}>
 <div className="flex items-start justify-between">
 <div className="space-y-1">
 <CardTitle className="text-base">{client.name}</CardTitle>
 <div className="flex items-center gap-2 text-xs text-naya-cream0">
 {client.contactName && <span>{client.contactName}</span>}
 {client.contactName && client.email && <span>•</span>}
 {client.email && <span>{client.email}</span>}
 </div>
 </div>
 <div className="flex items-center gap-2">
 <Badge variant="outline" className="text-[10px] capitalize">{client.lifecycleStage}</Badge>
 <Badge className={`text-[10px] capitalize ${
 client.urgencyLevel === 'critical' ? 'bg-[rgba(158,126,135,0.12)]0' :
 client.urgencyLevel === 'high' ? 'bg-[rgba(212,201,122,0.12)]0' :
 client.urgencyLevel === 'medium' ? 'bg-[rgba(125,143,168,0.12)]0' : 'bg-naya-olive-060'
 }`}>
 {client.urgencyLevel}
 </Badge>
 </div>
 </div>
 </CardHeader>
 {isExpanded && (
 <CardContent className="p-4 pt-0 border-t bg-naya-olive-06/50 ">
 <div className="mt-4">
 <h4 className="text-xs text-naya-olive-35 mb-3">{t('projectsPage.clientTasks')}</h4>
 {isLoading ? (
 <div className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin" /></div>
 ) : tasks.length === 0 ? (
 <p className="text-xs text-naya-cream0 italic">{t('projectsPage.noTasksSpecificallyAssignedToThis')}</p>
 ) : (
 <div className="space-y-2">
 {tasks.map(task => (
 <div key={task.id} className="flex items-center gap-2 p-2 rounded bg-white border text-sm">
 {task.completed ? <CheckCircle2 className="h-4 w-4 text-naya-olive-55" /> : <Circle className="h-4 w-4 text-naya-olive-18" />}
 <span className={task.completed ? 'line-through text-naya-olive-35' : ''}>{task.title}</span>
 </div>
 ))}
 </div>
 )}
 </div>
 </CardContent>
 )}
 </Card>
 );
}

function ProjectTasksPanel({ project }: { project: Project }) {
 const { t } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const [isGenerating, setIsGenerating] = useState(false);

 const today = jourLocalDans(0);
 const tomorrow = jourLocalDans(1);
 const upcoming = jourLocalDans(7);

 const { data: todayTasks = [], isLoading: todayLoading } = useQuery<any[]>({
 queryKey: ['/api/tasks', { projectId: project.id, date: today }],
 queryFn: async () => {
 return fetchJson(`/api/tasks?projectId=${project.id}&date=${today}`);
 },
 });
 const { data: tomorrowTasks = [], isLoading: tomorrowLoading } = useQuery<any[]>({
 queryKey: ['/api/tasks', { projectId: project.id, date: tomorrow }],
 queryFn: async () => {
 return fetchJson(`/api/tasks?projectId=${project.id}&date=${tomorrow}`);
 },
 });
 const { data: upcomingTasks = [], isLoading: upcomingLoading } = useQuery<any[]>({
 queryKey: ['/api/tasks', { projectId: project.id, upcoming: upcoming }],
 queryFn: async () => {
 return fetchJson(`/api/tasks?projectId=${project.id}`);
 },
 });

 const toggleTaskMutation = useMutation({
 mutationKey: CLE_MUTATION_COCHAGE,
 mutationFn: async (taskId: number) => {
 const res = await apiRequest("POST", `/api/tasks/${taskId}/toggle`);
 return res.json();
 },
 // Cochage instantané : la tâche se barre au clic (lib/cochage-optimiste.ts), le serveur suit.
 onMutate: async (taskId: number) => ({ annuler: await cocherDansLeCache(queryClient, taskId) }),
 onError: (e, _id, ctx) => {
 ctx?.annuler();
 toast({ title: t('common.error'), description: raisonRefusTache(t, e), variant: "destructive" });
 },
 onSettled: () => {
 if (!derniereCocheEnVol(queryClient)) return;
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 },
 });

 const generateMutation = useMutation({
 mutationFn: async () => {
 setIsGenerating(true);
 const res = await apiRequest("POST", "/api/tasks/generate-daily", { projectId: project.id });
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 toast({ title: t('settings.saved') });
 },
 onError: () => {
 toast({ title: t('common.error'), variant: "destructive" });
 },
 onSettled: () => setIsGenerating(false),
 });

 // Une tâche n'est que dans un onglet : le retard en tête d'aujourd'hui, le reste (dès après-demain, ou
 // sans date) dans « À venir ». Cochée, elle reste à l'écran, barrée, comme partout.
 const cocheeAujourdhui = (task: any) => !!task.completedAt && formatLocalDate(new Date(task.completedAt)) === today;
 const enRetard = upcomingTasks.filter((task: any) => task.scheduledDate && task.scheduledDate < today && (!task.completed || cocheeAujourdhui(task)));
 const aVenir = upcomingTasks.filter((task: any) => (task.scheduledDate ? task.scheduledDate > tomorrow : !task.completed || cocheeAujourdhui(task)));

 function TaskList({ tasks, loading }: { tasks: any[]; loading: boolean }) {
 if (loading) return <div className="py-4 flex justify-center"><Loader2 className="h-4 w-4 animate-spin text-naya-olive-35" /></div>;
 if (tasks.length === 0) return (
 <div className="py-6 text-center border-2 border-dashed border-naya-olive-18 rounded-lg">
 <p className="text-sm text-naya-olive-55">{t('projectsPage.noTasksYet')}</p>
 </div>
 );
 return (
 <div className="space-y-2">
 {tasks.map((task: any) => (
 <div
 key={task.id}
 className="flex items-start gap-2.5 p-2.5 rounded-lg border border-naya-olive-18"
 style={{ borderLeftWidth: 3, borderLeftColor: project.color || '#6366f1' }}
 >
 <button
 onClick={() => toggleTaskMutation.mutate(task.id)}
 className="mt-0.5 flex-shrink-0"
 >
 {task.completed
 ? <CheckCircle2 className="h-4 w-4 text-naya-olive-55" />
 : <Circle className="h-4 w-4 text-naya-olive-35" />}
 </button>
 <div className="flex-1 min-w-0">
 <p className={`text-sm text-foreground ${task.completed ? 'line-through opacity-60' : ''}`}>
 {task.title}
 </p>
 <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
 <span className="text-xs">{TYPE_ICONS[task.type] || '—'}</span>
 {task.category && (
 <Badge className={`${CATEGORY_COLORS[task.category] || 'bg-naya-olive-10 text-naya-olive-55'} text-[10px] h-3.5 border-0 px-1`}>
 {task.category}
 </Badge>
 )}
 {task.estimatedDuration && (
 <span className="text-[10px] text-naya-olive-35 flex items-center gap-0.5">
 <Clock className="h-2.5 w-2.5" />~{task.estimatedDuration}m
 </span>
 )}
 </div>
 </div>
 </div>
 ))}
 </div>
 );
 }

 return (
 <div>
 <div className="flex items-center justify-between mb-3">
 <h3 className="font-semibold text-foreground">{t('campaigns.tasks')}</h3>
 </div>
 <Tabs defaultValue="today">
 <TabsList className="h-7 text-xs mb-3">
 <TabsTrigger value="today" className="text-xs px-3 h-6">{t('projectsPage.today')}</TabsTrigger>
 <TabsTrigger value="tomorrow" className="text-xs px-3 h-6">{t('projectsPage.tomorrow')}</TabsTrigger>
 <TabsTrigger value="upcoming" className="text-xs px-3 h-6">{t('projectsPage.upcoming')}</TabsTrigger>
 </TabsList>
 <TabsContent value="today"><TaskList tasks={[...enRetard, ...todayTasks]} loading={todayLoading} /></TabsContent>
 <TabsContent value="tomorrow"><TaskList tasks={tomorrowTasks} loading={tomorrowLoading} /></TabsContent>
 <TabsContent value="upcoming"><TaskList tasks={aVenir} loading={upcomingLoading} /></TabsContent>
 </Tabs>
 </div>
 );
}

// ─── Project Card Component ────────────────────────────────────────────────
function ProjectCard({ project, overcommitted = false }: { project: Project; overcommitted?: boolean }) {
 const { t } = useTranslation();
 const [, navigate] = useLocation();

 // Check if Brand DNA is configured for this project
 const { data: brandDna } = useQuery<any>({
 queryKey: ['/api/projects', project.id, 'brand-dna'],
 queryFn: () => fetchJson(`/api/projects/${project.id}/brand-dna`),
 });
 // Objectif en cours (même source que l'ancien bandeau du haut, désormais fondu dans la carte).
 const { data: detail } = useQuery<Project & { goals: ProjectGoal[] }>({ queryKey: [`/api/projects/${project.id}`] });
 const topGoal = detail?.goals?.find((g) => g.status === "active");
 const daysLeft = topGoal?.dueDate ? Math.ceil((new Date(topGoal.dueDate as any).getTime() - Date.now()) / 86400000) : null;
 const progressPct = topGoal?.targetValue && topGoal?.currentValue
 ? Math.min(100, (parseFloat(topGoal.currentValue) / parseFloat(topGoal.targetValue)) * 100)
 : null;

 const hasProjectSpecificDna = brandDna?.projectId === project.id;
 const monetInfo = MONETIZATION_LABELS[project.monetizationIntent || 'exploratory'];
 // Toute la carte ouvre la même chose : la page du projet.
 const ouvrir = (onglet?: string) => navigate(onglet ? `/projects/${project.id}?onglet=${onglet}` : `/projects/${project.id}`);

 return (
 <Card
 role="button"
 tabIndex={0}
 onClick={() => ouvrir()}
 onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); } }}
 className="hover:shadow-rest transition-shadow border-naya-olive-18 overflow-hidden cursor-pointer"
 style={overcommitted && project.category === "revenue" ? { borderLeft: "3px solid rgba(212,201,122,0.75)" } : undefined}
 >
 <CardContent className="p-5">
 <div className="flex items-start justify-between mb-3">
 <div className="flex items-center gap-2">
 <div
 className="w-3 h-3 rounded-full flex-shrink-0"
 style={{ backgroundColor: project.color || '#6366f1' }}
 />
 <span className="text-xl">{project.icon || '◇'}</span>
 </div>
 <div className="flex items-center gap-1 flex-wrap justify-end">
 {project.isPrimary && (
 <Badge className="text-[10px] h-5 bg-primary/10 text-primary border-0">{t('projectsPage.primary')}</Badge>
 )}
 <Badge variant="outline" className="text-[10px] h-5">
 {typeProjetAffiche(t, project.type)}
 </Badge>
 {overcommitted && (
 <Badge variant="outline" className="text-[10px] h-5 border-[rgba(212,201,122,0.55)] bg-[rgba(212,201,122,0.18)] text-[#2E4652]" title={t("projectsPage.planningChargeTitre")}>
 {t("projectsPage.planningCharge")}
 </Badge>
 )}
 <StatusNotePopover projectId={project.id} initialNote={(detail as any)?.statusNote ?? (project as any).statusNote ?? ""} />
 </div>
 </div>

 <h3 className="font-semibold text-foreground mb-1">{project.name}</h3>
 {project.description && (
 <p className="text-xs text-naya-olive-55 line-clamp-2 mb-3">{project.description}</p>
 )}

 {topGoal && (
 <div className="mt-3 rounded-lg bg-naya-olive-06 px-3 py-2">
 <div className="flex items-center gap-2">
 <Target className="h-3 w-3 text-naya-olive-55 flex-shrink-0" />
 <p className="text-xs text-foreground line-clamp-1 min-w-0 flex-1">{topGoal.title}</p>
 {topGoal.successMode && (
 <Badge className={`shrink-0 text-[9px] border ${SUCCESS_MODE_COLORS[topGoal.successMode] || "bg-naya-olive-06 text-naya-olive-55"}`}>
 {SUCCESS_MODE_KEYS[topGoal.successMode] ? t(SUCCESS_MODE_KEYS[topGoal.successMode]) : topGoal.successMode}
 </Badge>
 )}
 {daysLeft !== null && daysLeft >= 0 && <span className="shrink-0 whitespace-nowrap text-[10px] text-naya-olive-55">{daysLeft} j</span>}
 </div>
 {progressPct !== null && <Progress value={progressPct} className="h-[2px] mt-2" />}
 </div>
 )}

 <div className="flex items-center gap-2 mt-3">
 <span className={`text-[10px] px-2 py-0.5 rounded-full ${monetInfo?.color || ''}`}>
 {monetInfo ? t(monetInfo.labelKey) : project.monetizationIntent}
 </span>
 <span className={`text-[10px] px-2 py-0.5 rounded-full ${
 project.projectStatus === 'active' ? 'bg-naya-olive-10 text-naya-olive ' :
 project.projectStatus === 'paused' ? 'bg-[rgba(212,201,122,0.20)] text-[#2E4652]' :
 'bg-naya-olive-10 text-naya-olive-55'
 }`}>
 {t(`typesProjet.etat.${project.projectStatus || 'active'}`, { defaultValue: project.projectStatus ?? '' })}
 </span>
 </div>

 {!hasProjectSpecificDna && (
 <div className="mt-3 pt-3 border-t border-naya-olive-10 ">
 <button
 onClick={(e) => {
 e.stopPropagation();
 ouvrir("fondations");
 }}
 className="w-full text-xs text-[hsl(150,20%,45%)] hover:text-[hsl(150,20%,35%)] transition-colors flex items-center justify-center gap-1.5 py-1.5 rounded-lg hover:bg-[hsl(150,20%,55%)]/5"
 >
 <Dna className="h-3.5 w-3.5" />
 <span>{t('projectsPage.configureBrandDnaForTargetedPlanning')}</span>
 </button>
 </div>
 )}
 </CardContent>
 </Card>
 );
}

// ─── Brand DNA per-project tab (full editor) ─────────────────────
function BrandDnaProjectTab({ project }: { project: Project }) {
  return (
    <div className="pb-4">
      <BrandDnaEditor projectId={project.id} projectName={project.name} />
    </div>
  );
}

interface ProjectsProps {
 onSearchClick?: () => void;
}

function invalidateAllProjects(queryClient: ReturnType<typeof useQueryClient>) {
 queryClient.invalidateQueries({ queryKey: ['/api/projects'] });
 queryClient.invalidateQueries({ queryKey: ['/api/projects?limit=200'] });
}

// ─── Roadmap Jalons ──────────────────────────────────────────────────────────
// Extrait dans client/src/pages/project/MilestoneRoadmap.tsx (Task 7) — importé ci-dessus,
// partagé avec ProjectPage.

export default function Projects({ onSearchClick }: ProjectsProps) {
 const { t } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const { setActiveProjectId, activeProjectId, isAllProjects } = useProject();
 const [createOpen, setCreateOpen] = useState(false);
 const [selectedProject, setSelectedProject] = useState<Project | null>(null);
 const [selectedColor, setSelectedColor] = useState(PROJECT_COLORS[0]);
 const [addGoalOpen, setAddGoalOpen] = useState(false);
 const [initialTab, setInitialTab] = useState<string>("tasks");

 const [projectPages, setProjectPages] = useState(1);
 const PAGE_SIZE = 50;

 const { data: projects = [], isLoading } = useQuery<Project[]>({
 queryKey: ['/api/projects', projectPages],
 queryFn: async () => {
 const allResults: Project[] = [];
 for (let page = 0; page < projectPages; page++) {
 const batch = await fetchJson<Project[]>(`/api/projects?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`);
 allResults.push(...batch);
 if (batch.length < PAGE_SIZE) break;
 }
 return allResults;
 },
 });

 // Une seule liste de projets (l'ancien bandeau du haut la dupliquait) : filtre clients/perso
 // et signal de surcharge sont portés ici.
 const [kindFilter, setKindFilter] = useState<"all" | "client" | "personal">("all");
 const today = formatLocalDate(new Date());
 const { data: overcommit = [] } = useQuery<Array<{ projectId: number; overcommitted: boolean }>>({
 queryKey: ["/api/projects/overcommit", today],
 queryFn: async () => { const r = await apiRequest("GET", `/api/projects/overcommit?clientToday=${today}`); return r.json(); },
 });
 const overcommitById = new Map(overcommit.map((o) => [o.projectId, o.overcommitted]));
 const hasClient = projects.some((p) => (p as any).projectKind === "client");
 const projetsAffiches = projects.filter((p) => {
 if (kindFilter === "all") return true;
 return ((p as any).projectKind === "client" ? "client" : "personal") === kindFilter;
 });

 const { data: projectDetail } = useQuery<Project & { goals: ProjectGoal[] }>({
 queryKey: ['/api/projects', selectedProject?.id],
 enabled: !!selectedProject,
 });

 const createProjectMutation = useMutation({
 mutationFn: (data: z.infer<ReturnType<typeof createProjectSchema>>) =>
 apiRequest('POST', '/api/projects', { ...data, color: selectedColor }),
 onSuccess: () => {
 invalidateAllProjects(queryClient);
 setCreateOpen(false);
 createForm.reset();
 toast({ title: t('projects.projectCreated') });
 },
 onError: () => toast({ title: t('common.error'), variant: "destructive" }),
 });

 const setPrimaryMutation = useMutation({
 mutationFn: (projectId: number) => apiRequest('POST', `/api/projects/${projectId}/set-primary`, {}),
 onSuccess: (_, projectId) => {
 invalidateAllProjects(queryClient);
 queryClient.invalidateQueries({ queryKey: ['/api/preferences'] });
 setActiveProjectId(projectId);
 toast({ title: t('projects.projectUpdated') });
 },
 });

 const deleteProjectMutation = useMutation({
 mutationFn: (projectId: number) => apiRequest('DELETE', `/api/projects/${projectId}`),
 onSuccess: () => {
 invalidateAllProjects(queryClient);
 setSelectedProject(null);
 toast({ title: t('common.delete') });
 },
 });

 const createGoalMutation = useMutation({
 mutationFn: async (data: z.infer<ReturnType<typeof createGoalSchema>> & { projectId: number }) => {
 const { projectId, ...rest } = data;
 const cleaned = Object.fromEntries(
 Object.entries(rest).map(([k, v]) => [k, v === '' ? undefined : v])
 );
 const res = await apiRequest('POST', `/api/projects/${projectId}/goals`, cleaned);
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/projects', selectedProject?.id] });
 invalidateAllProjects(queryClient);
 setAddGoalOpen(false);
 goalForm.reset();
 toast({ title: t('projects.goalCreated') });
 },
 onError: () => toast({ title: t('common.error'), variant: "destructive" }),
 });

 const updateGoalMutation = useMutation({
 mutationFn: ({ id, projectId, status }: { id: number; projectId: number; status: string }) =>
 apiRequest('PATCH', `/api/projects/${projectId}/goals/${id}`, { status }),
 onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/projects', selectedProject?.id] }),
 });

 const generateTasksMutation = useMutation({
 mutationFn: (goalId: number) =>
 apiRequest('POST', `/api/goals/${goalId}/generate-tasks`).then(r => r.json()),
 onSuccess: (data: any) => {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 toast({ title: t('projects.tasksGenerated'), description: t('projects.tasksGeneratedDesc') });
 },
 onError: () => toast({ title: t('projects.generateError'), variant: "destructive" }),
 });

 const schemaProjet = useMemo(() => createProjectSchema(t), [t]);
 const createForm = useForm<z.infer<ReturnType<typeof createProjectSchema>>>({
 resolver: zodResolver(schemaProjet),
 defaultValues: {
 name: "",
 type: "Business",
 description: "",
 monetizationIntent: "exploratory",
 priorityLevel: "secondary",
 category: "",
 dailyTimeBudgetHours: undefined,
 icon: "◇",
 color: "#6366f1",
 projectKind: "personal",
 clientName: "",
 clientContact: "",
 clientBrief: "",
 },
 });

 const schemaObjectif = useMemo(() => createGoalSchema(t), [t]);
 const goalForm = useForm<z.infer<ReturnType<typeof createGoalSchema>>>({
 resolver: zodResolver(schemaObjectif),
 defaultValues: {
 title: "",
 description: "",
 goalType: "monthly",
 successMode: "visibility",
 targetValue: "",
 timeframe: "",
 },
 });

 const onCreateProject = (data: z.infer<ReturnType<typeof createProjectSchema>>) => {
 // kind='personal' : les champs client sont non pertinents → non envoyés (restent null en base).
 const payload = data.projectKind === "client"
 ? data
 : { ...data, clientName: undefined, clientContact: undefined, clientBrief: undefined };
 createProjectMutation.mutate(payload);
 };

 const onCreateGoal = (data: z.infer<ReturnType<typeof createGoalSchema>>) => {
 if (!selectedProject) return;
 createGoalMutation.mutate({ ...data, projectId: selectedProject.id });
 };

 const openProjectTab = (project: Project, tab: string = "tasks") => {
 setSelectedProject(project);
 setInitialTab(tab);
 };

 const goals = (projectDetail as any)?.goals as ProjectGoal[] | undefined;
 const activeGoals = goals?.filter(g => g.status === 'active') || [];
 const completedGoals = goals?.filter(g => g.status === 'completed') || [];

 return (
 <div className="flex h-screen bg-background">
 <Sidebar onSearchClick={onSearchClick} />

 <div className="flex-1 flex flex-col overflow-hidden">
 <OngletsEspace />
 <header className="bg-card border-b border-border px-6 py-4 relative overflow-hidden flex-shrink-0">
 <div className="absolute top-0 left-0 right-0 h-[3px]" style={{ background: 'linear-gradient(90deg, #6C5CE7, #a78bfa, #fd79a8, #fdcb6e)' }} />
 <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
 <div className="min-w-0">
 <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('projects.title')}</h1>
 <p className="text-sm text-muted-foreground mt-1">{t('projects.subtitle')}</p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <GestionGroupesMarques projets={projects.map(p => ({ id: p.id, name: p.name, color: p.color }))} />
 <Dialog open={createOpen} onOpenChange={setCreateOpen}>
 <DialogTrigger asChild>
 <Button className="gap-2">
 <Plus className="h-4 w-4" />
 {t('projects.createProject')}
 </Button>
 </DialogTrigger>
 <DialogContent className="sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{t('projects.createProject')}</DialogTitle>
 </DialogHeader>
 <Form {...createForm}>
 <form onSubmit={createForm.handleSubmit(onCreateProject)} className="space-y-4">
 <FormField
 control={createForm.control}
 name="name"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.projectName')}</FormLabel>
 <FormControl>
 <Input placeholder={t('projectsPage.eGMyAgencyPersonalBrand')} {...field} />
 </FormControl>
 <FormMessage />
 </FormItem>
 )}
 />

 {/* Nature du projet : perso vs client (champs client conditionnels). */}
 <FormField
 control={createForm.control}
 name="projectKind"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.natureDuProjet')}</FormLabel>
 <Select onValueChange={field.onChange} value={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="personal">{t('projectsPage.projetPersonnel')}</SelectItem>
 <SelectItem value="client">{t('projectsPage.projetClient')}</SelectItem>
 </SelectContent>
 </Select>
 <FormMessage />
 </FormItem>
 )}
 />

 {createForm.watch("projectKind") === "client" && (
 <div className="space-y-3 rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3">
 <FormField
 control={createForm.control}
 name="clientName"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.nomDuClient')}</FormLabel>
 <FormControl><Input placeholder={t('projectsPage.exAcmeSarl')} {...field} /></FormControl>
 <FormMessage />
 </FormItem>
 )}
 />
 <FormField
 control={createForm.control}
 name="clientContact"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.contactClient')} <span className="text-naya-olive-35">{t('projectsPage.optionnel')}</span></FormLabel>
 <FormControl><Input placeholder={t('projectsPage.nomEmailTelephone')} {...field} /></FormControl>
 </FormItem>
 )}
 />
 <FormField
 control={createForm.control}
 name="clientBrief"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.briefClient')} <span className="text-naya-olive-35">{t('projectsPage.optionnel')}</span></FormLabel>
 <FormControl><Textarea placeholder={t('projectsPage.contexteObjectifsContraintes')} rows={2} {...field} /></FormControl>
 </FormItem>
 )}
 />
 </div>
 )}

 <div className="grid grid-cols-2 gap-4">
 <FormField
 control={createForm.control}
 name="type"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.projectType')}</FormLabel>
 <Select onValueChange={(v) => {
 field.onChange(v);
 createForm.setValue('icon', PROJECT_TYPE_ICONS[v] || '◇');
 }} defaultValue={field.value}>
 <FormControl>
 <SelectTrigger>
 <SelectValue />
 </SelectTrigger>
 </FormControl>
 <SelectContent>
 {Object.entries(PROJECT_TYPE_ICONS).map(([type, icon]) => (
 <SelectItem key={type} value={type}>{icon} {type}</SelectItem>
 ))}
 </SelectContent>
 </Select>
 <FormMessage />
 </FormItem>
 )}
 />

 <FormField
 control={createForm.control}
 name="monetizationIntent"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.monetizationIntent')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl>
 <SelectTrigger>
 <SelectValue />
 </SelectTrigger>
 </FormControl>
 <SelectContent>
 <SelectItem value="revenue-now">{t('projectsPage.revenueNow')}</SelectItem>
 <SelectItem value="authority-building">{t('projectsPage.authorityBuilding')}</SelectItem>
 <SelectItem value="exploratory">{t('projectsPage.exploratory')}</SelectItem>
 <SelectItem value="none">{t('projectsPage.nonCommercial')}</SelectItem>
 </SelectContent>
 </Select>
 <FormMessage />
 </FormItem>
 )}
 />
 </div>

 <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
 <FormField
 control={createForm.control}
 name="category"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.categorie')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value || ""}>
 <FormControl><SelectTrigger><SelectValue placeholder="—" /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="revenue">{t('projectsPage.revenu')}</SelectItem>
 <SelectItem value="passion">{t('projectsPage.passion')}</SelectItem>
 </SelectContent>
 </Select>
 <FormMessage />
 </FormItem>
 )}
 />
 <FormField
 control={createForm.control}
 name="dailyTimeBudgetHours"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projectsPage.heuresJour')}</FormLabel>
 <FormControl>
 <Input type="number" min={0} max={16} placeholder={t('projectsPage.ex4')}
 value={field.value ?? ""} onChange={(e) => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))} />
 </FormControl>
 <FormMessage />
 </FormItem>
 )}
 />
 <FormField
 control={createForm.control}
 name="priorityLevel"
 render={({ field }) => (
 <FormItem className="col-span-2 sm:col-span-1">
 <FormLabel>{t('projectsPage.priorite')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="primary">{t('projectsPage.principale')}</SelectItem>
 <SelectItem value="secondary">{t('projectsPage.secondaire')}</SelectItem>
 <SelectItem value="background">{t('projectsPage.enFond')}</SelectItem>
 </SelectContent>
 </Select>
 <FormMessage />
 </FormItem>
 )}
 />
 </div>

 <FormField
 control={createForm.control}
 name="description"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.description')} ({t('common.optional')})</FormLabel>
 <FormControl>
 <Textarea placeholder={t('projectsPage.whatIsThisProjectAbout')} rows={2} {...field} />
 </FormControl>
 </FormItem>
 )}
 />

 {/* Color picker */}
 <div>
 <p className="text-sm text-naya-olive-70 mb-2">{t('projects.color')}</p>
 <div className="flex gap-2 flex-wrap">
 {PROJECT_COLORS.map(color => (
 <button
 key={color}
 type="button"
 onClick={() => setSelectedColor(color)}
 className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ${selectedColor === color ? 'border-slate-900 scale-110' : 'border-transparent'}`}
 style={{ backgroundColor: color }}
 />
 ))}
 </div>
 </div>

 <div className="flex justify-end gap-3 pt-2">
 <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
 {t('common.cancel')}
 </Button>
 <Button type="submit" disabled={createProjectMutation.isPending}>
 {createProjectMutation.isPending ? t('common.loading') : t('projects.creerLeProjet')}
 </Button>
 </div>
 </form>
 </Form>
 </DialogContent>
 </Dialog>
 </div>
 </div>
 </header>
 <main className="flex-1 overflow-y-auto">
 <div className="p-8">
 {/* « Dis à Naya où tu en es » du projet actif. Les projets eux-mêmes n'apparaissent qu'une
     fois : dans la grille ci-dessous (objectif, note et surcharge y sont intégrés). */}
 {!isAllProjects && activeProjectId ? (
 <div className="mb-6 max-w-xl"><ProjectStatusNote projectId={activeProjectId} /></div>
 ) : null}

 {hasClient && (
 <div className="flex items-center gap-1 mb-4">
 {([["all", "projectsPage.filtreTous"], ["client", "projectsPage.filtreClients"], ["personal", "projectsPage.filtrePersonnels"]] as const).map(([val, label]) => (
 <button
 key={val}
 type="button"
 onClick={() => setKindFilter(val)}
 className={`text-[11px] font-display px-2.5 py-1 rounded-full border transition-colors ${
 kindFilter === val
 ? "bg-primary text-primary-foreground border-transparent"
 : "bg-naya-olive-06 text-naya-olive-55 border-naya-olive-18 hover:bg-naya-olive-10"
 }`}
 >
 {t(label)}
 </button>
 ))}
 </div>
 )}

 {isLoading ? (
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
 {[1,2,3].map(i => (
 <div key={i} className="h-40 bg-naya-olive-18 rounded-lg animate-pulse" />
 ))}
 </div>
 ) : projects.length === 0 ? (
 <div className="text-center py-20">
 <div className="text-5xl mb-4 text-naya-olive-18 font-display">◇</div>
 <h3 className="text-lg text-foreground mb-2">{t('projects.noProjects')}</h3>
 <p className="text-naya-olive-55 mb-6 max-w-sm mx-auto">
 {t('projects.noProjectsDescription')}
 </p>
 <Button onClick={() => setCreateOpen(true)} className="gap-2">
 <Plus className="h-4 w-4" />
 {t('projects.createProject')}
 </Button>
 </div>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
 {projetsAffiches.map((project) => (
 <ProjectCard key={project.id} project={project} overcommitted={overcommitById.get(project.id) ?? false} />
 ))}
 </div>
 )}
 {projects.length >= projectPages * PAGE_SIZE && (
 <div className="flex justify-center mt-4">
 <Button variant="outline" size="sm" onClick={() => setProjectPages(prev => prev + 1)}>
 {t('common.more')}
 </Button>
 </div>
 )}
 </div>
 </main>
 </div>

 {/* Project Detail Sheet */}
 <Sheet open={!!selectedProject} onOpenChange={(open) => !open && setSelectedProject(null)}>
 <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
 {selectedProject && (
 <>
 <SheetHeader className="mb-6">
 <div className="flex items-center gap-3">
 <div
 className="w-4 h-4 rounded-full"
 style={{ backgroundColor: selectedProject.color || '#6366f1' }}
 />
 <span className="text-2xl">{selectedProject.icon || '◇'}</span>
 <SheetTitle>{selectedProject.name}</SheetTitle>
 </div>
 <div className="flex gap-2 mt-2 flex-wrap">
 <Badge variant="outline">{typeProjetAffiche(t, selectedProject.type)}</Badge>
 <Badge className={`border-0 ${MONETIZATION_LABELS[selectedProject.monetizationIntent || 'exploratory']?.color}`}>
 {t(MONETIZATION_LABELS[selectedProject.monetizationIntent || 'exploratory']?.labelKey ?? 'projectsPage.monetization.exploratory')}
 </Badge>
 </div>
 </SheetHeader>

 {selectedProject.description && (
 <p className="text-sm text-naya-olive-55 mb-6">{selectedProject.description}</p>
 )}

 {/* Actions */}
 <div className="flex gap-2 mb-6 flex-wrap">
 {!selectedProject.isPrimary && (
 <Button
 size="sm"
 variant="outline"
 onClick={() => setPrimaryMutation.mutate(selectedProject.id)}
 disabled={setPrimaryMutation.isPending}
 className="gap-1"
 >
 <Star className="h-3.5 w-3.5" />
 {t('common.primary')}
 </Button>
 )}
 <Button
 size="sm"
 variant="outline"
 onClick={() => setActiveProjectId(selectedProject.id)}
 className="gap-1"
 >
 <Target className="h-3.5 w-3.5" />
 {t('campaigns.active')}
 </Button>
 <Button
 size="sm"
 variant="ghost"
 className="gap-1 text-naya-mauve hover:text-[#6E2F3A]"
 onClick={() => deleteProjectMutation.mutate(selectedProject.id)}
 disabled={deleteProjectMutation.isPending}
 >
 <Archive className="h-3.5 w-3.5" />
 {t('common.remove')}
 </Button>
 </div>

 <Separator className="mb-6" />

 <Tabs value={initialTab} onValueChange={setInitialTab} className="w-full">
 <TabsList className="mb-4">
 <TabsTrigger value="tasks">{t('campaigns.tasks')}</TabsTrigger>
 <TabsTrigger value="goals">{t('projects.goals')}</TabsTrigger>
 <TabsTrigger value="roadmap">{t('projectsPage.roadmap')}</TabsTrigger>
 <TabsTrigger value="brand-dna">{t('projects.brandDna')}</TabsTrigger>
 {(selectedProject?.type?.toLowerCase().includes("agency") ||
 selectedProject?.type?.toLowerCase().includes("client")) && (
 <TabsTrigger value="clients">{t('projects.clients')}</TabsTrigger>
 )}
 </TabsList>

 <TabsContent value="tasks" className="mt-0">
 <ProjectTasksPanel project={selectedProject} />
 </TabsContent>

 <TabsContent value="goals" className="mt-0">
 {/* Goals Section */}
 <div className="mb-6">
 <div className="flex items-center justify-between mb-4">
 <h3 className="font-semibold text-foreground">{t('projects.goals')}</h3>
 <Button size="sm" variant="outline" onClick={() => setAddGoalOpen(true)} className="gap-1">
 <Plus className="h-3.5 w-3.5" />
 {t('projects.addGoal')}
 </Button>
 </div>

 {goals === undefined ? (
 <div className="space-y-2">
 {[1,2].map(i => <div key={i} className="h-14 bg-naya-olive-10 rounded animate-pulse" />)}
 </div>
 ) : activeGoals.length === 0 && completedGoals.length === 0 ? (
 <div className="text-center py-6 border-2 border-dashed border-naya-olive-18 rounded-lg">
 <p className="text-sm text-naya-olive-55">{t('projectsPage.noGoalsYet')}</p>
 <p className="text-xs text-naya-olive-35 mt-1">{t('projectsPage.addAGoalToGiveNaya')}</p>
 </div>
 ) : (
 <div className="space-y-3">
 {activeGoals.map((goal) => (
 <div key={goal.id} className="p-3 bg-naya-olive-06 rounded-lg space-y-2">
 <div className="flex items-start gap-3">
 <button
 onClick={() => updateGoalMutation.mutate({ id: goal.id, projectId: selectedProject.id, status: 'completed' })}
 className="mt-0.5 text-naya-olive-35 hover:text-naya-olive-55 transition-colors flex-shrink-0"
 >
 <Circle className="h-4 w-4" />
 </button>
 <div className="flex-1 min-w-0">
 <p className="text-sm font-medium text-foreground">{goal.title}</p>
 <div className="flex items-center gap-2 mt-1">
 <span className="text-xs text-naya-olive-55">
 {SUCCESS_MODE_KEYS[goal.successMode] ? t(SUCCESS_MODE_KEYS[goal.successMode]) : goal.successMode}
 </span>
 {goal.dueDate && (
 <span className="text-xs text-naya-olive-35 ">
 · {new Date(goal.dueDate).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}
 </span>
 )}
 </div>
 {goal.targetValue && goal.currentValue && (
 <div className="mt-2">
 <Progress
 value={Math.min(100, (parseFloat(goal.currentValue) / parseFloat(goal.targetValue)) * 100)}
 className="h-1.5"
 />
 <p className="text-xs text-naya-olive-35 mt-0.5">
 {goal.currentValue} / {goal.targetValue}
 </p>
 </div>
 )}
 </div>
 </div>
 {/* Bouton Générer le plan */}
 <div className="flex justify-end">
 <Button
 size="sm"
 variant="outline"
 className="gap-1.5 h-7 text-xs border-naya-olive-18 text-[#2D4683] hover:bg-naya-olive-06 :bg-indigo-900/30"
 onClick={() => generateTasksMutation.mutate(goal.id)}
 disabled={generateTasksMutation.isPending}
 >
 {generateTasksMutation.isPending ? (
 <Loader2 className="h-3 w-3 animate-spin" />
 ) : (
 <Sparkles className="h-3 w-3" />
 )}
 {t('projects.generatePlan')}
 </Button>
 </div>
 </div>
 ))}

 {completedGoals.length > 0 && (
 <details className="mt-2">
 <summary className="text-xs text-naya-olive-35 cursor-pointer hover:text-naya-olive-55">
 {completedGoals.length} {t('projectsPage.completed')}
 </summary>
 <div className="space-y-2 mt-2">
 {completedGoals.map((goal) => (
 <div key={goal.id} className="flex items-center gap-3 p-2 opacity-60">
 <CheckCircle2 className="h-4 w-4 text-naya-olive-55 flex-shrink-0" />
 <p className="text-sm text-naya-olive-70 line-through">{goal.title}</p>
 </div>
 ))}
 </div>
 </details>
 )}
 </div>
 )}
 </div>
 </TabsContent>

 <TabsContent value="roadmap" className="mt-0">
 <MilestoneRoadmap project={selectedProject} />
 </TabsContent>

 <TabsContent value="brand-dna" className="mt-0">
 <BrandDnaProjectTab project={selectedProject} />
 </TabsContent>

 {(selectedProject?.type?.toLowerCase().includes("agency") || 
 selectedProject?.type?.toLowerCase().includes("client")) && (
 <TabsContent value="clients" className="mt-0">
 <ClientsTab project={selectedProject} />
 </TabsContent>
 )}
 </Tabs>

 <Separator className="mb-6 mt-2" />

 {/* Tasks Section */}
 <ProjectTasksPanel project={selectedProject} />

 <Separator className="mb-6 mt-6" />

 {/* Add Goal Dialog */}
 <Dialog open={addGoalOpen} onOpenChange={setAddGoalOpen}>
 <DialogContent>
 <DialogHeader>
 <DialogTitle>{t('projects.addGoal')}</DialogTitle>
 </DialogHeader>
 <Form {...goalForm}>
 <form onSubmit={goalForm.handleSubmit(onCreateGoal)} className="space-y-4">
 <FormField
 control={goalForm.control}
 name="title"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.goalTitle')}</FormLabel>
 <FormControl>
 <Input placeholder={t('projectsPage.eGSign2ClientsThis')} {...field} />
 </FormControl>
 <FormMessage />
 </FormItem>
 )}
 />

 <div className="grid grid-cols-2 gap-4">
 <FormField
 control={goalForm.control}
 name="goalType"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.goalType')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="monthly">{t('projectsPage.monthly')}</SelectItem>
 <SelectItem value="quarterly">{t('projectsPage.quarterly')}</SelectItem>
 <SelectItem value="milestone">{t('projectsPage.milestone')}</SelectItem>
 <SelectItem value="revenue">{t('projectsPage.revenue')}</SelectItem>
 <SelectItem value="visibility">{t('projectsPage.visibility')}</SelectItem>
 <SelectItem value="consistency">{t('projectsPage.consistency')}</SelectItem>
 </SelectContent>
 </Select>
 </FormItem>
 )}
 />

 <FormField
 control={goalForm.control}
 name="successMode"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.successMode')}</FormLabel>
 <Select onValueChange={field.onChange} defaultValue={field.value}>
 <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
 <SelectContent>
 <SelectItem value="revenue">{t('projectsPage.revenue2')}</SelectItem>
 <SelectItem value="visibility">{t('projectsPage.visibility2')}</SelectItem>
 <SelectItem value="consistency">{t('projectsPage.consistency2')}</SelectItem>
 <SelectItem value="exploration">{t('projectsPage.exploration')}</SelectItem>
 <SelectItem value="learning">{t('projectsPage.learning')}</SelectItem>
 <SelectItem value="wellbeing">{t('projectsPage.wellbeing')}</SelectItem>
 </SelectContent>
 </Select>
 </FormItem>
 )}
 />
 </div>

 <div className="grid grid-cols-2 gap-4">
 <FormField
 control={goalForm.control}
 name="targetValue"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.targetValue')} ({t('common.optional')})</FormLabel>
 <FormControl>
 <Input placeholder={t('projectsPage.eG2Clients10k')} {...field} />
 </FormControl>
 </FormItem>
 )}
 />
 <FormField
 control={goalForm.control}
 name="dueDate"
 render={({ field }) => (
 <FormItem>
 <FormLabel>{t('projects.dueDate')} ({t('common.optional')})</FormLabel>
 <FormControl>
 <Input type="date" {...field} />
 </FormControl>
 </FormItem>
 )}
 />
 </div>

 <div className="flex justify-end gap-3">
 <Button type="button" variant="outline" onClick={() => setAddGoalOpen(false)}>{t('common.cancel')}</Button>
 <Button type="submit" disabled={createGoalMutation.isPending}>
 {createGoalMutation.isPending ? t('common.loading') : t('projects.addGoal')}
 </Button>
 </div>
 </form>
 </Form>
 </DialogContent>
 </Dialog>
 </>
 )}
 </SheetContent>
 </Sheet>
 </div>
 );
}
