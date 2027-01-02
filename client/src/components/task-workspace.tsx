import { COULEUR_PROJET_DEFAUT } from "@/lib/couleurs-projet";
import { EquipeDansTache } from "@/components/equipe/EquipeDansTache";
import { demanderResultat } from "@/lib/equipe";
import { ilYA } from "@/lib/date-affichee";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { raisonRefusTache } from "@/lib/refus-tache";
import { suiteGeste } from "@/lib/suite-geste";
import { useToast } from "@/hooks/use-toast";
import { ChevronDown, ChevronRight, Clock, Trash2, CalendarClock, ExternalLink, ThumbsDown, Pencil, Check, Undo2 } from "lucide-react";
import TaskEditDialog from "@/components/task-edit-dialog";
import TaskFeedbackModal from "@/components/task-feedback-modal";
import { estEvenementAgenda } from "@/lib/agenda-api";
import { useRefuserTache } from "@/hooks/useRefuserTache";
import { Link } from "wouter";
import { lienInterneDeTache } from "@/lib/lien-tache";
import { useTranslation } from "react-i18next";
import LivrablesSection from "@/components/livrables/LivrablesSection";
import { TacheAtelier, ValiderVideo, estTacheAtelier } from "@/components/atelier/TacheAtelier";
import { FinirSurTelephone } from "@/components/atelier/FinirSurTelephone";
import ReelsATourner from "@/components/tournage/ReelsATourner";
import { estTacheDeTournage } from "@shared/tournage";
import type { Task, Project, TaskWorkspaceEntry } from "@shared/schema";

interface TaskWorkspaceProps {
 task: Task | null;
 project: Project | null;
 open: boolean;
 onClose: () => void;
 onDeleted?: () => void;
 focusLivrables?: boolean;
 onFaitHorsNaya?: () => void;
 // Coche / décoche la tâche (même chemin instantané que la case du planning).
 onBasculer?: (task: Task) => void;
}

export default function TaskWorkspace({ task, project, open, onClose, onDeleted, focusLivrables = false, onFaitHorsNaya, onBasculer }: TaskWorkspaceProps) {
 const { t, i18n } = useTranslation();
 const queryClient = useQueryClient();
 const { toast } = useToast();

 const [refusOuvert, setRefusOuvert] = useState(false);
 const [editionOuverte, setEditionOuverte] = useState(false);
 // Titre modifié depuis ce panneau : la tâche reçue en prop est une copie figée du parent.
 const [titreEdite, setTitreEdite] = useState<{ id: number; title: string; description?: string | null } | null>(null);
 const titreAffiche = titreEdite && task && titreEdite.id === task.id ? titreEdite.title : task?.title;
 const refuserMutation = useRefuserTache(() => { setRefusOuvert(false); onClose(); });
 const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
 const [showReschedule, setShowReschedule] = useState(false);
 const [rescheduleDate, setRescheduleDate] = useState("");
 const [rescheduleTime, setRescheduleTime] = useState("");

 const deleteMutation = useMutation({
 mutationFn: async () => {
 const res = await apiRequest("DELETE", `/api/tasks/${task!.id}`);
 if (!res.ok) throw new Error("Failed to delete task");
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 toast({ title: "Tâche supprimée" });
 onDeleted?.();
 onClose();
 },
 onError: () => {
 toast({ title: "Erreur", description: "Impossible de supprimer la tâche.", variant: "destructive" });
 },
 });

 const rescheduleMutation = useMutation({
 mutationFn: async () => {
 const body: Record<string, string> = { scheduledDate: rescheduleDate };
 if (rescheduleTime) {
 body.scheduledTime = rescheduleTime;
 const [h, m] = rescheduleTime.split(":").map(Number);
 const endMin = h * 60 + m + (task?.estimatedDuration || 30);
 body.scheduledEndTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
 }
 const res = await apiRequest("PATCH", `/api/tasks/${task!.id}`, body);
 if (!res.ok) throw new Error("Failed to reschedule task");
 return res.json();
 },
 onSuccess: (recu) => {
 queryClient.invalidateQueries({ queryKey: ['/api/tasks'] });
 queryClient.invalidateQueries({ queryKey: ['/api/tasks/range'] });
 const suite = suiteGeste(t, i18n.language, { jour: rescheduleDate, heure: rescheduleTime || null }, recu);
 toast({ title: "Tâche reprogrammée", ...(suite ? { description: suite } : {}) });
 setShowReschedule(false);
 onClose();
 },
 onError: (e) => {
 toast({ title: t('common.error'), description: raisonRefusTache(t, e), variant: "destructive" });
 },
 });

 // La tâche reçue est une copie figée : l'état « réalisée » se suit ici, au clic.
 const [faite, setFaite] = useState(false);
 const basculer = () => {
 if (!task || !onBasculer) return;
 setFaite(v => !v);
 onBasculer(task);
 if (!faite) demanderResultat(queryClient, task as any);
 };

 // Reset action states when task changes
 useEffect(() => {
 setFaite(!!task?.completed);
 setShowDeleteConfirm(false);
 setShowReschedule(false);
 setRescheduleDate(task?.scheduledDate || "");
 setRescheduleTime(task?.scheduledTime || "");
 }, [task?.id]);

 // Une seule zone de rendu : « Ce que tu as produit » (LivrablesSection). L'ancien
 // éditeur à onglets (Stratégie / Écrire / Planifier…) doublait cette zone et créait un
 // second brouillon dans le calendrier, à côté du post de la tâche. Ses notes déjà
 // enregistrées restent lisibles plus bas.
 const ICONES_NOTES: Record<string, string> = { strategy: "◆", writing: "—", planning: "▷", reflection: "◯", research: "◇" };
 const [expandedEntry, setExpandedEntry] = useState<number | null>(null);

 const { data: entries = [] } = useQuery<TaskWorkspaceEntry[]>({
 queryKey: ['/api/tasks', task?.id, 'workspace'],
 queryFn: () => fetchJson<TaskWorkspaceEntry[]>(`/api/tasks/${task!.id}/workspace`),
 enabled: !!task && open,
 throwOnError: false, // d'anciennes notes illisibles ne doivent pas fermer la tâche
 });

 // Quand on arrive pour déposer un livrable, on amène la section à l'écran.
 useEffect(() => {
 if (open && focusLivrables) {
 document.getElementById("livrables-section")?.scrollIntoView({ block: "start" });
 }
 }, [open, focusLivrables]);

 return (
 <>
 <Sheet
 open={open}
 onOpenChange={(v) => { if (!v) onClose(); }}
 >
 <SheetContent side="right" className="w-full sm:max-w-[580px] flex flex-col p-0 overflow-hidden">
 <SheetHeader className="px-5 pt-5 pb-3 border-b border-naya-olive-18 flex-shrink-0">
 <div className="flex items-start gap-3">
 <div className="flex-1 min-w-0">
 <SheetTitle className="text-base text-foreground leading-snug">
 {titreAffiche ?? t('taskWorkspace.defaultTitle')}
 </SheetTitle>
 {project && (
 <div className="flex items-center gap-1.5 mt-1">
 <span
 className="inline-block w-2 h-2 rounded-full flex-shrink-0"
 style={{ backgroundColor: project.color || COULEUR_PROJET_DEFAUT }}
 />
 <span className="text-xs text-naya-cream0 ">{project.name}</span>
 </div>
 )}
 </div>
 {/* Actions rapides */}
 <div className="flex items-center gap-1 flex-shrink-0">
 {task && !estEvenementAgenda(task as any) && (
 <button
 onClick={() => setEditionOuverte(true)}
 aria-label={t('taskEdit.edit')}
 title={t('taskEdit.edit')}
 className="p-1.5 rounded-md text-naya-olive-35 hover:text-[color:var(--salvia-texte)] hover:bg-naya-olive-06 transition-colors"
 >
 <Pencil className="h-4 w-4" />
 </button>
 )}
 {!estEvenementAgenda((task ?? {}) as any) && !(task as any)?.completed && (
 <button
 onClick={() => setRefusOuvert(true)}
 disabled={refuserMutation.isPending}
 aria-label={t('taskFeedback.refuse')}
 title={t('taskFeedback.refuse')}
 className="p-1.5 rounded-md text-naya-olive-35 hover:text-[color:var(--mauve-texte)] hover:bg-[rgb(var(--ton-rose-rgb)/0.12)] transition-colors disabled:opacity-50"
 >
 <ThumbsDown className="h-4 w-4" />
 </button>
 )}
 <button
 onClick={() => { setShowReschedule(v => !v); setShowDeleteConfirm(false); }}
 className="p-1.5 rounded-md text-naya-olive-35 hover:text-[color:var(--salvia-texte)] hover:bg-naya-olive-06 transition-colors"
 title="Reprogrammer"
 >
 <CalendarClock className="h-4 w-4" />
 </button>
 <button
 onClick={() => { setShowDeleteConfirm(v => !v); setShowReschedule(false); }}
 className="p-1.5 rounded-md text-naya-olive-35 hover:text-[color:var(--erreur-texte)] hover:bg-[rgb(var(--ton-rose-rgb)/0.12)] transition-colors"
 title="Supprimer"
 >
 <Trash2 className="h-4 w-4" />
 </button>
 </div>
 </div>

 {/* Reprogrammer */}
 {showReschedule && (
 <div className="mt-3 p-3 bg-naya-olive-06 rounded-lg border border-naya-olive-18 space-y-2">
 <p className="text-xs font-medium text-[color:var(--salvia-texte)] ">Reprogrammer</p>
 <div className="flex gap-2">
 <input
 type="date"
 value={rescheduleDate}
 onChange={e => setRescheduleDate(e.target.value)}
 className="flex-1 text-xs px-2 py-1.5 rounded-md border border-naya-olive-18 bg-white text-naya-olive-70 "
 />
 <input
 type="time"
 value={rescheduleTime}
 onChange={e => setRescheduleTime(e.target.value)}
 className="w-24 text-xs px-2 py-1.5 rounded-md border border-naya-olive-18 bg-white text-naya-olive-70 "
 />
 </div>
 <div className="flex gap-2 justify-end">
 <button onClick={() => setShowReschedule(false)} className="text-xs text-naya-cream0 hover:text-naya-olive-70 px-2 py-1">Annuler</button>
 <button
 onClick={() => rescheduleMutation.mutate()}
 disabled={!rescheduleDate || rescheduleMutation.isPending}
 className="text-xs px-3 py-1 bg-naya-olive text-white rounded-md hover:bg-naya-olive disabled:opacity-50 transition-colors"
 >
 {rescheduleMutation.isPending ? "..." : "Confirmer"}
 </button>
 </div>
 </div>
 )}

 {/* Confirmation suppression */}
 {showDeleteConfirm && (
 <div className="mt-3 p-3 bg-[rgb(var(--ton-rose-rgb)/0.12)] rounded-lg border border-[rgb(var(--ton-rose-rgb)/0.35)] ">
 <p className="text-xs text-[color:var(--erreur-texte)] mb-2">Supprimer cette tâche définitivement ?</p>
 <div className="flex gap-2 justify-end">
 <button onClick={() => setShowDeleteConfirm(false)} className="text-xs text-naya-cream0 hover:text-naya-olive-70 px-2 py-1">Annuler</button>
 <button
 onClick={() => deleteMutation.mutate()}
 disabled={deleteMutation.isPending}
 className="text-xs px-3 py-1 bg-naya-alerte text-white rounded-md hover:bg-naya-alerte disabled:opacity-50 transition-colors"
 >
 {deleteMutation.isPending ? "..." : "Supprimer"}
 </button>
 </div>
 </div>
 )}
 </SheetHeader>

 <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
 {/* Tout le contenu défile d'un bloc : une longue consigne poussait le dépôt et « Tâche réalisée »
     hors de l'écran, sans rien pour les atteindre. */}
 <div className="flex-1 min-h-0 overflow-y-auto">
 {task && estTacheAtelier(task as any) && <TacheAtelier task={task as any} onClose={onClose} />}
 {!estTacheAtelier(task as any) && lienInterneDeTache(task as any) && (
 <div className="px-5 pt-3">
 <Link
 href={lienInterneDeTache(task as any)!}
 onClick={onClose}
 className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-naya-olive-10 text-[color:var(--salvia-texte)] hover:bg-naya-olive-18 transition-colors"
 >
 <ExternalLink className="h-3 w-3" />
 {t('taskWorkspace.openAction')}
 </Link>
 </div>
 )}
 {task?.source === 'campaign' && (
 <div className="flex items-center gap-2 px-5 pt-3 flex-wrap">
 <span className="text-[10px] px-2 py-0.5 rounded-full bg-[rgb(var(--ton-jaune-rgb)/0.20)] text-[color:var(--sulphur-texte)] flex items-center gap-1">
 ◆ {t('taskWorkspace.fromCampaign')}
 </span>
 {(task as any).campaignId && (
 <Link
 href={`/content-calendar?campaignId=${(task as any).campaignId}`}
 className="text-[10px] px-2 py-0.5 rounded-full bg-naya-olive-10 text-[color:var(--salvia-texte)] flex items-center gap-1 hover:bg-naya-olive-18 transition-colors cursor-pointer"
 >
 <ExternalLink className="h-2.5 w-2.5" />
 {t('taskWorkspace.voirLePost')}
 </Link>
 )}
 </div>
 )}
 {task?.description?.trim() && (
 <div className="px-5 pt-3">
 <div className="bg-naya-olive-06 rounded-lg px-3 py-2.5 border border-naya-olive-18 ">
 <p className="text-[10px] text-naya-olive-35 mb-1">
 {t('taskWorkspace.taskBrief')}
 </p>
 <p className="text-xs text-naya-olive-70 leading-relaxed">
 {task.description}
 </p>
 </div>
 </div>
 )}
 {task && !estTacheAtelier(task as any) && !estEvenementAgenda(task as any) && <EquipeDansTache key={task.id} tache={task as any} />}
 {/* Séance de tournage : les scripts des prochains Reels à tourner. */}
 {task && estTacheDeTournage(task as any) && (
 <div className="px-5 pt-3"><ReelsATourner tacheId={task.id} /></div>
 )}
 {/* Tâche « Publier — … » à finir sur le téléphone (lot 10) : légende, hashtags, médias. */}
 {task && <FinirSurTelephone actionData={(task as any).actionData} />}
 {task && <ValiderVideo task={task as any} />}
 {task && !estTacheAtelier(task as any) && (
 <div id="livrables-section" className="px-5 py-3">
 <LivrablesSection taskId={task.id} focus={focusLivrables} onFaitHorsNaya={onFaitHorsNaya} />
 </div>
 )}
 </div>

 {entries.length > 0 && (
 <div className="flex-shrink-0 border-t border-naya-olive-18 max-h-60 overflow-y-auto">
 <div className="px-5 py-2.5">
 <p className="text-xs text-naya-cream0 mb-2">
 {t('taskWorkspace.previousNotes')}
 </p>
 <div className="space-y-1.5">
 {entries.map(entry => {
  const isExpanded = expandedEntry === entry.id;
 return (
 <div
 key={entry.id}
 className="border border-naya-olive-18 rounded-lg overflow-hidden"
 >
 <button
 onClick={() => setExpandedEntry(isExpanded ? null : entry.id)}
 className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-naya-olive-06 :bg-naya-olive/50 transition-colors"
 >
 <span className="text-xs">{ICONES_NOTES[entry.type] ?? '—'}</span>
 <span className="flex-1 text-xs text-naya-olive-70 truncate">
 {entry.title || entry.content.slice(0, 50) || t('taskWorkspace.untitledNote')}
 </span>
 <span className="text-[10px] text-naya-olive-35 flex items-center gap-0.5 flex-shrink-0">
 <Clock className="h-2.5 w-2.5" />
 {ilYA(entry.createdAt, i18n.language)}
 </span>
 {isExpanded
 ? <ChevronDown className="h-3 w-3 text-naya-olive-35" />
 : <ChevronRight className="h-3 w-3 text-naya-olive-35" />}
 </button>
 {isExpanded && (
 <div className="px-3 pb-2.5 pt-1 bg-naya-olive-06 border-t border-naya-olive-10 ">
 <p className="text-xs text-naya-olive-55 whitespace-pre-wrap leading-relaxed">
 {entry.content}
 </p>
 </div>
 )}
 </div>
 );
 })}
 </div>
 </div>
 </div>
 )}
 {task && onBasculer && (
 <div className="flex-shrink-0 border-t border-naya-olive-18 px-5 py-3">
 {faite ? (
 <div className="flex items-center justify-between gap-3">
 <span className="inline-flex items-center gap-1.5 text-sm text-naya-olive-55 line-through">
 <Check className="h-4 w-4" />
 {t('taskWorkspace.realisee')}
 </span>
 <button
 onClick={basculer}
 className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-naya-olive-55 hover:text-naya-olive-70 hover:bg-naya-olive-06 transition-colors"
 >
 <Undo2 className="h-3.5 w-3.5" />
 {t('taskWorkspace.annulerRealisee')}
 </button>
 </div>
 ) : (
 <button
 onClick={basculer}
 className="w-full inline-flex items-center justify-center gap-2 text-sm font-medium px-4 py-2.5 rounded-lg bg-naya-olive text-white hover:opacity-90 transition-opacity"
 >
 <Check className="h-4 w-4" />
 {t('taskWorkspace.marquerRealisee')}
 </button>
 )}
 </div>
 )}
 </div>
 </SheetContent>
 </Sheet>
 <TaskFeedbackModal
 mode="refuser"
 task={task}
 open={refusOuvert}
 onClose={() => setRefusOuvert(false)}
 onConfirm={(_type, reason, freeText) => {
 if (!task) return;
 refuserMutation.mutate({ taskId: task.id, reason, freeText });
 }}
 isPending={refuserMutation.isPending}
 />
 <TaskEditDialog
 task={task ? (titreEdite && titreEdite.id === task.id ? { ...task, ...titreEdite } : task) : null}
 open={editionOuverte}
 onClose={() => setEditionOuverte(false)}
 onSaved={(saved) => setTitreEdite({ id: saved.id, title: saved.title, description: saved.description ?? null })}
 />
 </>
 );
}
