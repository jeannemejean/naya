import { jourAffiche } from "@/lib/date-affichee";
import { useState, useEffect, useRef } from "react";
import { lecturesAffichees } from "./campagne-lectures";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { tenterUneFois } from "@/lib/one-shot-guard";
import { useTranslation } from "react-i18next";
import { Link, useSearch } from "wouter";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import GeneratingOverlay from "@/components/GeneratingOverlay";
import RepenserCampagneDialog from "@/components/repenser-campagne-dialog";
import BudgetProduction from "@/components/campagnes/BudgetProduction";
import TempsCampagne from "@/components/parcours/TempsCampagne";
import { campagneDemandee } from "@/lib/campagne-demandee";
import { campagneRepensable } from "@/lib/repenser-campagne";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  type ApercuRejet,
  type ResultatRejet,
  construireTexteConfirmation,
  construireMessageSucces,
  texteAvertissementRaisonVide,
  doitReinitialiserRaisonRejet,
  messageEchecRejet,
  messageEchecApercu,
  LIBELLE_BOUTON_REJETER,
  TITRE_DIALOGUE_REJET,
  LABEL_CHAMP_RAISON,
  PLACEHOLDER_CHAMP_RAISON,
  LIBELLE_ANNULER,
  LIBELLE_CONFIRMER_REJET,
  LIBELLE_REJET_EN_COURS,
  TITRE_REJET_REUSSI,
  TITRE_REJET_ECHEC,
  TITRE_APERCU_ECHEC,
} from "./campaigns-rejet";
import {
 Rocket, Plus, Loader2, CheckCircle2, Pause, Trash2, Edit2, X,
 Clock, Zap, Brain, Users, Settings, Lightbulb, Target,
 ChevronUp, ChevronDown, AlertTriangle, CalendarDays, RotateCcw, ArrowRight, RefreshCw, MoreHorizontal,
 ChevronLeft,
} from "lucide-react";
import {
 DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Project, Task } from "@shared/schema";
import { formatLocalDate } from "@/lib/dateUtils";
import { useAutoRebalance } from "@/hooks/use-auto-rebalance";

interface CampaignPhase {
 number: number;
 name: string;
 duration: string;
 objective: string;
 keyActions: string[];
 successSignal: string;
}

interface ChannelConfig {
 platform: string;
 role: string;
 frequency: string;
 contentFormat: string[];
 tone: string;
}

interface ContentPiece {
 phase: number;
 week: string;
 platform: string;
 format: string;
 angle: string;
 pillar: string;
 goal: string;
 copyDirections: string;
 temps?: string;
 suite?: string;
}

interface MessagingFramework {
 coreMessage: string;
 proofPoints: string[];
 primaryCTA: string;
 secondaryCTA: string;
 toneKeywords: string[];
 thingsToAvoid: string[];
}

interface CampaignKPI {
 metric: string;
 target: string;
 howToMeasure: string;
 phase: number;
}

interface Campaign {
 id: number;
 userId: string;
 projectId: number | null;
 name: string;
 objective: string;
 coreMessage: string | null;
 targetAudience: string | null;
 duration: string | null;
 status: string | null;
 tasksGenerated: boolean | null;
 generatedTasks: GeneratedTask[] | null;
 insights: string[] | null;
 campaignType: string | null;
 phases: CampaignPhase[] | null;
 messagingFramework: MessagingFramework | null;
 channels: ChannelConfig[] | null;
 contentPlan: ContentPiece[] | null;
 kpis: CampaignKPI[] | null;
 audienceSegment: string | null;
 pauseNote: string | null;
 lectures?: unknown;
 reviewContentQuality: number | null;
 reviewAudienceResponse: number | null;
 reviewTaskExecution: number | null;
 reviewedAt: string | null;
 startDate: string | null;
 endDate: string | null;
 createdAt: string | null;
 updatedAt: string | null;
}

interface GeneratedTask {
 title: string;
 description: string;
 type: string;
 category: string;
 priority: number;
 estimatedDuration: number;
 taskEnergyType: string;
 phase?: number;
}

interface GenerateResponse {
 campaign: Campaign;
 generated: {
 name: string;
 campaignType: string;
 coreMessage: string;
 targetAudience: string;
 audienceSegment: string;
 insights: string[];
 messagingFramework: MessagingFramework;
 phases: CampaignPhase[];
 channels: ChannelConfig[];
 contentPlan: ContentPiece[];
 kpis: CampaignKPI[];
 tasks: GeneratedTask[];
 };
}

/** Juste ce dont l'étape zéro a besoin de GET /api/campaigns/articulation. */
interface ArticulationCampagne {
 id: number;
 marque: string;
 name: string;
 objective: string;
 coreMessage: string | null;
 angles: string[];
}

interface Articulation {
 sens: "nourrit" | "estNourriePar";
 campagne: ArticulationCampagne;
}

type RightPanelState = "empty" | "creating" | "generated" | "detail";

/** Le message dit l'état réel du calendrier (posts à venir), pas seulement ce que ce clic a créé. */
function etatCampagne(t: (k: string, o?: any) => string, postsAVenir: number | undefined, parSemaine: boolean | undefined): string {
  if (postsAVenir === undefined) return "";
  return [t('campaigns.etatCalendrier', { posts: postsAVenir }), parSemaine ? t('campaigns.etatParSemaine') : ""].filter(Boolean).join(" ");
}

const STATUS_BADGES: Record<string, { variant: "outline" | "default" | "secondary" | "destructive"; labelKey: string }> = {
 draft: { variant: "outline", labelKey: "campaigns.draft" },
 active: { variant: "default", labelKey: "campaigns.active" },
 completed: { variant: "secondary", labelKey: "campaigns.completed" },
 paused: { variant: "outline", labelKey: "campaigns.paused" },
 remplacee: { variant: "secondary", labelKey: "campaigns.remplacee" },
};

const TYPE_COLORS: Record<string, string> = {
 content: "bg-[rgb(var(--ton-rose-rgb)/0.20)] text-[color:var(--mauve-texte)]",
 outreach: "bg-[rgb(var(--ton-bleu-rgb)/0.20)] text-[color:var(--salvia-texte)]",
 admin: "bg-naya-olive-10 text-naya-olive-70",
 planning: "bg-[rgb(var(--ton-jaune-rgb)/0.20)] text-[color:var(--sulphur-texte)]",
};

const ENERGY_ICONS: Record<string, typeof Brain> = {
 deep_work: Brain,
 creative: Lightbulb,
 admin: Settings,
 social: Users,
 execution: Zap,
};

const INSIGHT_COLORS = ["bg-[color:var(--serie-b)]", "bg-naya-mauve", "bg-[color:var(--serie-d)]", "bg-naya-olive"];

const DURATION_OPTIONS = [
 { value: "1_week", labelKey: "campaigns.duration1Week" },
 { value: "2_weeks", labelKey: "campaigns.duration2Weeks" },
 { value: "3_weeks", labelKey: "campaigns.duration3Weeks" },
 { value: "1_month", labelKey: "campaigns.duration1Month" },
 { value: "2_months", labelKey: "campaigns.duration2Months" },
 { value: "3_months", labelKey: "campaigns.duration3Months" },
 { value: "6_months", labelKey: "campaigns.duration6Months" },
 { value: "12_months", labelKey: "campaigns.duration12Months" },
];

/** « 2026-10-08 » → « 8 oct. 2026 » (ou « Oct 8, 2026 ») ; valeur brute si illisible. */
function formaterDateCampagne(iso: string, langue: string): string {
 const d = new Date(`${iso}T12:00:00`);
 if (Number.isNaN(d.getTime())) return iso;
 return new Intl.DateTimeFormat(langue || "fr", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

const UNDER_3_MONTHS = new Set(["1_week", "2_weeks", "3_weeks", "1_month", "2_months"]);
const UNDER_2_MONTHS = new Set(["1_week", "2_weeks", "3_weeks", "1_month"]);

/** Clé de traduction de l'avertissement, ou null. */
function getDurationWarning(objective: string, duration: string): string | null {
 const objLower = objective.toLowerCase();
 if (objLower.includes("authority") && UNDER_3_MONTHS.has(duration)) {
 return "campaigns.dureeCourteAutorite";
 }
 if (objLower.includes("lead gen") && UNDER_2_MONTHS.has(duration)) {
 return "campaigns.dureeCourteProspects";
 }
 return null;
}

function CollapsibleSection({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
 const [open, setOpen] = useState(defaultOpen);
 return (
 <div>
 <button onClick={() => setOpen(!open)} className="flex items-center gap-2 w-full text-left mb-2">
 <p className="text-[10px] text-naya-olive-35 flex-1">{title}</p>
 {open ? <ChevronUp className="h-3 w-3 text-naya-olive-35" /> : <ChevronDown className="h-3 w-3 text-naya-olive-35" />}
 </button>
 {open && children}
 </div>
 );
}

function LecturesCampagne({ lectures }: { lectures: unknown }) {
 const { t, i18n } = useTranslation();
 const liste = lecturesAffichees(lectures);
 if (liste.length === 0) return null;
 const date = (j: string) => new Intl.DateTimeFormat(i18n.language === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(j + "T00:00:00Z"));
 return (
 <CollapsibleSection title={t('campaigns.lectures.titre')}>
 <div className="space-y-3" data-testid="lectures-campagne">
 {liste.map((l) => (
 <Card key={l.lundi}>
 <CardContent className="p-3 space-y-1.5">
 <div className="flex flex-wrap items-baseline justify-between gap-x-2">
 <span className="text-sm text-foreground">{t('campaigns.lectures.semaine', { date: date(l.lundi) })}</span>
 <span className="text-[10px] text-naya-olive-35">{t('campaigns.lectures.postsLus', { count: l.postsLus })}</span>
 </div>
 {l.sansRecul ? (
 <p className="text-xs text-naya-olive-70">{t('campaigns.lectures.sansRecul')}</p>
 ) : (
 <>
 {l.texte && <p className="text-xs text-naya-olive-70 break-words">{l.texte}</p>}
 {l.changements.length === 0 ? (
 <p className="text-xs text-naya-olive-55">{t('campaigns.lectures.aucunChangement')}</p>
 ) : (
 <ul className="space-y-1">
 {l.changements.map((c, i) => (
 <li key={i} className="text-xs text-naya-olive-55 break-words">
 <span className="text-foreground">{t(`campaigns.lectures.${c.decision}`)} · {c.angle}</span>
 <span className="block">{c.pourquoi}</span>
 </li>
 ))}
 </ul>
 )}
 </>
 )}
 {l.metricool !== "ok" && (
 <p className="text-[10px] text-naya-olive-35">{t(l.metricool === "illisible" ? 'campaigns.lectures.metricoolIllisible' : 'campaigns.lectures.metricoolNonConnecte')}</p>
 )}
 </CardContent>
 </Card>
 ))}
 </div>
 </CollapsibleSection>
 );
}

function CampaignArchitectureSections({ campaign }: { campaign: Campaign }) {
 const { t } = useTranslation();
 return (
 <>
 <LecturesCampagne lectures={campaign.lectures} />
 {campaign.phases && (campaign.phases as CampaignPhase[]).length > 0 && (
 <CollapsibleSection title={`${t('campaigns.phases')} (${(campaign.phases as CampaignPhase[]).length})`}>
 <div className="space-y-3">
 {(campaign.phases as CampaignPhase[]).map((phase, i) => (
 <Card key={i} className=" ">
 <CardContent className="p-3">
 <div className="flex items-center justify-between mb-1">
 <span className="text-sm text-foreground">
 {t('campaigns.phase')} {phase.number}: {phase.name}
 </span>
 <span className="text-[10px] text-naya-olive-35 ">{phase.duration}</span>
 </div>
 <p className="text-xs text-naya-olive-70 mb-2">{phase.objective}</p>
 {phase.keyActions && phase.keyActions.length > 0 && (
 <ul className="space-y-1 mb-2">
 {phase.keyActions.map((action, j) => (
 <li key={j} className="text-xs text-naya-olive-55 flex items-start gap-1.5">
 <span className="text-naya-olive-18 mt-0.5">•</span>
 {action}
 </li>
 ))}
 </ul>
 )}
 <div className="flex items-center gap-1.5 text-[10px] text-naya-olive ">
 <CheckCircle2 className="h-3 w-3" />
 <span>{phase.successSignal}</span>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 </CollapsibleSection>
 )}

 {campaign.messagingFramework && (
 <CollapsibleSection title={t('campaigns.messagingFramework')}>
 {(() => {
 const mf = campaign.messagingFramework as MessagingFramework;
 return (
 <Card className=" ">
 <CardContent className="p-3 space-y-3">
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.coreMessage')}</p>
 <p className="text-sm text-naya-olive-70 ">{mf.coreMessage}</p>
 </div>
 {mf.proofPoints && mf.proofPoints.length > 0 && (
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.proofPoints')}</p>
 <ul className="space-y-0.5">
 {mf.proofPoints.map((pp, i) => (
 <li key={i} className="text-xs text-naya-olive-70 flex items-start gap-1.5">
 <span className="text-naya-olive-18 mt-0.5">•</span>{pp}
 </li>
 ))}
 </ul>
 </div>
 )}
 <div className="grid grid-cols-2 gap-3">
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.primaryCTA')}</p>
 <p className="text-xs text-naya-olive-70">{mf.primaryCTA}</p>
 </div>
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.secondaryCTA')}</p>
 <p className="text-xs text-naya-olive-70">{mf.secondaryCTA}</p>
 </div>
 </div>
 {mf.toneKeywords && mf.toneKeywords.length > 0 && (
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.tone')}</p>
 <div className="flex flex-wrap gap-1">
 {mf.toneKeywords.map((kw, i) => (
 <span key={i} className="px-2 py-0.5 rounded-full bg-naya-olive-06 text-[color:var(--salvia-texte)] text-[10px]">{kw}</span>
 ))}
 </div>
 </div>
 )}
 {mf.thingsToAvoid && mf.thingsToAvoid.length > 0 && (
 <div>
 <p className="text-[10px] text-naya-olive-35 mb-0.5">{t('campaigns.avoid')}</p>
 <div className="flex flex-wrap gap-1">
 {mf.thingsToAvoid.map((item, i) => (
 <span key={i} className="px-2 py-0.5 rounded-full bg-[rgb(var(--ton-rose-rgb)/0.12)] text-[color:var(--mauve-texte)] text-[10px]">{item}</span>
 ))}
 </div>
 </div>
 )}
 </CardContent>
 </Card>
 );
 })()}
 </CollapsibleSection>
 )}

 {campaign.channels && (campaign.channels as ChannelConfig[]).length > 0 && (
 <CollapsibleSection title={t('campaigns.channelStrategy')}>
 <div className="grid grid-cols-2 gap-2">
 {(campaign.channels as ChannelConfig[]).map((ch, i) => (
 <div key={i} className="border border-naya-olive-18 rounded-lg p-3">
 <div className="flex items-center justify-between mb-1">
 <span className="text-xs text-foreground capitalize">{ch.platform}</span>
 <span className={`text-[10px] px-1.5 py-0.5 rounded ${ch.role === 'Primary' ? 'bg-primary/10 text-primary' : 'bg-naya-olive-10 text-naya-cream0'}`}>{ch.role}</span>
 </div>
 <p className="text-[10px] text-naya-olive-55">{ch.frequency} · {ch.contentFormat?.join(', ')}</p>
 {ch.tone && <p className="text-[10px] text-naya-olive-35 mt-1 italic">{ch.tone}</p>}
 </div>
 ))}
 </div>
 </CollapsibleSection>
 )}

 {campaign.contentPlan && (campaign.contentPlan as ContentPiece[]).length > 0 && (
 <CollapsibleSection title={t('campaigns.contentPlan')} defaultOpen={false}>
 {(() => {
 const pieces = campaign.contentPlan as ContentPiece[];
 const byPhase = pieces.reduce((acc, p) => {
 const key = p.phase || 1;
 (acc[key] = acc[key] || []).push(p);
 return acc;
 }, {} as Record<number, ContentPiece[]>);
 return (
 <div className="space-y-3">
 {Object.entries(byPhase).sort(([a], [b]) => Number(a) - Number(b)).map(([phaseNum, items]) => (
 <div key={phaseNum}>
 <p className="text-[10px] text-naya-olive-55 mb-1">{t('campaigns.phase')} {phaseNum}</p>
 <div className="space-y-1.5">
 {items.map((cp, j) => (
 <div key={j} className="border border-naya-olive-10 rounded-lg p-2.5 bg-white ">
 <div className="flex items-center gap-2 mb-1">
 <span className="text-[10px] px-1.5 py-0.5 rounded bg-naya-olive-10 text-naya-olive-55">{cp.week}</span>
 <span className="text-[10px] text-naya-olive-35 capitalize">{cp.platform}</span>
 <span className="text-[10px] text-naya-olive-35">·</span>
 <span className="text-[10px] text-naya-olive-35 capitalize">{cp.format}</span>
 </div>
 <p className="text-xs text-naya-olive-70 ">{cp.angle}</p>
 {cp.copyDirections && <p className="text-[10px] text-naya-olive-55 mt-1 italic">{cp.copyDirections}</p>}
 {(cp.temps || cp.suite) && (
 <p className="mt-1.5 text-[13px] leading-snug text-foreground">
 {cp.temps && <span className="font-semibold">{t(`parcours.temps.${cp.temps}.titre`)}</span>}
 {cp.temps && cp.suite && " · "}
 {cp.suite && t("parcours.temps.apres", { suite: cp.suite })}
 </p>
 )}
 </div>
 ))}
 </div>
 </div>
 ))}
 </div>
 );
 })()}
 </CollapsibleSection>
 )}

 {campaign.kpis && (campaign.kpis as CampaignKPI[]).length > 0 && (
 <CollapsibleSection title={t('campaigns.kpis')} defaultOpen={false}>
 {(() => {
 const kpis = campaign.kpis as CampaignKPI[];
 const byPhase = kpis.reduce((acc, k) => {
 const key = k.phase || 1;
 (acc[key] = acc[key] || []).push(k);
 return acc;
 }, {} as Record<number, CampaignKPI[]>);
 return (
 <div className="space-y-3">
 {Object.entries(byPhase).sort(([a], [b]) => Number(a) - Number(b)).map(([phaseNum, items]) => (
 <div key={phaseNum}>
 <p className="text-[10px] text-naya-olive-55 mb-1">{t('campaigns.phase')} {phaseNum}</p>
 <div className="border border-naya-olive-18 rounded-lg overflow-hidden">
 <div className="grid grid-cols-3 gap-0 bg-naya-olive-06 px-3 py-1.5 text-[10px] text-naya-olive-55">
 <span>{t('campaigns.metric')}</span>
 <span>{t('campaigns.target')}</span>
 <span>{t('campaigns.howToMeasure')}</span>
 </div>
 {items.map((kpi, i) => (
 <div key={i} className="grid grid-cols-3 gap-0 px-3 py-2 border-t border-naya-olive-10 text-xs">
 <span className="text-naya-olive-70">{kpi.metric}</span>
 <span className="text-naya-olive-70">{kpi.target}</span>
 <span className="text-naya-cream0 ">{kpi.howToMeasure}</span>
 </div>
 ))}
 </div>
 </div>
 ))}
 </div>
 );
 })()}
 </CollapsibleSection>
 )}
 </>
 );
}

function TasksByPhase({ tasks, editingTaskIdx, editTaskTitle, setEditingTaskIdx, setEditTaskTitle, handleSaveTaskTitle }: {
 tasks: GeneratedTask[];
 editingTaskIdx: number | null;
 editTaskTitle: string;
 setEditingTaskIdx: (idx: number | null) => void;
 setEditTaskTitle: (v: string) => void;
 handleSaveTaskTitle: (idx: number) => void;
}) {
 const { t: translate } = useTranslation();
 const hasPhases = tasks.some(t => t.phase !== undefined);
 const grouped = hasPhases
 ? tasks.reduce((acc, t, i) => {
 const key = t.phase || 0;
 (acc[key] = acc[key] || []).push({ task: t, originalIdx: i });
 return acc;
 }, {} as Record<number, Array<{ task: GeneratedTask; originalIdx: number }>>)
 : { 0: tasks.map((t, i) => ({ task: t, originalIdx: i })) };

 return (
 <div className="space-y-3">
 {Object.entries(grouped).sort(([a], [b]) => Number(a) - Number(b)).map(([phaseNum, items]) => (
 <div key={phaseNum}>
 {hasPhases && Number(phaseNum) > 0 && (
 <p className="text-[10px] text-naya-olive-55 mb-1.5">{translate('campaigns.phase')} {phaseNum}</p>
 )}
 {items.map(({ task: t, originalIdx: i }) => {
 const EnergyIcon = ENERGY_ICONS[t.taskEnergyType] || Zap;
 return (
 <Card key={i} className=" ">
 <CardContent className="p-3">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0 flex-1">
 {editingTaskIdx === i ? (
 <div className="flex items-center gap-1">
 <input
 value={editTaskTitle}
 onChange={(e) => setEditTaskTitle(e.target.value)}
 className="text-sm bg-transparent border-b border-primary outline-none flex-1 text-foreground"
 autoFocus
 onKeyDown={(e) => e.key === "Enter" && handleSaveTaskTitle(i)}
 />
 <button onClick={() => handleSaveTaskTitle(i)} className="text-primary"><CheckCircle2 className="h-3.5 w-3.5" /></button>
 <button onClick={() => setEditingTaskIdx(null)} className="text-naya-olive-35"><X className="h-3.5 w-3.5" /></button>
 </div>
 ) : (
 <div className="flex items-center gap-1 group/task">
 <p className="text-sm text-foreground">{t.title}</p>
 <button onClick={() => { setEditingTaskIdx(i); setEditTaskTitle(t.title); }} className="opacity-0 group-hover/task:opacity-100 transition-opacity">
 <Edit2 className="h-3 w-3 text-naya-olive-35" />
 </button>
 </div>
 )}
 <p className="text-xs text-naya-olive-55 mt-0.5">{t.description}</p>
 </div>
 <div className="flex items-center gap-1 flex-shrink-0">
 {t.priority === 1 && <div className="w-2 h-2 rounded-full bg-naya-mauve" />}
 {t.priority === 2 && <div className="w-2 h-2 rounded-full bg-naya-sulphur" />}
 {t.priority === 3 && <div className="w-2 h-2 rounded-full bg-naya-olive" />}
 </div>
 </div>
 <div className="flex items-center gap-2 mt-2">
 <Badge variant="outline" className={`text-[10px] ${TYPE_COLORS[t.type] || "bg-naya-olive-10 text-naya-olive-70"}`}>
 {t.type}
 </Badge>
 <span className="flex items-center gap-0.5 text-[10px] text-naya-olive-35 ">
 <EnergyIcon className="h-3 w-3" />
 {t.taskEnergyType.replace("_", " ")}
 </span>
 <span className="flex items-center gap-0.5 text-[10px] text-naya-olive-35 ">
 <Clock className="h-3 w-3" />
 {t.estimatedDuration}m
 </span>
 </div>
 </CardContent>
 </Card>
 );
 })}
 </div>
 ))}
 </div>
 );
}

function DetailTasksByPhase({ campaignTasks, generatedTasks }: { campaignTasks: Task[]; generatedTasks: GeneratedTask[] | null }) {
 const { t } = useTranslation();
 const phaseMap = new Map<string, number>();
 if (generatedTasks) {
 for (const gt of generatedTasks) {
 if (gt.phase) phaseMap.set(gt.title, gt.phase);
 }
 }

 const hasPhases = generatedTasks?.some(t => t.phase !== undefined) ?? false;

 const grouped = hasPhases
 ? campaignTasks.reduce((acc, t) => {
 const phase = phaseMap.get(t.title) || 0;
 (acc[phase] = acc[phase] || []).push(t);
 return acc;
 }, {} as Record<number, Task[]>)
 : { 0: campaignTasks };

 return (
 <div className="space-y-3">
 {Object.entries(grouped).sort(([a], [b]) => Number(a) - Number(b)).map(([phaseNum, items]) => (
 <div key={phaseNum}>
 {hasPhases && Number(phaseNum) > 0 && (
 <p className="text-[10px] text-naya-olive-55 mb-1.5">{t('campaigns.phase')} {phaseNum}</p>
 )}
 {hasPhases && Number(phaseNum) === 0 && items.length > 0 && (
 <p className="text-[10px] text-naya-olive-55 mb-1.5">{t('campaigns.other')}</p>
 )}
 <div className="space-y-2">
 {items.map((t) => {
 const taskLink = t.scheduledDate
 ? `/planning?date=${t.scheduledDate}&taskId=${t.id}`
 : null;

 const cardContent = (
 <>
 {t.completed ? (
 <CheckCircle2 className="h-4 w-4 text-naya-olive-55 flex-shrink-0" />
 ) : (
 <div className="w-4 h-4 rounded-full border-2 border-naya-olive-18 flex-shrink-0" />
 )}
 <div className="min-w-0 flex-1">
 <p className={`text-sm ${t.completed ? "line-through text-naya-olive-35 " : "text-foreground"}`}>
 {t.title}
 </p>
 {t.description && (
 <p className="text-xs text-naya-olive-55 mt-0.5 line-clamp-1">{t.description}</p>
 )}
 {t.scheduledDate && (
 <p className="text-[10px] text-naya-olive-35 mt-0.5">
 {new Date(t.scheduledDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
 {t.scheduledTime && ` · ${t.scheduledTime}`}
 </p>
 )}
 </div>
 <div className="flex items-center gap-2 flex-shrink-0">
 <Badge variant="outline" className={`text-[10px] ${TYPE_COLORS[t.type] || ""}`}>
 {t.type}
 </Badge>
 {t.estimatedDuration && (
 <span className="flex items-center gap-0.5 text-[10px] text-naya-olive-35">
 <Clock className="h-3 w-3" />
 {t.estimatedDuration}m
 </span>
 )}
 {taskLink && !t.completed && (
 <ArrowRight className="h-3.5 w-3.5 text-naya-olive-18 group-hover:text-naya-salvia transition-colors" />
 )}
 </div>
 </>
 );

 return taskLink && !t.completed ? (
 <Link
 key={t.id}
 href={taskLink}
 className={`flex items-center gap-3 p-3 rounded-lg border group cursor-pointer transition-colors
 bg-white border-naya-olive-18
 hover:border-naya-olive-18 hover:bg-[color:var(--voile-fort-30)]`}
 >
 {cardContent}
 </Link>
 ) : (
 <div
 key={t.id}
 className={`flex items-center gap-3 p-3 rounded-lg border ${
 t.completed
 ? "bg-naya-olive-06 border-naya-olive-18 "
 : "bg-white border-naya-olive-18"
 }`}
 >
 {cardContent}
 </div>
 );
 })}
 </div>
 </div>
 ))}
 </div>
 );
}

interface CampaignsProps {
 onSearchClick?: () => void;
}

export default function Campaigns({ onSearchClick }: CampaignsProps) {
 const { t, i18n } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const { triggerAutoRebalance } = useAutoRebalance();

 const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects?limit=200"] });
 const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
 const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);
 const [panelState, setPanelState] = useState<RightPanelState>("empty");

 const [objective, setObjective] = useState("");
 const [duration, setDuration] = useState("3_months");
 const [weekContext, setWeekContext] = useState("");
 const [showContext, setShowContext] = useState(false);
 const [showPauseDialog, setShowPauseDialog] = useState(false);
 const [pauseNoteInput, setPauseNoteInput] = useState("");
 const [resumeNoteInput, setResumeNoteInput] = useState("");
 const [startDate, setStartDate] = useState<string>(() => formatLocalDate(new Date()));

 const [editingName, setEditingName] = useState(false);
 const [draftName, setDraftName] = useState("");
 const [editingTaskIdx, setEditingTaskIdx] = useState<number | null>(null);
 const [editTaskTitle, setEditTaskTitle] = useState("");
 const [reviewContentQuality, setReviewContentQuality] = useState(0);
 const [reviewAudienceResponse, setReviewAudienceResponse] = useState(0);
 const [reviewTaskExecution, setReviewTaskExecution] = useState(0);
 const [reviewSubmitted, setReviewSubmitted] = useState<number | null>(null);
 // Étape courante de la génération de campagne (pilote l'overlay de progression).
 const [genStep, setGenStep] = useState<'strategy' | 'content' | 'tasks' | null>(null);
 // Étape zéro de l'articulation entre marques liées : Naya propose, l'utilisatrice
 // tranche. Aucune des deux options n'est présélectionnée — voir le bloc d'affichage
 // plus bas pour la raison (présélectionner reviendrait à imposer un choix).
 const [articulationChoisie, setArticulationChoisie] = useState<Articulation | null>(null);
 const [choixIndependante, setChoixIndependante] = useState(false);

 useEffect(() => {
 if (projects.length > 0 && selectedProjectId === null) {
 const primary = projects.find((p) => p.isPrimary) || projects[0];
 setSelectedProjectId(primary.id);
 }
 }, [projects, selectedProjectId]);

 const selectedProject = projects.find((p) => p.id === selectedProjectId);

 useEffect(() => {
 setSelectedCampaignId(null);
 setPanelState("empty");
 setArticulationChoisie(null);
 setChoixIndependante(false);
 }, [selectedProjectId]);

 // Étape zéro de la génération : ce avec quoi cette marque pourrait s'articuler.
 // throwOnError: false — écart volontaire à la règle globale imposée par
 // client/src/lib/queryClient.ts (throwOnError: (error) => !is401(error)) : l'unique
 // ErrorBoundary du routeur (App.tsx) ferait sinon basculer TOUTE l'application sur
 // l'écran d'erreur plein écran pour la panne d'un seul endpoint secondaire de cet écran.
 // Sur échec comme sur liste réellement vide, `articulations` retombe sur [] : l'écran
 // n'affiche alors rien de plus — jamais une affirmation sur la foi d'une panne.
 const { data: articulationData } = useQuery<{ articulations: Articulation[] }>({
 queryKey: ["/api/campaigns/articulation", selectedProjectId],
 queryFn: () => fetchJson(`/api/campaigns/articulation?projectId=${selectedProjectId}`),
 enabled: !!selectedProjectId,
 throwOnError: false,
 });
 const articulations = articulationData?.articulations ?? [];

 const { data: campaignList = [], isLoading: campaignsLoading, isFetching: campaignsFetching } = useQuery<Campaign[]>({
 queryKey: ["/api/campaigns", selectedProjectId],
 queryFn: async () => {
 const url = selectedProjectId
 ? `/api/campaigns?projectId=${selectedProjectId}`
 : "/api/campaigns";
 return fetchJson<Campaign[]>(url);
 },
 enabled: !!selectedProjectId,
 });

 const todayStr = formatLocalDate(new Date());
 const pendingReviewCampaign = campaignList.find(
 (c) => c.status === "completed" && !c.reviewedAt && c.endDate && c.endDate < todayStr
 );

 useEffect(() => {
 if (!selectedCampaignId && pendingReviewCampaign) {
 setSelectedCampaignId(pendingReviewCampaign.id);
 setPanelState("detail");
 }
 }, [campaignList, selectedCampaignId, pendingReviewCampaign]);

 // Un lien peut demander un projet et une campagne (?projet=…&campagne=…) : l'Atelier, la Semaine et
 // « Naya voit venir » y mènent. La demande sert une fois, les clics suivants restent à l'utilisatrice.
 const recherche = useSearch();
 const [demande, setDemande] = useState(() => campagneDemandee(recherche));
 useEffect(() => { setDemande(campagneDemandee(recherche)); }, [recherche]);
 useEffect(() => {
 if (!demande || projects.length === 0) return;
 if (demande.projet !== selectedProjectId) {
 if (projects.some((p) => p.id === demande.projet)) setSelectedProjectId(demande.projet);
 else setDemande(null);
 return;
 }
 const c = campaignList.find((x) => x.id === demande.campagne);
 if (!c && demande.campagne != null && campaignsFetching) return;
 if (c) handleSelectCampaign(c);
 setDemande(null);
 }, [demande, projects, selectedProjectId, campaignList, campaignsFetching]);

 const selectedCampaign = campaignList.find((c) => c.id === selectedCampaignId);

 const { data: campaignTasks = [] } = useQuery<Task[]>({
 queryKey: ["/api/tasks", "campaign", selectedCampaignId],
 queryFn: async () => {
 if (!selectedCampaignId) return [];
 return fetchJson<Task[]>(`/api/tasks?campaignId=${selectedCampaignId}`);
 },
 enabled: !!selectedCampaignId && (selectedCampaign?.status === "active" || selectedCampaign?.status === "completed"),
 });

 const generateMutation = useMutation<GenerateResponse>({
 // Génération EN 3 ÉTAPES SÉQUENTIELLES — chaque appel est court et borné en tokens
 // (pas de troncature, pas de timeout à 3 min). L'overlay suit la progression via genStep.
 mutationFn: async () => {
 const base = {
 objective, duration, projectId: selectedProjectId,
 weekContext: weekContext || undefined,
 // On n'envoie QUE l'identifiant : le serveur relit l'articulation et vérifie
 // qu'elle est bien proposable pour cette marque. Envoyer le bloc lui-même
 // permettrait d'injecter du texte arbitraire dans le prompt.
 articulationCampaignId: articulationChoisie?.campagne.id,
 articulationIndependante: choixIndependante === true,
 };
 // Timeout PAR APPEL (pas cumulé) : chaque apiRequest crée son propre AbortController + timer
 // (queryClient.ts:25-26), démarré à son lancement et nettoyé en finally. Les 3 étapes ont donc
 // chacune 4 min pleines indépendamment. Mesuré ~50-65 s/étape ; 4 min = large marge prod.
 const STEP_TIMEOUT = 240000; // 4 min par étape

 setGenStep('strategy');
 const s = await apiRequest("POST", "/api/campaigns/generate/strategy", base, { timeoutMs: STEP_TIMEOUT });
 const { strategy } = await s.json();

 setGenStep('content');
 const c = await apiRequest("POST", "/api/campaigns/generate/content", { ...base, strategy }, { timeoutMs: STEP_TIMEOUT });
 const { contentPlan } = await c.json();

 setGenStep('tasks');
 const t = await apiRequest("POST", "/api/campaigns/generate/tasks", { ...base, startDate, strategy, contentPlan }, { timeoutMs: STEP_TIMEOUT });
 return t.json() as Promise<GenerateResponse>;
 },
 onSuccess: (data) => {
 setSelectedCampaignId(data.campaign.id);
 setDraftName(data.campaign.name);
 setPanelState("generated");
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 },
 onError: (err: any) => {
 const timedOut = err?.name === "AbortError";
 const stepLabel = genStep === 'strategy' ? "la stratégie" : genStep === 'content' ? "le plan de contenu" : "les tâches";
 toast({
 title: timedOut
 ? `L'étape « ${stepLabel} » a dépassé le délai. Réessaie dans un moment.`
 : t('campaigns.failedToGenerate'),
 variant: "destructive",
 });
 },
 onSettled: () => setGenStep(null),
 });

 const launchMutation = useMutation({
 mutationFn: async (campaignId: number) => {
 const res = await apiRequest("POST", `/api/campaigns/${campaignId}/launch`, {
 startDate: selectedCampaign?.startDate || undefined,
 });
 return res.json();
 },
 onSuccess: (data: { campaign: Campaign; tasksCreated: number; contentCreated: number; remplacees?: Array<{ id: number; name: string }>; postsRetires?: number; postsAVenir?: number; parSemaine?: boolean }) => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
 queryClient.invalidateQueries({ queryKey: ["/api/content"] });
 setPanelState("detail");
 toast({
 title: t('campaigns.campaignDeployed'),
 description: data.postsAVenir === undefined
 ? t('campaigns.campaignDeployedDescription', { tasksCreated: data.tasksCreated, contentCreated: data.contentCreated })
 : `${t('campaigns.deployedEtat', { tasks: data.tasksCreated })} ${etatCampagne(t, data.postsAVenir, data.parSemaine)}`,
 });
 if (data.remplacees?.length) {
 toast({ title: t('campaigns.campaignReplaced', { noms: data.remplacees.map((c) => c.name).join(", "), posts: data.postsRetires ?? 0 }) });
 }
 triggerAutoRebalance();
 },
 onError: () => toast({ title: t('campaigns.failedToLaunch'), variant: "destructive" }),
 });

 const updateMutation = useMutation({
 mutationFn: async ({ id, data }: { id: number; data: Partial<Campaign> }) => {
 const res = await apiRequest("PATCH", `/api/campaigns/${id}`, data);
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 },
 });

 const reviewMutation = useMutation({
 mutationFn: async ({ id, contentQuality, audienceResponse, taskExecution }: { id: number; contentQuality: number; audienceResponse: number; taskExecution: number }) => {
 const res = await apiRequest("PATCH", `/api/campaigns/${id}/review`, { contentQuality, audienceResponse, taskExecution });
 return res.json();
 },
 onSuccess: (_data, vars) => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 setReviewContentQuality(0);
 setReviewAudienceResponse(0);
 setReviewTaskExecution(0);
 setReviewSubmitted(vars.id);
 setTimeout(() => setReviewSubmitted(null), 4000);
 },
 onError: () => toast({ title: t('campaigns.failedToSaveReview'), variant: "destructive" }),
 });

 // ─── Rejet d'une campagne (chantier « rejeter une campagne ») ─────────────────────
 // Disponible depuis TOUT état de la campagne (brouillon généré ou déjà lancée) —
 // remplace l'ancien `deleteMutation`/`handleDiscard`, qui ne faisait qu'un DELETE brut
 // sans détacher les posts/tâches déjà réels ni apprendre de la raison du rejet.
 const [rejetOuvert, setRejetOuvert] = useState(false);
 const [repenserOuvert, setRepenserOuvert] = useState(false);
 const [raisonRejet, setRaisonRejet] = useState("");
 // Campagne à laquelle `raisonRejet` se rattache — PAS celle juste affichée à l'écran.
 // La raison appartient à la campagne pour laquelle elle a été écrite, jamais à « la
 // dernière campagne ouverte » : sans cette distinction, conserver la raison à travers un
 // échec (correctif du commentaire de `ouvrirRejet`) la laisserait aussi traverser un
 // changement de campagne — elle taperait une raison pour la campagne de Jeanne, annulerait,
 // ouvrirait le rejet de la campagne de l'Agence JMD, et la retrouverait pré-remplie avec
 // la phrase de Jeanne. Si elle ne le remarque pas et confirme, cette phrase devient une
 // préférence PERMANENTE dans la mémoire de la MAUVAISE marque — une corruption silencieuse
 // que rien ne signale jamais, pire que perdre un texte qu'elle devra retaper.
 const [raisonPourCampagneId, setRaisonPourCampagneId] = useState<number | null>(null);
 // Verrou anti-double-clic : une `useRef`, pas un `useState` — voir le commentaire de
 // `tenterUneFois` (@/lib/one-shot-guard). Un double clic sur « Rejeter » enverrait deux
 // requêtes, et la seconde rendrait 404 sur une campagne déjà supprimée par la première.
 const rejetVerrou = useRef(false);

 // Lecture seule de ce que le rejet va faire, affichée AVANT confirmation — c'est le
 // contrat de `GET /api/campaigns/:id/reject-preview` (tâche 4). `throwOnError: false` :
 // un échec ici ne doit jamais faire basculer toute l'application sur l'ErrorBoundary
 // racine pour la panne d'un seul panneau de confirmation (même motif que
 // `BrandLinksPanel.tsx` et `articulationData` plus haut dans ce fichier).
 //
 // `staleTime: 0` — contrairement au défaut global (`staleTime: Infinity`,
 // `client/src/lib/queryClient.ts`) — PAR-DESSUS `enabled`, pas à sa place : cette donnée
 // doit TOUJOURS repartir chercher l'état courant à chaque ouverture du dialogue, jamais
 // resservir ce qui a été vu la dernière fois. Sans ce `staleTime`, la clé
 // `["/api/campaigns", selectedCampaignId, "reject-preview"]` reste writes-once : une
 // campagne ouverte vide (0 post, 0 tâche) puis relancée (posts/tâches créés) rouvrirait
 // sur ce même cache à vie — aucune des invalidations de cette page ne cible cette clé,
 // qui n'est écrite que par `rejectMutation.onSuccess`. Mais `staleTime: 0` seul ne suffit
 // PAS : il relance la requête, il ne cache pas la valeur PÉRIMÉE que `.data` continue de
 // porter pendant que ce nouveau fetch est en vol (`isFetching`). C'est le JSX plus bas
 // (gardé sur `isFetching`, jamais sur `isLoading`) qui ferme cette seconde moitié : il
 // n'affiche NI les anciens chiffres NI le bouton de confirmation tant qu'un fetch — initial
 // ou de fond — est en cours. Les deux moitiés sont nécessaires ensemble ; l'une sans
 // l'autre laisse une fenêtre où l'écran montre un fait qui n'est déjà plus vrai.
 const apercuRejetQuery = useQuery<ApercuRejet>({
 queryKey: ["/api/campaigns", selectedCampaignId, "reject-preview"],
 queryFn: () => fetchJson(`/api/campaigns/${selectedCampaignId}/reject-preview`),
 enabled: rejetOuvert && !!selectedCampaignId,
 staleTime: 0,
 throwOnError: false,
 });

 const rejectMutation = useMutation({
 mutationFn: ({ id, raison }: { id: number; raison: string }) =>
 fetchJson<ResultatRejet>(`/api/campaigns/${id}/reject`, {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ raison }),
 }),
 onSuccess: (resultat, vars) => {
 // Les TROIS ont changé : les campagnes (celle-ci a disparu, une articulée a pu
 // perdre son articulation), le contenu et les tâches (détachés ou supprimés).
 //
 // Les tâches sont faciles à oublier parce qu'elles ne sont pas sur cet écran —
 // elles vivent dans le planning. Sans cette ligne, la confirmation annonce
 // « 3 tâches seront supprimées », le rejet les supprime, et le planning
 // continuerait de les afficher : l'écran montrerait du travail qui n'existe
 // plus, juste après avoir dit qu'il allait disparaître.
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns"] });
 queryClient.invalidateQueries({ queryKey: ["/api/content"] });
 queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
 setRejetOuvert(false);
 setRaisonRejet("");
 setRaisonPourCampagneId(null);
 setSelectedCampaignId(null);
 setPanelState("empty");
 const lignes = construireMessageSucces(resultat, vars.raison.trim() !== "");
 toast({ title: TITRE_REJET_REUSSI, description: lignes.length > 0 ? lignes.join(" ") : undefined });
 },
 // Un 404 ici signifie que la campagne a déjà disparu (cas des deux onglets) : le
 // message vient de `messageEchecRejet`, jamais une invite à réessayer dans ce cas.
 onError: (error: unknown) =>
 toast({ title: TITRE_REJET_ECHEC, description: messageEchecRejet(error), variant: "destructive" }),
 });

 // `raisonRejet` n'est PLUS systématiquement remise à zéro ici : `AlertDialogAction`
 // (Radix) ferme le dialogue au clic AVANT de connaître l'issue de la mutation (fermeture
 // synchrone, `onOpenChange(false)`) — si cette fonction l'effaçait inconditionnellement à
 // l'ouverture, un rejet en échec (500) l'aurait déjà perdue au moment où le prochain clic
 // sur « Rejeter la campagne » rouvre le dialogue, l'obligeant à retaper un texte qu'elle a
 // peut-être mis du temps à formuler. Même précaution que `import-calendrier.tsx:148`
 // (« ne jamais perdre un texte qu'elle vient peut-être de coller »).
 //
 // MAIS la raison appartient à UNE campagne précise — `doitReinitialiserRaisonRejet`
 // (module pur, testé) ne la conserve qu'à la réouverture sur CETTE MÊME campagne (retry
 // après échec) ; dès que `selectedCampaignId` a changé depuis la dernière fois qu'une
 // raison a été écrite, c'est une ouverture fraîche sur une AUTRE campagne — la raison
 // précédente ne doit jamais s'y retrouver pré-remplie, sous peine de devenir, si elle
 // confirme sans la relire, une préférence permanente écrite sur la mauvaise marque. La
 // seule autre remise à zéro reste dans `rejectMutation.onSuccess` : la raison ne
 // disparaît aussi que quand le rejet a RÉUSSI.
 const ouvrirRejet = () => {
 if (doitReinitialiserRaisonRejet(raisonPourCampagneId, selectedCampaignId)) {
 setRaisonRejet("");
 setRaisonPourCampagneId(selectedCampaignId);
 }
 setRejetOuvert(true);
 };

 const confirmerRejet = (evenement: React.MouseEvent) => {
 // `AlertDialogAction` est `DialogClose` : son onClick est
 // `composeEventHandlers(props.onClick, () => onOpenChange(false))`, et
 // `composeEventHandlers` n'execute la fermeture QUE si `preventDefault` n'a pas ete
 // appele (verifie dans @radix-ui/react-dialog 1.1.7 et @radix-ui/primitive).
 //
 // Sans cette ligne, la fenetre disparaissait dans le MEME evenement que le clic :
 // le `disabled={… || rejectMutation.isPending}` du bouton n'etait donc JAMAIS visible,
 // et le rejet s'executait pendant plusieurs secondes — lectures, detachements,
 // suppressions, cascade de prospection, appel reseau pour l'embedding — sans aucun
 // retour a l'ecran. Exactement le defaut signale sur la reinitialisation de compte.
 //
 // On garde donc la main : `onSuccess` ferme (il le faisait deja), et `onError` NE
 // ferme PAS, ce qui laisse la raison intacte pour une nouvelle tentative.
 evenement.preventDefault();
 if (!selectedCampaignId) return;
 // `.catch(() => {})` : `mutateAsync` rejette EN PLUS d'appeler `onError` — sans ce
 // `.catch`, ce rejet non observé logue un avertissement navigateur alors que l'échec
 // est déjà annoncé par le toast d'`onError`. Même motif que `import-calendrier.tsx:140`.
 tenterUneFois(rejetVerrou, () =>
 rejectMutation.mutateAsync({ id: selectedCampaignId, raison: raisonRejet }).catch(() => {}),
 );
 };

 const { data: deCote } = useQuery<{ posts: number; taches: number } | null>({
 queryKey: [`/api/campaigns/${selectedCampaignId}/de-cote`],
 enabled: !!selectedCampaignId && selectedCampaign?.status === "paused",
 });

 // Pause et reprise touchent la planification, le calendrier des posts et les parcours : tout est
 // relu. Pas de rééquilibrage derrière : le reste ne bouge pas, une reprise retombe à sa place.
 const pauseMutation = useMutation({
 mutationFn: async ({ id, note }: { id: number; note: string }) => {
 const res = await apiRequest("POST", `/api/campaigns/${id}/pause`, { pauseNote: note });
 return res.json();
 },
 onSuccess: (data: { campaign: Campaign; tasksRemoved: number; contentRemoved: number }) => {
 queryClient.invalidateQueries();
 setShowPauseDialog(false);
 setPauseNoteInput("");
 toast({ title: t('campaigns.campaignPausedToast'), description: t('campaigns.campaignPausedDescription', { posts: t('campaigns.nPosts', { count: data.contentRemoved }), taches: t('affichage.taches', { count: data.tasksRemoved }) }) });
 },
 onError: () => toast({ title: t('campaigns.failedToPause'), variant: "destructive" }),
 });

 const resumeMutation = useMutation({
 mutationFn: async ({ id, note }: { id: number; note: string }) => {
 if (note.trim()) {
 await apiRequest("PATCH", `/api/campaigns/${id}`, { pauseNote: note.trim() });
 }
 const resumeRes = await apiRequest("POST", `/api/campaigns/${id}/resume`, {});
 return resumeRes.json();
 },
 onSuccess: (data: { campaign: Campaign; tasksCreated: number; postsRevenus: number; aRevalider: number; semaines: number }) => {
 queryClient.invalidateQueries();
 setResumeNoteInput("");
 toast({ title: t('campaigns.campaignResumed'), description: [
 t('campaigns.campaignResumedDescription', { posts: t('campaigns.nPosts', { count: data.postsRevenus }), taches: t('affichage.taches', { count: data.tasksCreated }) }),
 data.semaines > 0 ? t('campaigns.repriseDecalee', { count: data.semaines }) : "",
 data.aRevalider > 0 ? t('campaigns.repriseAValider', { count: data.aRevalider }) : "",
 ].filter(Boolean).join(" ") });
 },
 onError: () => toast({ title: t('campaigns.failedToResume'), variant: "destructive" }),
 });

 const redeployMutation = useMutation({
 mutationFn: async (id: number) => {
 const res = await apiRequest("POST", `/api/campaigns/${id}/redeploy`, {});
 return res.json();
 },
 onSuccess: (data: { campaign: Campaign; tasksCreated: number }) => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
 toast({ title: t('campaigns.campaignRedeployed'), description: t('campaigns.campaignRedeployedDescription', { count: data.tasksCreated }) });
 triggerAutoRebalance();
 },
 onError: () => toast({ title: t('campaigns.failedToRedeploy'), variant: "destructive" }),
 });

 const regenerateContentMutation = useMutation({
 mutationFn: async (id: number) => {
 const res = await apiRequest("POST", `/api/campaigns/${id}/regenerate-content`, {});
 return res.json();
 },
 onSuccess: (data: { gardes: number; contentCreated: number; postsAVenir?: number; parSemaine?: boolean }) => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 queryClient.invalidateQueries({ queryKey: ["/api/content"] });
 toast({ title: t('campaigns.regeneratedTitle'), description: [etatCampagne(t, data.postsAVenir, data.parSemaine), data.gardes ? t('campaigns.postsGardes', { count: data.gardes }) : ""].filter(Boolean).join(" ") });
 },
 onError: () => toast({ title: t('campaigns.regenerateFailed'), variant: "destructive" }),
 });

 // « Déployer dans le calendrier » : un clic = les tâches du plan (redeploy) PUIS ses posts
 // (regenerate-content). Tout post travaillé et toute tâche ajoutée restent en place ; les posts créés
 // ne partent jamais seuls (autoPost false côté serveur).
 const deployerMutation = useMutation({
 mutationFn: async (id: number) => {
 const r1 = await apiRequest("POST", `/api/campaigns/${id}/redeploy`, {});
 const taches = await r1.json() as { tasksCreated: number };
 let posts: number | null = null;
 let parSemaine: boolean | undefined;
 let etatReel = false;
 let gardes = 0;
 try {
 const r2 = await apiRequest("POST", `/api/campaigns/${id}/regenerate-content`, {});
 const r2Json = await r2.json() as { contentCreated: number; gardes?: number; postsAVenir?: number; parSemaine?: boolean };
 posts = r2Json.postsAVenir ?? r2Json.contentCreated;
 parSemaine = r2Json.parSemaine;
 etatReel = r2Json.postsAVenir !== undefined;
 gardes = r2Json.gardes ?? 0;
 } catch { /* plan de contenu absent ou erreur : les tâches restent déployées */ }
 return { taches: taches.tasksCreated, posts, parSemaine, etatReel, gardes };
 },
 onSuccess: (data) => {
 queryClient.invalidateQueries({ queryKey: ["/api/campaigns", selectedProjectId] });
 queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
 queryClient.invalidateQueries({ queryKey: ["/api/content"] });
 toast({
 title: t('campaigns.deployed'),
 description: data.posts === null
 ? t('campaigns.deployedTasksOnly', { tasks: data.taches })
 : data.etatReel
 ? [t('campaigns.deployedEtat', { tasks: data.taches }), etatCampagne(t, data.posts, data.parSemaine), data.gardes ? t('campaigns.postsGardes', { count: data.gardes }) : ""].filter(Boolean).join(" ")
 : t('campaigns.deployedDescription', { tasks: data.taches, posts: data.posts }),
 });
 triggerAutoRebalance();
 },
 onError: (e: any) => toast({
 title: String(e?.message ?? "").includes("deja_en_cours") ? t('campaigns.repenser.erreurs.deja_en_cours') : t('campaigns.deployFailed'),
 variant: "destructive",
 }),
 });

 const handleSelectCampaign = (c: Campaign) => {
 setSelectedCampaignId(c.id);
 if (c.status === "draft" && c.generatedTasks) {
 setDraftName(c.name);
 setPanelState("generated");
 } else {
 setPanelState("detail");
 }
 };

 const handleStartNew = () => {
 setSelectedCampaignId(null);
 setObjective("");
 setDuration("3_months");
 setWeekContext("");
 setShowContext(false);
 setArticulationChoisie(null);
 setChoixIndependante(false);
 const d = new Date();
 setStartDate(formatLocalDate(d));
 setPanelState("creating");
 };

 const handleSaveName = () => {
 if (selectedCampaignId && draftName.trim()) {
 updateMutation.mutate({ id: selectedCampaignId, data: { name: draftName.trim() } });
 }
 setEditingName(false);
 };

 const handleSaveTaskTitle = (idx: number) => {
 if (selectedCampaign && editTaskTitle.trim()) {
 const updatedTasks = [...(selectedCampaign.generatedTasks || [])] as GeneratedTask[];
 updatedTasks[idx] = { ...updatedTasks[idx], title: editTaskTitle.trim() };
 updateMutation.mutate({ id: selectedCampaign.id, data: { generatedTasks: updatedTasks } });
 }
 setEditingTaskIdx(null);
 };

 const durationWarning = getDurationWarning(objective, duration);

 return (
 <div className="flex h-screen bg-background">
 {/* Overlay de PROGRESSION par étape (pas un spinner unique) : chaque étape s'affiche,
 les précédentes sont cochées ✓. */}
 <GeneratingOverlay
 open={generateMutation.isPending}
 title={
 genStep === 'strategy' ? "Naya construit la stratégie…" :
 genStep === 'content' ? "Naya génère le plan de contenu…" :
 genStep === 'tasks' ? "Naya prépare les tâches…" :
 "Naya prépare ta campagne…"
 }
 messages={
 genStep === 'strategy' ? ["Structure, phases et canaux de ta campagne…"] :
 genStep === 'content' ? ["✓ Stratégie prête", "Contenus par phase et par canal…"] :
 genStep === 'tasks' ? ["✓ Stratégie", "✓ Plan de contenu", "Tâches opérationnelles à exécuter…"] :
 ["Un instant…"]
 }
 // Une fois la 1re étape (stratégie) passée, on rassure : la génération continue même
 // si l'utilisateur quitte la page (fetch non annulé au démontage + onSuccess invalide
 // la liste → la campagne apparaît au retour).
 hints={
 genStep === 'content' || genStep === 'tasks'
 ? [
 "Encore 2-3 minutes · Tu peux naviguer dans l'app, la génération continue en arrière-plan.",
 "Pas besoin de rester ici · Naya termine ta campagne en arrière-plan.",
 ]
 : undefined
 }
 />
 <Sidebar onSearchClick={onSearchClick} />

 <div className="flex-1 flex flex-col overflow-hidden">
 <OngletsEspace />
 <header className="bg-card border-b border-border px-4 md:px-6 py-4 relative overflow-hidden flex-shrink-0">
 <div className="absolute top-0 left-0 right-0 h-[3px]" style={{ background: 'var(--lisere)' }} />
 <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
 <div className="min-w-0">
 <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
 {t('campaigns.title')}{selectedProject ? ` — ${selectedProject.name}` : ""}
 </h1>
 <p className="text-sm text-muted-foreground mt-1">
 {t('campaigns.defineGoal')}
 </p>
 </div>
 <Button onClick={handleStartNew} size="sm" className="shrink-0">
 <Plus className="h-4 w-4 mr-1" />
 {t('campaigns.createCampaign')}
 </Button>
 </div>

 {projects.length > 0 && (
 <div className="flex items-center gap-2 mt-3 flex-wrap">
 {projects.slice(0, 5).map((p) => (
 <button
 key={p.id}
 onClick={() => setSelectedProjectId(p.id)}
 className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
 selectedProjectId === p.id
 ? "bg-primary text-white"
 : "bg-naya-olive-10 text-naya-olive-70 hover:bg-naya-olive-18 :bg-naya-olive-70"
 }`}
 >
 {p.name}
 </button>
 ))}
 {projects.length > 5 && (
 <select
 className="px-2 py-1 text-sm rounded-lg border border-naya-olive-18 bg-white text-naya-olive-70"
 value={selectedProjectId && projects.findIndex((p) => p.id === selectedProjectId) >= 5 ? selectedProjectId : ""}
 onChange={(e) => setSelectedProjectId(parseInt(e.target.value))}
 >
 <option value="" disabled>{t('common.more')}</option>
 {projects.slice(5).map((p) => (
 <option key={p.id} value={p.id}>{p.name}</option>
 ))}
 </select>
 )}
 </div>
 )}
 </header>
 <BudgetProduction />

 <main className="flex-1 overflow-hidden flex">
 {/* Left Panel — Campaign List */}
 <div className={`w-full md:w-[40%] md:border-r border-naya-olive-18 overflow-y-auto p-4 space-y-2 ${panelState === "empty" ? "" : "max-md:hidden"}`}>
 {campaignsLoading ? (
 <div className="flex items-center justify-center py-12">
 <Loader2 className="h-6 w-6 animate-spin text-naya-olive-35" />
 </div>
 ) : campaignList.length === 0 ? (
 <div className="text-center py-12">
 <Rocket className="h-10 w-10 text-naya-olive-18 mx-auto mb-3" />
 <p className="text-sm text-naya-olive-55">{t('campaigns.noCampaigns')}</p>
 <Button size="sm" variant="ghost" className="mt-2" onClick={handleStartNew}>
 {t('campaigns.createFirstCampaign')}
 </Button>
 </div>
 ) : (
 campaignList.map((c) => {
 const statusInfo = STATUS_BADGES[c.status || "draft"];
 const isSelected = selectedCampaignId === c.id;
 return (
 <button
 key={c.id}
 onClick={() => handleSelectCampaign(c)}
 className={`w-full text-left p-3 rounded-lg border transition-colors ${
 isSelected
 ? "border-primary bg-primary/5 "
 : "border-naya-olive-18 bg-white hover:border-naya-olive-18 :border-naya-olive-35"
 }`}
 >
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0 flex-1">
 <p className="text-sm text-foreground truncate">
 {c.name}
 </p>
 <p className="text-xs text-naya-olive-55 line-clamp-1 mt-0.5">
 {c.objective}
 </p>
 </div>
 <div className="flex items-center gap-1 flex-shrink-0">
 {c.status === "completed" && !c.reviewedAt && c.endDate && c.endDate < todayStr && (
 <Badge variant="outline" className="text-[10px] border-naya-olive-18 text-naya-olive ">
 {t('campaigns.needsReview')}
 </Badge>
 )}
 <Badge variant={statusInfo.variant} className="text-[10px]">
 {t(statusInfo.labelKey)}
 </Badge>
 </div>
 </div>
 <div className="flex items-center gap-3 mt-2 text-[11px] text-naya-olive-35 ">
 {c.campaignType && <span className="capitalize">{c.campaignType.replace("_", " ")}</span>}
 <span>{t('affichage.taches', { count: (c.generatedTasks as GeneratedTask[] | null)?.length || 0 })}</span>
 {(c as any).linkedProspectionCampaignId && (
 <span className="flex items-center gap-1 text-naya-salvia ">
 <span>→</span> Prospection liée
 </span>
 )}
 {c.createdAt && (
 <span>
 {jourAffiche(c.createdAt, i18n.language, { day: "numeric", month: "short" })}
 </span>
 )}
 </div>
 </button>
 );
 })
 )}
 </div>

 {/* Right Panel — Detail / Creation */}
 <div className={`w-full md:w-[60%] overflow-y-auto p-4 md:p-6 ${panelState === "empty" ? "max-md:hidden" : ""}`}>
 {panelState !== "empty" && (
 <button type="button" onClick={() => setPanelState("empty")} className="md:hidden flex items-center gap-1.5 min-h-[44px] mb-2 text-sm text-naya-olive-70">
 <ChevronLeft className="h-4 w-4" />{t('affichage.retourCampagnes')}
 </button>
 )}
 {panelState === "empty" && (
 <div className="flex flex-col items-center justify-center h-full text-center">
 <div className="w-16 h-16 rounded-full bg-naya-olive-10 flex items-center justify-center mb-4">
 <Rocket className="h-8 w-8 text-naya-olive-35 " />
 </div>
 <p className="text-lg text-foreground mb-1">
 {t('campaigns.campaignEngine')}
 </p>
 <p className="text-sm text-naya-olive-55 max-w-sm mb-6">
 {t('campaigns.campaignEngineDescription')}
 </p>
 <Button onClick={handleStartNew}>
 {t('campaigns.startNewCampaign')} <span className="ml-1">→</span>
 </Button>
 </div>
 )}

 {panelState === "creating" && (
 <div className="max-w-lg mx-auto space-y-5">
 <h2 className="text-lg text-foreground">{t('campaigns.newCampaignTitle')}</h2>

 <div>
 <label className="text-sm text-naya-olive-70 block mb-1.5">
 {t('campaigns.whatToAchieve')}
 </label>
 <Textarea
 value={objective}
 onChange={(e) => setObjective(e.target.value)}
 placeholder={t('campaigns.objectiveCreatePlaceholder')}
 className="min-h-[80px] resize-none"
 />
 </div>

 <div>
 <label className="text-sm text-naya-olive-70 block mb-1.5">
 {t('campaigns.duration')}
 </label>
 <div className="flex flex-wrap gap-2">
 {DURATION_OPTIONS.map((opt) => (
 <button
 key={opt.value}
 onClick={() => setDuration(opt.value)}
 className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
 duration === opt.value
 ? "border-primary bg-primary/10 text-primary"
 : "border-naya-olive-18 text-naya-olive-70 hover:border-naya-olive-18"
 }`}
 >
 {t(opt.labelKey)}
 </button>
 ))}
 </div>
 {durationWarning && (
 <div className="flex items-start gap-2 mt-2 p-2 rounded-lg bg-[rgb(var(--ton-jaune-rgb)/0.12)] border border-[rgb(var(--ton-jaune-rgb)/0.35)] ">
 <AlertTriangle className="h-3.5 w-3.5 text-naya-sulphur mt-0.5 flex-shrink-0" />
 <p className="text-xs text-[color:var(--sulphur-texte)] ">{t(durationWarning)}</p>
 </div>
 )}
 </div>

 <div>
 <label className="text-sm text-naya-olive-70 block mb-1.5">
 {t('campaigns.campaignStartDate')}
 </label>
 <input
 type="date"
 value={startDate}
 onChange={(e) => setStartDate(e.target.value)}
 className="w-full text-sm border border-naya-olive-18 rounded-lg px-3 py-2 bg-white text-foreground"
 />
 <p className="text-xs text-naya-olive-35 mt-1">
 {t('campaigns.startDateDescription')}
 </p>
 </div>

 <div>
 <button
 onClick={() => setShowContext(!showContext)}
 className="text-xs text-naya-olive-55 hover:text-primary transition-colors"
 >
 {showContext ? "▼" : "▶"} {t('campaigns.additionalContext')}
 </button>
 {showContext && (
 <Textarea
 value={weekContext}
 onChange={(e) => setWeekContext(e.target.value)}
 placeholder={t('campaigns.contextPlaceholder')}
 className="mt-2 min-h-[60px] resize-none text-sm"
 />
 )}
 </div>

 {/* Étape zéro : n'apparaît QUE si l'API rend au moins une articulation
 proposable. Sur une marque indépendante (liste vide), ce bloc n'existe pas
 et la génération part exactement comme avant ce chantier — aucune section
 vide, aucun message. Aucune des deux options n'est présélectionnée : Naya
 propose, l'utilisatrice tranche. */}
 {articulations.length > 0 && (
 <div className="space-y-2">
 <p className="text-sm text-naya-olive-70">
 {articulations.length === 1 ? (
 <>
 Cette marque est liée à <strong>{articulations[0].campagne.marque}</strong>, dont la campagne{" "}
 <em>{articulations[0].campagne.name}</em>
 {articulations[0].campagne.angles[0] ? (
 <> porte l'angle <em>{articulations[0].campagne.angles[0]}</em></>
 ) : null}
 .
 </>
 ) : (
 "Cette marque est liée à plusieurs campagnes en cours :"
 )}
 </p>
 <div className="space-y-1.5">
 {articulations.map((a) => (
 <button
 key={a.campagne.id}
 type="button"
 onClick={() => { setArticulationChoisie(a); setChoixIndependante(false); }}
 data-testid={`button-articuler-${a.campagne.id}`}
 className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
 articulationChoisie?.campagne.id === a.campagne.id
 ? "border-primary bg-primary/10 text-primary"
 : "border-naya-olive-18 text-naya-olive-70 hover:border-naya-olive-18"
 }`}
 >
 Articuler avec « {a.campagne.marque} » — {a.campagne.name}
 </button>
 ))}
 <button
 type="button"
 onClick={() => { setArticulationChoisie(null); setChoixIndependante(true); }}
 data-testid="button-campagne-independante"
 className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
 choixIndependante
 ? "border-primary bg-primary/10 text-primary"
 : "border-naya-olive-18 text-naya-olive-70 hover:border-naya-olive-18"
 }`}
 >
 Faire une campagne indépendante
 </button>
 </div>
 </div>
 )}

 <Button
 onClick={() => generateMutation.mutate()}
 disabled={!objective.trim() || generateMutation.isPending}
 className="w-full"
 >
 {generateMutation.isPending ? (
 <span className="flex items-center gap-2">
 <Loader2 className="h-4 w-4 animate-spin" />
 {t('campaigns.buildingArchitecture')}
 </span>
 ) : (
 <>{t('campaigns.generatePlan')} <span className="ml-1">→</span></>
 )}
 </Button>
 </div>
 )}

 {panelState === "generated" && selectedCampaign && (
 <div className="space-y-5">
 {/* Campaign Name (editable) */}
 <div>
 {editingName ? (
 <div className="flex items-center gap-2">
 <input
 value={draftName}
 onChange={(e) => setDraftName(e.target.value)}
 className="text-xl bg-transparent border-b-2 border-primary outline-none text-foreground flex-1"
 autoFocus
 onKeyDown={(e) => e.key === "Enter" && handleSaveName()}
 />
 <button onClick={handleSaveName} className="text-primary"><CheckCircle2 className="h-5 w-5" /></button>
 <button onClick={() => setEditingName(false)} className="text-naya-olive-35"><X className="h-5 w-5" /></button>
 </div>
 ) : (
 <div className="flex items-center gap-2 group">
 <h2 className="text-xl text-foreground">{selectedCampaign.name}</h2>
 <button onClick={() => { setDraftName(selectedCampaign.name); setEditingName(true); }} className="opacity-0 group-hover:opacity-100 transition-opacity">
 <Edit2 className="h-4 w-4 text-naya-olive-35" />
 </button>
 </div>
 )}
 <div className="flex items-center gap-2 mt-1">
 <Badge variant="outline" className="text-[10px]">{t('campaigns.draft')}</Badge>
 {selectedCampaign.campaignType && (
 <span className="text-[10px] text-naya-olive-35 capitalize">{selectedCampaign.campaignType.replace("_", " ")}</span>
 )}
 {selectedCampaign.duration && (
 <span className="text-[10px] text-naya-olive-35">{selectedCampaign.duration.replace("_", " ")}</span>
 )}
 </div>
 {selectedCampaign.objective && selectedCampaign.duration && getDurationWarning(selectedCampaign.objective, selectedCampaign.duration) && (
 <div className="flex items-center gap-2 mt-2 p-2.5 bg-[rgb(var(--ton-jaune-rgb)/0.12)] border border-[rgb(var(--ton-jaune-rgb)/0.35)] rounded-lg">
 <AlertTriangle className="h-4 w-4 text-naya-sulphur flex-shrink-0" />
 <p className="text-xs text-[color:var(--sulphur-texte)] ">{t(getDurationWarning(selectedCampaign.objective, selectedCampaign.duration)!)}</p>
 </div>
 )}
 </div>

 {/* Prospection liée */}
 {(selectedCampaign as any).linkedProspectionCampaignId && (
 <div className="bg-[rgb(var(--ton-rose-rgb)/0.12)] rounded-lg p-3 border border-[rgb(var(--ton-rose-rgb)/0.35)] flex items-center gap-3">
 <span className="text-lg font-display">→</span>
 <div className="flex-1 min-w-0">
 <p className="text-xs font-medium text-[color:var(--mauve-texte)]">Campagne de prospection associée</p>
 <p className="text-[11px] text-[color:var(--mauve-texte)] mt-0.5">Naya a créé une campagne de prospection liée à cet objectif.</p>
 </div>
 <a href="/outreach" className="text-xs px-2.5 py-1 bg-naya-olive text-white rounded-md hover:opacity-90 transition-colors flex-shrink-0">
 Voir →
 </a>
 </div>
 )}

 {/* Core Message */}
 {selectedCampaign.coreMessage && (
 <div className="bg-naya-olive-06 rounded-lg p-4 border-l-4 border-naya-salvia ">
 <p className="text-[10px] text-[color:var(--salvia-texte)] mb-1">{t('campaigns.coreMessage')}</p>
 <p className="text-sm text-naya-olive-70 leading-relaxed">{selectedCampaign.coreMessage}</p>
 </div>
 )}

 {/* Target Audience + Segment */}
 {(selectedCampaign.targetAudience || selectedCampaign.audienceSegment) && (
 <div className="space-y-1">
 {selectedCampaign.targetAudience && (
 <div className="flex items-center gap-2 text-sm text-naya-olive-55">
 <Target className="h-4 w-4 flex-shrink-0" />
 <span>{selectedCampaign.targetAudience}</span>
 </div>
 )}
 {selectedCampaign.audienceSegment && selectedCampaign.audienceSegment !== selectedCampaign.targetAudience && (
 <p className="text-xs text-naya-olive-35 ml-6">{t('campaigns.segment')}: {selectedCampaign.audienceSegment}</p>
 )}
 </div>
 )}

 {/* Insights */}
 {selectedCampaign.insights && (selectedCampaign.insights as string[]).length > 0 && (
 <div className="space-y-2">
 <p className="text-[10px] text-naya-olive-35 ">{t('campaigns.strategicInsights')}</p>
 {(selectedCampaign.insights as string[]).map((insight, i) => (
 <div key={i} className="flex items-start gap-2.5">
 <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${INSIGHT_COLORS[i % INSIGHT_COLORS.length]}`} />
 <p className="text-sm text-naya-olive-70">{insight}</p>
 </div>
 ))}
 </div>
 )}

 {/* Architecture Sections */}
 <CampaignArchitectureSections campaign={selectedCampaign} />

 {/* Generated Tasks */}
 {selectedCampaign.generatedTasks && (
 <CollapsibleSection title={`${t('campaigns.tasks')} (${(selectedCampaign.generatedTasks as GeneratedTask[]).length})`}>
 <TasksByPhase
 tasks={selectedCampaign.generatedTasks as GeneratedTask[]}
 editingTaskIdx={editingTaskIdx}
 editTaskTitle={editTaskTitle}
 setEditingTaskIdx={setEditingTaskIdx}
 setEditTaskTitle={setEditTaskTitle}
 handleSaveTaskTitle={handleSaveTaskTitle}
 />
 </CollapsibleSection>
 )}

 {/* Actions */}
 <div className="flex gap-3 pt-2">
 <Button
 onClick={() => launchMutation.mutate(selectedCampaign.id)}
 disabled={launchMutation.isPending}
 className="flex-1"
 >
 {launchMutation.isPending ? (
 <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{t('campaigns.launching')}</span>
 ) : t('campaigns.launchCampaign')}
 </Button>
 <Button variant="ghost" onClick={ouvrirRejet} data-testid="button-rejeter-campagne">
 <Trash2 className="h-4 w-4 mr-1" />
 {LIBELLE_BOUTON_REJETER}
 </Button>
 </div>
 </div>
 )}

 {panelState === "detail" && selectedCampaign && (
 <div className="space-y-5">
 {/* En-tête : titre seul sur sa ligne, une ligne d'infos, puis UNE action visible
 (Repenser) et toutes les autres dans un menu « … » — l'ancienne version empilait
 jusqu'à sept boutons et un encart qui débordaient sur les écrans moyens. */}
 <div className="space-y-3">
 {/* Au téléphone, les boutons passent sous le titre : à côté, il ne lui restait qu'une lettre par ligne. */}
 <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
 <h2 className="text-xl text-foreground min-w-0 break-words">{selectedCampaign.name}</h2>
 <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
 {selectedCampaign.status === "active" && (
 <Button size="sm" onClick={() => deployerMutation.mutate(selectedCampaign.id)}
 disabled={deployerMutation.isPending} data-testid="button-deployer-campagne">
 {deployerMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <CalendarDays className="h-3.5 w-3.5 mr-1" />}
 {t('campaigns.deployToCalendar')}
 </Button>
 )}
 {campagneRepensable(selectedCampaign.status) && (
 <Button size="sm" variant="outline" onClick={() => setRepenserOuvert(true)} data-testid="button-repenser-campagne">
 <RefreshCw className="h-3.5 w-3.5 mr-1" />
 {t('campaigns.repenser.button')}
 </Button>
 )}
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button size="sm" variant="ghost" aria-label={t('campaigns.moreActions')} data-testid="button-actions-campagne">
 <MoreHorizontal className="h-4 w-4" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-60">
 {selectedCampaign.status === "active" && (
 <>
 <DropdownMenuItem onSelect={() => { setShowPauseDialog(true); setPauseNoteInput(""); }}>
 <Pause className="h-3.5 w-3.5 mr-2" />{t('campaigns.pause')}
 </DropdownMenuItem>
 {selectedCampaign.tasksGenerated && (
 <DropdownMenuItem disabled={redeployMutation.isPending} onSelect={() => redeployMutation.mutate(selectedCampaign.id)}>
 <RotateCcw className="h-3.5 w-3.5 mr-2" />{t('campaigns.redeploy')}
 </DropdownMenuItem>
 )}
 <DropdownMenuItem disabled={regenerateContentMutation.isPending} onSelect={() => regenerateContentMutation.mutate(selectedCampaign.id)}>
 <CalendarDays className="h-3.5 w-3.5 mr-2" />{t('campaigns.regenerateCalendar')}
 </DropdownMenuItem>
 <DropdownMenuItem onSelect={() => { updateMutation.mutate({ id: selectedCampaign.id, data: { status: "completed" } }); toast({ title: t('campaigns.campaignMarkedComplete') }); }}>
 <CheckCircle2 className="h-3.5 w-3.5 mr-2" />{t('campaigns.markComplete')}
 </DropdownMenuItem>
 <DropdownMenuSeparator />
 </>
 )}
 {/* Le rejet est disponible depuis TOUT état de la campagne. */}
 <DropdownMenuItem onSelect={ouvrirRejet} className="text-destructive focus:text-destructive" data-testid="button-rejeter-campagne-detail">
 <Trash2 className="h-3.5 w-3.5 mr-2" />{LIBELLE_BOUTON_REJETER}
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 </div>
 </div>
 <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-naya-olive-55">
 <Badge variant={STATUS_BADGES[selectedCampaign.status || "draft"].variant}>
 {t(STATUS_BADGES[selectedCampaign.status || "draft"].labelKey)}
 </Badge>
 {selectedCampaign.duration && DURATION_OPTIONS.some((d) => d.value === selectedCampaign.duration) && (
 <span>{t(DURATION_OPTIONS.find((d) => d.value === selectedCampaign.duration)!.labelKey)}</span>
 )}
 {selectedCampaign.startDate && (
 <span className="inline-flex items-center gap-1">
 <CalendarDays className="h-3.5 w-3.5" />
 {formaterDateCampagne(selectedCampaign.startDate, i18n.language)}
 {selectedCampaign.endDate && <> → {formaterDateCampagne(selectedCampaign.endDate, i18n.language)}</>}
 </span>
 )}
 {selectedCampaign.tasksGenerated && (
 <span className="inline-flex items-center gap-1">
 <CheckCircle2 className="h-3.5 w-3.5" />
 {t('campaigns.inYourCalendar')}
 </span>
 )}
 {(regenerateContentMutation.isPending || redeployMutation.isPending) && (
 <Loader2 className="h-3.5 w-3.5 animate-spin" />
 )}
 </div>
 {selectedCampaign.objective && selectedCampaign.duration && getDurationWarning(selectedCampaign.objective, selectedCampaign.duration) && (
 <div className="flex items-center gap-2 p-2.5 bg-[rgb(var(--ton-jaune-rgb)/0.12)] border border-[rgb(var(--ton-jaune-rgb)/0.35)] rounded-lg">
 <AlertTriangle className="h-4 w-4 text-naya-sulphur flex-shrink-0" />
 <p className="text-xs text-[color:var(--sulphur-texte)] ">{t(getDurationWarning(selectedCampaign.objective, selectedCampaign.duration)!)}</p>
 </div>
 )}
 </div>
 {/* Au-dessus du parcours : la question suit le geste, sans avoir à descendre. */}
 {selectedCampaign.status === "active" && showPauseDialog && (
 <div className="rounded-lg border border-[rgb(var(--ton-jaune-rgb)/0.35)] bg-[rgb(var(--ton-jaune-rgb)/0.12)] p-3 space-y-2">
 <p className="text-xs text-[color:var(--sulphur-texte)] ">{t('campaigns.pauseThisCampaign')}</p>
 <p className="text-xs text-naya-olive-55">{t('campaigns.pauseDescription')}</p>
 <Textarea
 placeholder={t('campaigns.pauseAIInstruction')}
 value={pauseNoteInput}
 onChange={(e) => setPauseNoteInput(e.target.value)}
 className="text-xs min-h-[60px] resize-none"
 />
 <div className="flex gap-2">
 <Button size="sm" variant="outline" className="text-[color:var(--sulphur-texte)] border-[rgb(var(--ton-jaune-rgb)/0.45)] hover:bg-[rgb(var(--ton-jaune-rgb)/0.20)] "
 onClick={() => pauseMutation.mutate({ id: selectedCampaign.id, note: pauseNoteInput })}
 disabled={pauseMutation.isPending}>
 {pauseMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Pause className="h-3.5 w-3.5 mr-1" />}
 {t('campaigns.confirmPause')}
 </Button>
 <Button size="sm" variant="ghost" onClick={() => setShowPauseDialog(false)}>
 <X className="h-3.5 w-3.5 mr-1" />{t('common.cancel')}
 </Button>
 </div>
 </div>
 )}
 {selectedCampaign.status === "paused" && (
 <div className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 space-y-2">
 <p className="text-xs text-[color:var(--salvia-texte)] ">{t('campaigns.campaignPausedLabel')}</p>
 {deCote && deCote.posts + deCote.taches > 0 && (
 <p className="text-xs text-naya-olive-55">{t('campaigns.campaignPausedDescription', { posts: t('campaigns.nPosts', { count: deCote.posts }), taches: t('affichage.taches', { count: deCote.taches }) })}</p>
 )}
 {selectedCampaign.pauseNote && (
 <div className="rounded bg-naya-olive-10 px-2 py-1.5">
 <p className="text-[10px] text-naya-salvia mb-0.5">{t('campaigns.savedNote')}</p>
 <p className="text-xs text-naya-olive-55 ">{selectedCampaign.pauseNote}</p>
 </div>
 )}
 <Textarea
 placeholder={t('campaigns.resumeAIInstruction')}
 value={resumeNoteInput}
 onChange={(e) => setResumeNoteInput(e.target.value)}
 className="text-xs min-h-[60px] resize-none"
 />
 <Button size="sm"
 onClick={() => resumeMutation.mutate({ id: selectedCampaign.id, note: resumeNoteInput })}
 disabled={resumeMutation.isPending}>
 {resumeMutation.isPending
 ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />{resumeNoteInput.trim() ? t('campaigns.applyingChanges') : t('campaigns.resumingLabel')}</>
 : <><Rocket className="h-3.5 w-3.5 mr-1" />{resumeNoteInput.trim() ? t('campaigns.modifyAndResume') : t('campaigns.resumeCampaign')}</>
 }
 </Button>
 </div>
 )}
 {selectedCampaign.projectId != null && selectedCampaign.status !== "draft" && (
 <TempsCampagne key={selectedCampaign.id} projectId={selectedCampaign.projectId} campagneId={selectedCampaign.id} enPause={selectedCampaign.status === "paused"} />
 )}
 <div className="flex flex-col gap-2">
 {selectedCampaign.status === "completed" && !selectedCampaign.reviewedAt && selectedCampaign.endDate && selectedCampaign.endDate < formatLocalDate(new Date()) && reviewSubmitted !== selectedCampaign.id && (
 <div className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 space-y-3">
 <p className="text-xs text-naya-olive ">{t('campaigns.howDidItGo')}</p>
 <p className="text-xs text-naya-olive-55">{t('campaigns.rateThreeDimensions')}</p>
 {([
 { key: 'contentQuality' as const, label: t('campaigns.contentQuality'), value: reviewContentQuality, set: setReviewContentQuality },
 { key: 'audienceResponse' as const, label: t('campaigns.audienceResponse'), value: reviewAudienceResponse, set: setReviewAudienceResponse },
 { key: 'taskExecution' as const, label: t('campaigns.taskExecution'), value: reviewTaskExecution, set: setReviewTaskExecution },
 ]).map(dim => (
 <div key={dim.key}>
 <p className="text-[10px] text-naya-olive-35 mb-1">{dim.label}</p>
 <div className="flex gap-1">
 {[1, 2, 3, 4, 5].map(star => (
 <button key={star} onClick={() => dim.set(star)} className={`text-lg transition-colors ${dim.value >= star ? 'text-naya-sulphur' : 'text-naya-olive-18 hover:text-naya-sulphur'}`}>★</button>
 ))}
 </div>
 </div>
 ))}
 <Button size="sm" disabled={reviewContentQuality === 0 || reviewAudienceResponse === 0 || reviewTaskExecution === 0 || reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: selectedCampaign.id, contentQuality: reviewContentQuality, audienceResponse: reviewAudienceResponse, taskExecution: reviewTaskExecution })}>
 {reviewMutation.isPending ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />{t('campaigns.saving')}</> : <><CheckCircle2 className="h-3.5 w-3.5 mr-1" />{t('campaigns.submitReview')}</>}
 </Button>
 </div>
 )}
 {reviewSubmitted === selectedCampaign.id && (
 <div className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 text-center">
 <p className="text-xs text-naya-olive ">{t('campaigns.reviewThanks')}</p>
 </div>
 )}
 {selectedCampaign.status === "completed" && selectedCampaign.reviewedAt && (
 <div className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 space-y-2">
 <p className="text-xs text-naya-olive ">{t('campaigns.campaignReview')}</p>
 {([
 { label: t('campaigns.contentQuality'), val: selectedCampaign.reviewContentQuality },
 { label: t('campaigns.audienceResponse'), val: selectedCampaign.reviewAudienceResponse },
 { label: t('campaigns.taskExecution'), val: selectedCampaign.reviewTaskExecution },
 ]).map(dim => (
 <div key={dim.label} className="flex items-center justify-between">
 <span className="text-[10px] text-naya-olive-35">{dim.label}</span>
 <div className="flex gap-0.5">
 {[1, 2, 3, 4, 5].map(star => (
 <span key={star} className={`text-sm ${(dim.val || 0) >= star ? 'text-naya-sulphur' : 'text-naya-olive-18 '}`}>★</span>
 ))}
 </div>
 </div>
 ))}
 </div>
 )}
 </div>

 {/* Core Message */}
 {selectedCampaign.coreMessage && (
 <div className="bg-naya-olive-06 rounded-lg p-4 border-l-4 border-naya-salvia ">
 <p className="text-[10px] text-[color:var(--salvia-texte)] mb-1">{t('campaigns.coreMessage')}</p>
 <p className="text-sm text-naya-olive-70 leading-relaxed">{selectedCampaign.coreMessage}</p>
 </div>
 )}

 {/* Target Audience + Segment */}
 {(selectedCampaign.targetAudience || selectedCampaign.audienceSegment) && (
 <div className="space-y-1">
 {selectedCampaign.targetAudience && (
 <div className="flex items-center gap-2 text-sm text-naya-olive-55">
 <Target className="h-4 w-4 flex-shrink-0" />
 <span>{selectedCampaign.targetAudience}</span>
 </div>
 )}
 {selectedCampaign.audienceSegment && selectedCampaign.audienceSegment !== selectedCampaign.targetAudience && (
 <p className="text-xs text-naya-olive-35 ml-6">{t('campaigns.segment')}: {selectedCampaign.audienceSegment}</p>
 )}
 </div>
 )}

 {/* Insights */}
 {selectedCampaign.insights && (selectedCampaign.insights as string[]).length > 0 && (
 <div className="space-y-2">
 <p className="text-[10px] text-naya-olive-35 ">{t('campaigns.strategicInsights')}</p>
 {(selectedCampaign.insights as string[]).map((insight, i) => (
 <div key={i} className="flex items-start gap-2.5">
 <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${INSIGHT_COLORS[i % INSIGHT_COLORS.length]}`} />
 <p className="text-sm text-naya-olive-70">{insight}</p>
 </div>
 ))}
 </div>
 )}

 {/* Architecture Sections */}
 <CampaignArchitectureSections campaign={selectedCampaign} />

 {/* Task List (live from DB for active/completed) */}
 <CollapsibleSection title={`${t('campaigns.tasks')} (${campaignTasks.length > 0 ? campaignTasks.length : (selectedCampaign.generatedTasks as GeneratedTask[] | null)?.length || 0})`}>
 {campaignTasks.length > 0 ? (
 <DetailTasksByPhase
 campaignTasks={campaignTasks}
 generatedTasks={selectedCampaign.generatedTasks as GeneratedTask[] | null}
 />
 ) : (
 <TasksByPhase
 tasks={(selectedCampaign.generatedTasks as GeneratedTask[]) || []}
 editingTaskIdx={null}
 editTaskTitle=""
 setEditingTaskIdx={() => {}}
 setEditTaskTitle={() => {}}
 handleSaveTaskTitle={() => {}}
 />
 )}
 </CollapsibleSection>
 </div>
 )}
 </div>
 </main>
 </div>

 {selectedCampaignId && (
 <RepenserCampagneDialog
 key={selectedCampaignId}
 campaignId={selectedCampaignId}
 open={repenserOuvert}
 onClose={() => setRepenserOuvert(false)}
 />
 )}

 {/* Rejet d'une campagne — disponible depuis tout état (brouillon généré ou
 lancée), déclenché par les deux boutons « Rejeter la campagne » ci-dessus.
 Action DESTRUCTRICE ET IRRÉVERSIBLE : ce qui est annoncé ici doit être
 exactement ce que `POST /api/campaigns/:id/reject` va faire — les lignes
 viennent de `construireTexteConfirmation`, qui ne fait que LIRE les comptes
 déjà calculés par le serveur (`GET .../reject-preview`), jamais les
 recalculer. */}
 {/* `onOpenChange` ne remet PLUS `raisonRejet` à "" à la fermeture — voir le
 commentaire de `ouvrirRejet` : la fermeture (Radix) précède l'issue de la mutation,
 et cette remise à zéro effaçait une raison qu'un 500 n'avait pas pu enregistrer. */}
 <AlertDialog open={rejetOuvert} onOpenChange={setRejetOuvert}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>{TITRE_DIALOGUE_REJET}</AlertDialogTitle>
 </AlertDialogHeader>
 <div className="space-y-1.5">
 {/* Gardé sur `isFetching`, jamais sur `isLoading` : `isLoading` ne vaut vrai que lors du
 TOUT premier chargement (pas de données en cache) — un refetch de fond déclenché par
 `staleTime: 0` a déjà des données (périmées) et `isLoading` resterait faux pendant
 tout le vol. `isFetching` couvre les deux. Tant qu'il est vrai, ni les anciens
 chiffres ni une erreur périmée ne s'affichent : seul « … » est montré, et le bouton de
 confirmation (plus bas) reste désactivé — aucun instant où le dialogue présente une
 donnée qui n'est pas celle de l'état courant. */}
 {apercuRejetQuery.isFetching && (
 <p className="text-sm text-naya-olive-55">…</p>
 )}
 {!apercuRejetQuery.isFetching && apercuRejetQuery.isError && (
 <div>
 <p className="text-sm text-foreground">{TITRE_APERCU_ECHEC}</p>
 <p className="text-sm text-naya-olive-55">{messageEchecApercu(apercuRejetQuery.error)}</p>
 </div>
 )}
 {!apercuRejetQuery.isFetching && !apercuRejetQuery.isError && apercuRejetQuery.data &&
 construireTexteConfirmation(apercuRejetQuery.data).map((ligne, i) => (
 <p key={i} className="text-sm text-naya-olive-70">{ligne}</p>
 ))}
 </div>
 <div>
 <Label htmlFor="rejet-raison">{LABEL_CHAMP_RAISON}</Label>
 <Textarea
 id="rejet-raison"
 value={raisonRejet}
 onChange={(e) => setRaisonRejet(e.target.value)}
 placeholder={PLACEHOLDER_CHAMP_RAISON}
 className="mt-1 min-h-[70px] resize-none text-sm"
 data-testid="rejet-raison"
 />
 {texteAvertissementRaisonVide(raisonRejet) && (
 <p className="text-xs text-naya-olive-35 mt-1">{texteAvertissementRaisonVide(raisonRejet)}</p>
 )}
 </div>
 <AlertDialogFooter>
 <AlertDialogCancel disabled={rejectMutation.isPending}>{LIBELLE_ANNULER}</AlertDialogCancel>
 {/* Désactivé tant que l'annonce affichée ci-dessus n'est pas un fait établi : en
 vol (`isFetching`), en échec (`isError` — « Aperçu indisponible » n'est pas une
 confirmation), ou sans donnée encore reçue. La seule protection de ce geste
 destructeur est que son annonce soit vraie ; si l'annonce n'a pas eu lieu, le
 bouton qui l'exécute ne doit pas être actionnable. `rejectMutation.isPending`
 est redondant avec `tenterUneFois` (qui empêche déjà un second appel réseau)
 mais reflète aussi l'état dans le JSX, par cohérence avec le reste du dépôt. */}
 <AlertDialogAction
 onClick={confirmerRejet}
 disabled={
 apercuRejetQuery.isFetching ||
 apercuRejetQuery.isError ||
 !apercuRejetQuery.data ||
 rejectMutation.isPending
 }
 data-testid="rejet-confirmer"
 >
 {rejectMutation.isPending ? LIBELLE_REJET_EN_COURS : LIBELLE_CONFIRMER_REJET}
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>
 </div>
 );
}
