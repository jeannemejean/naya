// Les règles « si ceci arrive, prépare cela ». Sorti de la page Stratégie, à l'identique.
import { jourAffiche } from "@/lib/date-affichee";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Target, Plus, Eye, CheckCircle2, Trash2, Edit2, X, ChevronDown, ChevronUp, Clock, Loader2 } from "lucide-react";
import type { MilestoneTrigger } from "@shared/schema";
import { usePageVisible } from "@/hooks/usePageVisible";

type UnlockedTask = {
 title: string;
 description: string;
 type?: string;
 category?: string;
 priority?: number;
 estimatedDuration?: number;
 taskEnergyType?: string;
};

type ParsedPreview = {
 conditionType: string;
 conditionSummary: string;
 conditionKeywords: string[];
 tasksToUnlock: UnlockedTask[];
 schedulingMode: string;
 reasoning: string;
};

/** `projectId` : le projet des tâches préparées ; null pour toutes les marques. */
export default function ReglesSiAlors({ projectId }: { projectId: number | null }) {
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const { t } = useTranslation();
 const pageVisible = usePageVisible();
 const [ruleText, setRuleText] = useState("");
 const [editingId, setEditingId] = useState<number | null>(null);
 const [editText, setEditText] = useState("");
 const [expandedId, setExpandedId] = useState<number | null>(null);
 const [preview, setPreview] = useState<ParsedPreview | null>(null);

 const { data: triggers = [], isLoading: triggersLoading } = useQuery<MilestoneTrigger[]>({
 queryKey: ['/api/milestone-triggers'],
 refetchInterval: pageVisible ? 30000 : false, // en pause quand l'onglet n'est pas visible
 });

 const previewMutation = useMutation({
 mutationFn: async (rawCondition: string) => {
 const res = await apiRequest('POST', '/api/milestone-triggers/preview', { rawCondition });
 return res.json() as Promise<ParsedPreview>;
 },
 onSuccess: (data: ParsedPreview) => setPreview(data),
 onError: () => toast({ title: t('strategy.failedToParseRule'), variant: "destructive" }),
 });

 const createMutation = useMutation({
 mutationFn: async (data: { rawCondition: string; conditionType: string; conditionSummary: string; conditionKeywords: string[]; tasksToUnlock: UnlockedTask[]; schedulingMode: string; projectId?: number | null }) => {
 const res = await apiRequest('POST', '/api/milestone-triggers', data);
 return res.json();
 },
 onSuccess: () => {
 setRuleText("");
 setPreview(null);
 queryClient.invalidateQueries({ queryKey: ['/api/milestone-triggers'] });
 toast({ title: t('strategy.ruleCreated') });
 },
 onError: () => toast({ title: t('strategy.failedToCreateRule'), variant: "destructive" }),
 });

 const updateMutation = useMutation({
 mutationFn: async ({ id, data }: { id: number; data: Partial<MilestoneTrigger> }) => {
 const res = await apiRequest('PATCH', `/api/milestone-triggers/${id}`, data);
 return res.json();
 },
 onSuccess: () => {
 setEditingId(null);
 setEditText("");
 queryClient.invalidateQueries({ queryKey: ['/api/milestone-triggers'] });
 toast({ title: t('strategy.ruleUpdated') });
 },
 });

 const deleteMutation = useMutation({
 mutationFn: async (id: number) => {
 await apiRequest('DELETE', `/api/milestone-triggers/${id}`);
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/milestone-triggers'] });
 toast({ title: t('strategy.ruleDeleted') });
 },
 });

 const handleParseRule = () => {
 if (!ruleText.trim()) return;
 previewMutation.mutate(ruleText.trim());
 };

 const handleConfirmRule = () => {
 if (!preview) return;
 createMutation.mutate({
 rawCondition: ruleText.trim(),
 conditionType: preview.conditionType,
 conditionSummary: preview.conditionSummary,
 conditionKeywords: preview.conditionKeywords,
 tasksToUnlock: preview.tasksToUnlock,
 schedulingMode: preview.schedulingMode,
 projectId,
 });
 };

 const handleCancelPreview = () => setPreview(null);

 const watchingTriggers = triggers.filter(t => t.status === 'watching');
 const triggeredTriggers = triggers.filter(t => t.status === 'triggered');
 const dismissedTriggers = triggers.filter(t => t.status === 'dismissed');

 return (
 <>
 <Card className=" ">
 <CardHeader className="pb-3">
 <CardTitle className="text-sm text-foreground flex items-center gap-2">
 <Plus className="h-4 w-4 text-primary" />
 {t('strategy.conditionalRules')}
 </CardTitle>
 </CardHeader>
 <CardContent>
 {!preview ? (
 <>
 <div className="flex gap-2">
 <Textarea
 value={ruleText}
 onChange={e => setRuleText(e.target.value)}
 placeholder={t('strategy.rulePlaceholder')}
 className="flex-1 min-h-[60px] max-h-[120px] text-sm resize-none"
 onKeyDown={e => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 handleParseRule();
 }
 }}
 />
 <Button
 onClick={handleParseRule}
 disabled={!ruleText.trim() || previewMutation.isPending}
 className="self-start"
 >
 {previewMutation.isPending ? (
 <>
 <Loader2 className="h-4 w-4 animate-spin mr-1" />
 {t('strategy.parsingRule')}
 </>
 ) : t('strategy.parseRule')}
 </Button>
 </div>
 <p className="text-[11px] text-naya-olive-35 mt-2">
 {t('strategy.naturalLanguageHint')}
 </p>
 </>
 ) : (
 <div className="space-y-4">
 <div className="p-3 bg-naya-olive-06 border border-naya-olive-18 rounded-lg">
 <p className="text-xs text-naya-olive mb-2">{t('strategy.nayaParsedRule')}</p>
 <div className="space-y-2">
 <div>
 <span className="text-[11px] text-naya-olive-55">{t('strategy.conditionLabel')}</span>
 <p className="text-sm text-foreground">{preview.conditionSummary}</p>
 </div>
 <div>
 <span className="text-[11px] text-naya-olive-55">{t('strategy.typeLabel')}</span>
 <Badge variant="outline" className="ml-1 text-[10px]">{preview.conditionType}</Badge>
 <Badge variant="outline" className="ml-1 text-[10px]">{preview.schedulingMode}</Badge>
 </div>
 <div>
 <span className="text-[11px] text-naya-olive-55">{t('strategy.keywordsLabel')}</span>
 <div className="flex flex-wrap gap-1 mt-1">
 {preview.conditionKeywords.map((kw, i) => (
 <span key={i} className="text-[10px] px-1.5 py-0.5 bg-naya-olive-10 text-naya-olive-70 rounded">{kw}</span>
 ))}
 </div>
 </div>
 {preview.tasksToUnlock.length > 0 && (
 <div>
 <span className="text-[11px] text-naya-olive-55">{t('strategy.tasksToUnlockHeader')} ({preview.tasksToUnlock.length}):</span>
 <div className="mt-1 space-y-1">
 {preview.tasksToUnlock.map((task, i) => (
 <div key={i} className="flex items-start gap-2 p-2 bg-white rounded border border-naya-olive-10 ">
 <span className="text-xs text-naya-olive-35 mt-0.5">{i + 1}.</span>
 <div className="flex-1 min-w-0">
 <p className="text-xs text-naya-olive-70">{task.title}</p>
 {task.description && (
 <p className="text-[11px] text-naya-olive-35 mt-0.5 line-clamp-2">{task.description}</p>
 )}
 <div className="flex items-center gap-2 mt-1">
 {task.type && <span className="text-[10px] px-1.5 py-0.5 rounded bg-naya-olive-10 text-naya-olive-55">{task.type}</span>}
 {task.estimatedDuration && <span className="text-[10px] text-naya-olive-35">{t("common.dureeMin", { n: task.estimatedDuration })}</span>}
 </div>
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 {preview.reasoning && (
 <p className="text-[11px] text-naya-olive-35 italic">{preview.reasoning}</p>
 )}
 </div>
 </div>
 <div className="flex gap-2">
 <Button onClick={handleConfirmRule} disabled={createMutation.isPending} className="bg-naya-olive hover:bg-[color:var(--olive-survol)]">
 {createMutation.isPending ? (
 <>
 <Loader2 className="h-4 w-4 animate-spin mr-1" />
 {t('strategy.saving')}
 </>
 ) : t('strategy.confirmAndWatch')}
 </Button>
 <Button variant="outline" onClick={handleCancelPreview}>{t('common.cancel')}</Button>
 </div>
 </div>
 )}
 </CardContent>
 </Card>

 {watchingTriggers.length > 0 && (
 <div className="space-y-3">
 <h2 className="text-sm text-naya-olive-70 flex items-center gap-2">
 <Eye className="h-4 w-4" />
 {t('strategy.watching')} ({watchingTriggers.length})
 </h2>
 {watchingTriggers.map(trigger => (
 <TriggerCard
 key={trigger.id}
 trigger={trigger}
 isExpanded={expandedId === trigger.id}
 isEditing={editingId === trigger.id}
 editText={editText}
 onToggleExpand={() => setExpandedId(expandedId === trigger.id ? null : trigger.id)}
 onStartEdit={() => { setEditingId(trigger.id); setEditText(trigger.conditionSummary || trigger.rawCondition); }}
 onCancelEdit={() => { setEditingId(null); setEditText(""); }}
 onSaveEdit={() => updateMutation.mutate({ id: trigger.id, data: { conditionSummary: editText } })}
 onEditTextChange={setEditText}
 onDismiss={() => updateMutation.mutate({ id: trigger.id, data: { status: 'dismissed' } })}
 onDelete={() => deleteMutation.mutate(trigger.id)}
 />
 ))}
 </div>
 )}

 {triggeredTriggers.length > 0 && (
 <div className="space-y-3">
 <h2 className="text-sm text-naya-olive-70 flex items-center gap-2">
 <CheckCircle2 className="h-4 w-4 text-naya-olive-55" />
 {t('strategy.triggered')} ({triggeredTriggers.length})
 </h2>
 {triggeredTriggers.map(trigger => (
 <TriggerCard
 key={trigger.id}
 trigger={trigger}
 isExpanded={expandedId === trigger.id}
 isEditing={false}
 editText=""
 onToggleExpand={() => setExpandedId(expandedId === trigger.id ? null : trigger.id)}
 onStartEdit={() => {}}
 onCancelEdit={() => {}}
 onSaveEdit={() => {}}
 onEditTextChange={() => {}}
 onDismiss={() => {}}
 onDelete={() => deleteMutation.mutate(trigger.id)}
 />
 ))}
 </div>
 )}

 {dismissedTriggers.length > 0 && (
 <div className="space-y-3">
 <h2 className="text-sm text-naya-cream0 flex items-center gap-2">
 {t('strategy.dismissed')} ({dismissedTriggers.length})
 </h2>
 {dismissedTriggers.map(trigger => (
 <TriggerCard
 key={trigger.id}
 trigger={trigger}
 isExpanded={expandedId === trigger.id}
 isEditing={false}
 editText=""
 onToggleExpand={() => setExpandedId(expandedId === trigger.id ? null : trigger.id)}
 onStartEdit={() => {}}
 onCancelEdit={() => {}}
 onSaveEdit={() => {}}
 onEditTextChange={() => {}}
 onDismiss={() => {}}
 onDelete={() => deleteMutation.mutate(trigger.id)}
 />
 ))}
 </div>
 )}

 {triggersLoading && (
 <div className="space-y-3">
 {[1, 2].map(i => (
 <div key={i} className="h-20 bg-naya-olive-10 rounded-lg animate-pulse" />
 ))}
 </div>
 )}

 {!triggersLoading && triggers.length === 0 && (
 <div className="text-center py-12">
 <Target className="h-10 w-10 text-naya-olive-18 mx-auto mb-3" />
 <h3 className="text-sm text-naya-olive-70 mb-1">{t('strategy.noRulesYet')}</h3>
 <p className="text-xs text-naya-olive-55 max-w-md mx-auto">
 {t('strategy.noRulesDescription')}
 </p>
 </div>
 )}
 </>
 );
}

function TriggerCard({
 trigger,
 isExpanded,
 isEditing,
 editText,
 onToggleExpand,
 onStartEdit,
 onCancelEdit,
 onSaveEdit,
 onEditTextChange,
 onDismiss,
 onDelete,
}: {
 trigger: MilestoneTrigger;
 isExpanded: boolean;
 isEditing: boolean;
 editText: string;
 onToggleExpand: () => void;
 onStartEdit: () => void;
 onCancelEdit: () => void;
 onSaveEdit: () => void;
 onEditTextChange: (v: string) => void;
 onDismiss: () => void;
 onDelete: () => void;
}) {
 const { t, i18n } = useTranslation();
 const tasksToUnlock = (trigger.tasksToUnlock as UnlockedTask[]) || [];
 const isTriggered = trigger.status === 'triggered';
 const isDismissed = trigger.status === 'dismissed';

 return (
 <Card className={` ${isDismissed ? 'opacity-60' : ''}`}>
 <CardContent className="p-4">
 <div className="flex items-start justify-between gap-3">
 <div className="flex-1 min-w-0">
 {isEditing ? (
 <div className="flex gap-2 items-center">
 <input
 value={editText}
 onChange={e => onEditTextChange(e.target.value)}
 className="flex-1 text-sm border border-naya-olive-18 rounded px-2 py-1 bg-white text-foreground"
 onKeyDown={e => e.key === 'Enter' && onSaveEdit()}
 />
 <Button size="sm" variant="ghost" onClick={onSaveEdit}>{t('common.save')}</Button>
 <Button size="sm" variant="ghost" onClick={onCancelEdit}><X className="h-3 w-3" /></Button>
 </div>
 ) : (
 <p className="text-sm text-foreground">
 {trigger.conditionSummary || trigger.rawCondition}
 </p>
 )}
 <div className="flex items-center gap-2 mt-2 flex-wrap">
 <Badge variant={isTriggered ? "default" : isDismissed ? "secondary" : "outline"} className={
 isTriggered
 ? "bg-naya-olive-10 text-naya-olive border-0"
 : isDismissed
 ? "bg-naya-olive-10 text-naya-cream0 "
 : "border-[rgb(var(--ton-jaune-rgb)/0.45)] text-[color:var(--sulphur-texte)] "
 }>
 {isTriggered ? t('strategy.triggered') : isDismissed ? t('strategy.dismissed') : t('strategy.watching')}
 </Badge>
 {tasksToUnlock.length > 0 && (
 <span className="text-[11px] text-naya-olive-55">
 {t('strategy.tasksToUnlockCount', { count: tasksToUnlock.length })}
 </span>
 )}
 {trigger.conditionType && trigger.conditionType !== 'keyword' && (
 <span className="text-[11px] text-naya-olive-35 capitalize">
 {trigger.conditionType}
 </span>
 )}
 {isTriggered && trigger.triggeredAt && (
 <span className="text-[11px] text-naya-olive flex items-center gap-1">
 <Clock className="h-3 w-3" />
 {jourAffiche(trigger.triggeredAt, i18n.language, { day: 'numeric', month: 'short' })}
 </span>
 )}
 </div>
 </div>
 <div className="flex items-center gap-1 flex-shrink-0">
 {tasksToUnlock.length > 0 && (
 <Button size="sm" variant="ghost" onClick={onToggleExpand} className="h-7 w-7 p-0">
 {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
 </Button>
 )}
 {!isTriggered && !isDismissed && (
 <>
 <Button size="sm" variant="ghost" onClick={onStartEdit} className="h-7 w-7 p-0 text-naya-olive-35 hover:text-naya-olive-70">
 <Edit2 className="h-3.5 w-3.5" />
 </Button>
 <Button size="sm" variant="ghost" onClick={onDismiss} className="h-7 w-7 p-0 text-naya-olive-35 hover:text-[color:var(--sulphur-texte)]">
 <X className="h-3.5 w-3.5" />
 </Button>
 </>
 )}
 <Button size="sm" variant="ghost" onClick={onDelete} className="h-7 w-7 p-0 text-naya-olive-35 hover:text-naya-alerte">
 <Trash2 className="h-3.5 w-3.5" />
 </Button>
 </div>
 </div>

 {isExpanded && tasksToUnlock.length > 0 && (
 <div className="mt-3 pt-3 border-t border-naya-olive-10 space-y-2">
 <p className="text-[11px] text-naya-olive-55">
 {t('strategy.tasksToUnlockHeader')}
 </p>
 {tasksToUnlock.map((task, i) => (
 <div key={i} className="flex items-start gap-2 p-2 bg-naya-olive-06 rounded-lg">
 <span className="text-xs mt-0.5 text-naya-olive-35">{i + 1}.</span>
 <div className="flex-1 min-w-0">
 <p className="text-xs text-naya-olive-70">{task.title}</p>
 {task.description && (
 <p className="text-[11px] text-naya-olive-35 mt-0.5 line-clamp-2">{task.description}</p>
 )}
 <div className="flex items-center gap-2 mt-1">
 {task.type && (
 <span className="text-[10px] px-1.5 py-0.5 rounded bg-naya-olive-10 text-naya-olive-55">{task.type}</span>
 )}
 {task.estimatedDuration && (
 <span className="text-[10px] text-naya-olive-35">{t("common.dureeMin", { n: task.estimatedDuration })}</span>
 )}
 </div>
 </div>
 </div>
 ))}
 </div>
 )}
 </CardContent>
 </Card>
 );
}
