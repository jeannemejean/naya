import { jourAffiche } from "@/lib/date-affichee";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { readJsonSafe } from "@/lib/fetchJson";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, RefreshCw, Compass, PlusCircle, FileText, Radio, BarChart3 } from "lucide-react";
import type { Project, BrandDna } from "@shared/schema";
import { formatLocalDate } from "@/lib/dateUtils";
import { strategyWeekKey } from "@shared/strategy-week";
import MemoireBusiness from "@/components/reglages/MemoireBusiness";
import ReglesSiAlors from "@/components/reglages/ReglesSiAlors";
import { usePageVisible } from "@/hooks/usePageVisible";

type WeeklyPlan = {
 contentStrategy?: string;
 outreachStrategy?: string;
 metrics?: string;
};

type WeeklyStrategy = {
 weeklyFocus: string;
 insights: string[];
 recommendations: string[];
 nextWeekPlan: WeeklyPlan;
};

type StrategyGenerateResponse = {
 weeklyFocus: string;
 insights: string[];
 recommendations: string[];
 nextWeekPlan: WeeklyPlan;
 report?: {
 id: number;
 createdAt: string;
 };
};

interface StrategyProps {
 onSearchClick?: () => void;
}

function localDateStr(d: Date): string {
 return formatLocalDate(d);
}

function daysAgoDiff(dateStr: string | Date | null | undefined): number | null {
 if (!dateStr) return null;
 const then = new Date(dateStr);
 const now = new Date();
 return Math.floor((now.getTime() - then.getTime()) / (1000 * 60 * 60 * 24));
}

const INSIGHT_COLORS = ['bg-[color:var(--serie-b)]', 'bg-naya-mauve', 'bg-[color:var(--serie-d)]', 'bg-naya-olive'];

export default function Strategy({ onSearchClick }: StrategyProps) {
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const { t, i18n } = useTranslation();
 const pageVisible = usePageVisible();

 const { data: projects = [] } = useQuery<Project[]>({ queryKey: ['/api/projects?limit=200'] });
 const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

 useEffect(() => {
 if (projects.length > 0 && selectedProjectId === null) {
 const primary = projects.find(p => p.isPrimary) || projects[0];
 setSelectedProjectId(primary.id);
 }
 }, [projects, selectedProjectId]);

 const selectedProject = projects.find(p => p.id === selectedProjectId);

 const { data: projectDna, isLoading: dnaLoading } = useQuery<BrandDna | null>({
 queryKey: ['/api/projects', selectedProjectId, 'brand-dna'],
 queryFn: async () => {
 if (!selectedProjectId) return null;
 const res = await apiRequest('GET', `/api/projects/${selectedProjectId}/brand-dna`);
 return readJsonSafe<BrandDna>(res); // tolère un corps vide → null (pas de throw → pas d'ErrorBoundary)
 },
 enabled: !!selectedProjectId,
 });

 // Clé de semaine PARTAGÉE avec le serveur (même fonction) — sinon la stratégie générée
 // n'est jamais retrouvée et un appel Claude se relance à chaque chargement.
 const currentWeek = strategyWeekKey(new Date());

 const { data: existingReport } = useQuery({
 queryKey: ['/api/strategy/report', selectedProjectId, currentWeek],
 queryFn: async () => {
 if (!selectedProjectId) return null;
 const res = await apiRequest('GET', `/api/strategy/report?week=${currentWeek}&projectId=${selectedProjectId}`);
 return readJsonSafe<any>(res); // corps vide (aucun rapport) → null au lieu de JSON.parse('') qui throw
 },
 enabled: !!selectedProjectId,
 });

 const [weeklyStrategy, setWeeklyStrategy] = useState<WeeklyStrategy | null>(null);
 const [weekContext, setWeekContext] = useState('');
 const [showFullSummary, setShowFullSummary] = useState(false);

 useEffect(() => {
 if (existingReport?.focus) {
 setWeeklyStrategy({
 weeklyFocus: existingReport.focus,
 insights: existingReport.reasoning ? [existingReport.reasoning] : [],
 recommendations: existingReport.recommendations || [],
 nextWeekPlan: existingReport.weeklyPlan || {},
 });
 } else {
 setWeeklyStrategy(null);
 }
 }, [existingReport, selectedProjectId]);

 useEffect(() => {
 setWeeklyStrategy(null);
 setWeekContext('');
 setShowFullSummary(false);
 }, [selectedProjectId]);

 const refreshMutation = useMutation({
 mutationFn: async () => {
 const res = await apiRequest('POST', '/api/brand-dna/refresh-intelligence', { projectId: selectedProjectId });
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/projects', selectedProjectId, 'brand-dna'] });
 toast({ title: t('strategy.strategicBriefUpdated', { name: selectedProject?.name }) });
 },
 onError: () => toast({ title: t('strategy.failedToRefresh'), variant: "destructive" }),
 });

 const generateMutation = useMutation<StrategyGenerateResponse>({
 mutationFn: async () => {
 const res = await apiRequest('POST', '/api/strategy/generate', {
 projectId: selectedProjectId,
 weekContext,
 week: currentWeek, // stocker sous la MÊME clé que celle interrogée à la lecture
 });
 return res.json() as Promise<StrategyGenerateResponse>;
 },
 onSuccess: (data) => {
 setWeeklyStrategy({
 weeklyFocus: data.weeklyFocus,
 insights: data.insights || [],
 recommendations: data.recommendations || [],
 nextWeekPlan: data.nextWeekPlan || {},
 });
 queryClient.invalidateQueries({ queryKey: ['/api/strategy/report', selectedProjectId, currentWeek] });
 },
 onError: () => toast({ title: t('strategy.failedToGenerate'), variant: "destructive" }),
 });

 // Auto-génération : Naya produit la stratégie de la semaine d'elle-même si elle est
 // absente (plus de geste manuel obligatoire). Une seule tentative par (projet, semaine).
 const autoGenAttempted = useRef<Set<string>>(new Set());
 useEffect(() => {
 if (!selectedProjectId) return;
 if (existingReport === undefined) return; // requête pas encore résolue
 if (existingReport?.focus) return; // une stratégie existe déjà
 const key = `${selectedProjectId}:${currentWeek}`;
 if (autoGenAttempted.current.has(key)) return; // déjà tenté (évite la boucle)
 if (generateMutation.isPending) return;
 autoGenAttempted.current.add(key);
 generateMutation.mutate();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [existingReport, selectedProjectId, currentWeek]);

 const addToPlanner = async (recommendation: string) => {
 try {
 await apiRequest('POST', '/api/tasks', {
 title: recommendation,
 type: 'planning',
 category: 'planning',
 priority: 2,
 source: 'strategy',
 projectId: selectedProjectId,
 scheduledDate: localDateStr(new Date()),
 });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 toast({ title: t('strategy.addedToYourPlan') });
 } catch {
 toast({ title: t('strategy.failedToAddTask'), variant: "destructive" });
 }
 };

 return (
 <div className="flex h-screen bg-background">
 <Sidebar onSearchClick={onSearchClick} />

 <div className="flex-1 flex flex-col overflow-hidden">
 <OngletsEspace />
 <header className="bg-card border-b border-border px-6 py-4 relative overflow-hidden flex-shrink-0">
 <div className="absolute top-0 left-0 right-0 h-[3px]" style={{ background: 'var(--lisere)' }} />
 <h1 className="text-2xl font-bold tracking-tight text-foreground">
 {t('strategy.title')}{selectedProject ? ` — ${selectedProject.name}` : ''}
 </h1>
 <p className="text-sm text-muted-foreground mt-1">
 {t('strategy.subtitle')}
 </p>

 {projects.length > 0 && (
 <div className="flex items-center gap-2 mt-3 flex-wrap">
 {projects.slice(0, 5).map(p => (
 <button
 key={p.id}
 onClick={() => setSelectedProjectId(p.id)}
 className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
 selectedProjectId === p.id
 ? 'bg-primary text-white'
 : 'bg-naya-olive-10 text-naya-olive-70 hover:bg-naya-olive-18 :bg-naya-olive-70'
 }`}
 >
 {p.name}
 </button>
 ))}
 {projects.length > 5 && (
 <select
 className="px-2 py-1 text-sm rounded-lg border border-naya-olive-18 bg-white text-naya-olive-70"
 value={selectedProjectId && projects.findIndex(p => p.id === selectedProjectId) >= 5 ? selectedProjectId : ''}
 onChange={e => setSelectedProjectId(parseInt(e.target.value))}
 >
 <option value="" disabled>{t('common.more')}</option>
 {projects.slice(5).map(p => (
 <option key={p.id} value={p.id}>{p.name}</option>
 ))}
 </select>
 )}
 </div>
 )}
 </header>

 <main className="flex-1 overflow-y-auto p-6 space-y-6">

 {/* ─── Section 1: Strategic Intelligence ─── */}
 <Card className=" ">
 <CardHeader className="pb-3">
 <div className="flex items-center justify-between">
 <CardTitle className="text-sm text-foreground">
 {t('strategy.nayasRead', { name: selectedProject?.name || 'your project' })}
 </CardTitle>
 <div className="flex items-center gap-2">
 {projectDna?.lastStrategyRefreshAt && (
 <span className="text-[11px] text-naya-olive-35 ">
 {(() => {
 const diff = daysAgoDiff(projectDna.lastStrategyRefreshAt);
 if (diff === null) return '';
 if (diff === 0) return t('common.updatedToday');
 if (diff === 1) return t('common.updatedYesterday');
 return t('common.updatedDaysAgo', { count: diff });
 })()}
 </span>
 )}
 <Button
 variant="ghost"
 size="sm"
 onClick={() => refreshMutation.mutate()}
 disabled={refreshMutation.isPending || !selectedProjectId}
 className="h-7 px-2"
 >
 {refreshMutation.isPending ? (
 <Loader2 className="h-3.5 w-3.5 animate-spin" />
 ) : (
 <RefreshCw className="h-3.5 w-3.5" />
 )}
 <span className="ml-1.5 text-xs">{t('common.refresh')}</span>
 </Button>
 </div>
 </div>
 </CardHeader>
 <CardContent>
 {dnaLoading ? (
 <div className="h-24 bg-naya-olive-10 rounded-lg animate-pulse" />
 ) : projectDna?.nayaIntelligenceSummary ? (
 <div className="bg-naya-olive-06 rounded-lg p-4 border-l-4 border-naya-salvia ">
 <p className={`text-sm leading-relaxed text-naya-olive-70 whitespace-pre-line ${!showFullSummary ? 'line-clamp-5' : ''}`}>
 {projectDna.nayaIntelligenceSummary}
 </p>
 {projectDna.nayaIntelligenceSummary.length > 400 && (
 <button
 onClick={() => setShowFullSummary(!showFullSummary)}
 className="text-xs text-[color:var(--salvia-texte)] mt-2 hover:underline"
 >
 {showFullSummary ? t('strategy.showLess') : t('strategy.readMore')}
 </button>
 )}
 </div>
 ) : (
 <div className="border-2 border-dashed border-naya-olive-18 rounded-lg p-8 text-center">
 <p className="text-sm text-naya-olive-55 mb-3">
 {t('strategy.notAnalyzedYet', { name: selectedProject?.name || 'this project' })}
 </p>
 <Button
 onClick={() => refreshMutation.mutate()}
 disabled={refreshMutation.isPending || !selectedProjectId}
 >
 {refreshMutation.isPending ? (
 <>
 <Loader2 className="h-4 w-4 animate-spin mr-2" />
 {t('common.analyzing')}
 </>
 ) : t('strategy.generateBrief')}
 </Button>
 </div>
 )}
 </CardContent>
 </Card>

 {/* ─── Section 2: Weekly Command ─── */}
 <Card className=" ">
 <CardHeader className="pb-3">
 <CardTitle className="text-sm text-foreground flex items-center gap-2">
 <Compass className="h-4 w-4 text-primary" />
 {t('strategy.weeklyCommand')}
 </CardTitle>
 </CardHeader>
 <CardContent>
 {!weeklyStrategy ? (
 generateMutation.isPending ? (
 /* Auto-génération en cours — Naya prépare la semaine seule */
 <div className="text-center py-8 space-y-3">
 <Loader2 className="h-8 w-8 text-primary animate-spin mx-auto" />
 <p className="text-sm text-naya-olive-70">{t('strategy.nayaThinking')}</p>
 <p className="text-xs text-naya-olive-35">
 {t('strategy.noStrategyYet', { name: selectedProject?.name || 'this project' })}
 </p>
 </div>
 ) : (
 /* Rafraîchir / préciser (optionnel) — fallback si l'auto-génération a échoué */
 <div className="space-y-4">
 <div className="text-center py-4">
 <Compass className="h-10 w-10 text-naya-olive-18 mx-auto mb-3" />
 <p className="text-sm text-naya-olive-70 mb-1">
 {t('strategy.noStrategyYet', { name: selectedProject?.name || 'this project' })}
 </p>
 <p className="text-xs text-naya-olive-35 mb-4">
 {t('strategy.tellMeWhatsGoing')}
 </p>
 </div>
 <Textarea
 value={weekContext}
 onChange={e => setWeekContext(e.target.value)}
 placeholder={t('strategy.weekContextPlaceholder')}
 className="min-h-[80px] text-sm resize-none"
 />
 <Button
 onClick={() => generateMutation.mutate()}
 disabled={generateMutation.isPending || !selectedProjectId}
 className="w-full"
 >
 {t('strategy.generateMyWeek')}
 </Button>
 </div>
 )
 ) : (
 <div className="space-y-4">
 {/* Sub-card A: Weekly Focus */}
 <div className="bg-[color:var(--voile-fort-50)] rounded-lg p-4">
 <p className="text-lg text-foreground">
 {weeklyStrategy.weeklyFocus}
 </p>
 <p className="text-xs text-naya-olive-35 mt-1">
 {t('strategy.strategicNorthStar', { name: selectedProject?.name || 'this project' })}
 </p>
 </div>

 {/* Sub-card B: Angles & Moves */}
 <div className="bg-[color:var(--voile-fort-50)] rounded-lg p-4 space-y-4">
 {weeklyStrategy.insights.length > 0 && (
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-2">
 {t('strategy.thisWeeksAngles')}
 </p>
 <div className="space-y-2">
 {weeklyStrategy.insights.map((insight, i) => (
 <div key={i} className="flex items-start gap-2.5">
 <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${INSIGHT_COLORS[i % INSIGHT_COLORS.length]}`} />
 <p className="text-sm text-naya-olive-70">{insight}</p>
 </div>
 ))}
 </div>
 </div>
 )}

 {weeklyStrategy.recommendations.length > 0 && (
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-2">
 {t('strategy.recommendedMoves')}
 </p>
 <div className="space-y-1.5">
 {weeklyStrategy.recommendations.map((rec, i) => (
 <div key={i} className="flex items-center justify-between group p-2 rounded-md hover:bg-white :bg-naya-olive-70/50 transition-colors">
 <div className="flex items-center gap-2.5 min-w-0 flex-1">
 <div className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" />
 <p className="text-sm text-naya-olive-70 truncate">{rec}</p>
 </div>
 <button
 onClick={() => addToPlanner(rec)}
 className="text-[11px] text-primary opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap flex items-center gap-1 ml-2"
 >
 <PlusCircle className="h-3 w-3" />
 {t('strategy.addToPlanner')}
 </button>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>

 {/* Sub-card C: Direction this week */}
 {weeklyStrategy.nextWeekPlan && (
 <div className="bg-[color:var(--voile-fort-50)] rounded-lg p-4">
 <p className="text-[10px] text-naya-olive-35 mb-2">
 {t('strategy.directionThisWeek')}
 </p>
 <div className="space-y-2">
 {weeklyStrategy.nextWeekPlan.contentStrategy && (
 <div className="flex items-start gap-2">
 <FileText className="h-4 w-4 text-naya-olive-35 mt-0.5 flex-shrink-0" />
 <div>
 <span className="text-xs text-naya-olive-70">{t('strategy.content')}</span>
 <p className="text-sm text-naya-olive-70">{weeklyStrategy.nextWeekPlan.contentStrategy}</p>
 </div>
 </div>
 )}
 {weeklyStrategy.nextWeekPlan.outreachStrategy && (
 <div className="flex items-start gap-2">
 <Radio className="h-4 w-4 text-naya-olive-35 mt-0.5 flex-shrink-0" />
 <div>
 <span className="text-xs text-naya-olive-70">{t('strategy.outreach')}</span>
 <p className="text-sm text-naya-olive-70">{weeklyStrategy.nextWeekPlan.outreachStrategy}</p>
 </div>
 </div>
 )}
 {weeklyStrategy.nextWeekPlan.metrics && (
 <div className="flex items-start gap-2">
 <BarChart3 className="h-4 w-4 text-naya-olive-35 mt-0.5 flex-shrink-0" />
 <div>
 <span className="text-xs text-naya-olive-70">{t('strategy.watch')}</span>
 <p className="text-sm text-naya-olive-70">{weeklyStrategy.nextWeekPlan.metrics}</p>
 </div>
 </div>
 )}
 </div>
 </div>
 )}

 <div className="flex items-center justify-between pt-1">
 {existingReport?.createdAt && (
 <p className="text-[11px] text-naya-olive-35 ">
 {t('affichage.genereLe', { date: jourAffiche(existingReport.createdAt, i18n.language, { day: 'numeric', month: 'long' }) })}
 </p>
 )}
 <button
 onClick={() => { setWeeklyStrategy(null); setWeekContext(''); }}
 className="text-xs text-primary hover:underline"
 >
 {t('strategy.regenerate')} →
 </button>
 </div>
 </div>
 )}
 </CardContent>
 </Card>

 {/* ─── Section 3: Business Memory ─── */}
 <MemoireBusiness />

 <ReglesSiAlors projectId={selectedProjectId} />
 </main>
 </div>
 </div>
 );
}
