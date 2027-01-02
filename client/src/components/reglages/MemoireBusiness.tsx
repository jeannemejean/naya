// La mémoire du business : ce que Naya doit savoir et garder. Sorti de la page Stratégie, à l'identique.
import { jourAffiche } from "@/lib/date-affichee";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Edit2, Loader2, RefreshCw, BookOpen, Archive } from "lucide-react";
import type { BusinessMemory } from "@shared/schema";

const MEMORY_TYPES = [
 { value: 'decision', label: 'Decision', icon: '—', color: 'bg-[rgb(var(--ton-bleu-rgb)/0.20)] text-[color:var(--salvia-texte)] ' },
 { value: 'lesson', label: 'Lesson', icon: '◇', color: 'bg-[rgb(var(--ton-jaune-rgb)/0.20)] text-[color:var(--sulphur-texte)] ' },
 { value: 'pivot', label: 'Pivot', icon: '▷', color: 'bg-[rgb(var(--ton-rose-rgb)/0.20)] text-[color:var(--mauve-texte)] ' },
 { value: 'milestone', label: 'Milestone', icon: '◆', color: 'bg-naya-olive-10 text-naya-olive ' },
 { value: 'observation', label: 'Observation', icon: '◯', color: 'bg-naya-olive-10 text-naya-olive-55 ' },
];

export default function MemoireBusiness() {
 const queryClient = useQueryClient();
 const { toast } = useToast();
 const { t, i18n } = useTranslation();
 const [newContent, setNewContent] = useState('');
 const [newType, setNewType] = useState('observation');
 const [showArchived, setShowArchived] = useState(false);
 const [editingId, setEditingId] = useState<number | null>(null);
 const [editContent, setEditContent] = useState('');
 const [editType, setEditType] = useState('');

 const { data: memories = [], isLoading } = useQuery<BusinessMemory[]>({
 queryKey: ['/api/memory', showArchived ? 'all' : 'active'],
 queryFn: () => {
 const params = showArchived ? '?archived=all' : '';
 return fetchJson<BusinessMemory[]>(`/api/memory${params}`);
 },
 });

 const createMutation = useMutation({
 mutationFn: async (data: { type: string; content: string }) => {
 const res = await apiRequest('POST', '/api/memory', data);
 return res.json();
 },
 onSuccess: () => {
 setNewContent('');
 setNewType('observation');
 queryClient.invalidateQueries({ queryKey: ['/api/memory'] });
 toast({ title: t('strategy.memorySaved') });
 },
 onError: () => toast({ title: t('strategy.failedToSaveMemory'), variant: "destructive" }),
 });

 const archiveMutation = useMutation({
 mutationFn: async (id: number) => {
 const res = await apiRequest('DELETE', `/api/memory/${id}`);
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/memory'] });
 toast({ title: t('strategy.memoryArchived') });
 },
 });

 const restoreMutation = useMutation({
 mutationFn: async (id: number) => {
 const res = await apiRequest('PATCH', `/api/memory/${id}`, { archived: false });
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ['/api/memory'] });
 toast({ title: t('strategy.memoryRestored') });
 },
 });

 const editMutation = useMutation({
 mutationFn: async ({ id, type, content }: { id: number; type: string; content: string }) => {
 const res = await apiRequest('PATCH', `/api/memory/${id}`, { type, content });
 return res.json();
 },
 onSuccess: () => {
 setEditingId(null);
 queryClient.invalidateQueries({ queryKey: ['/api/memory'] });
 toast({ title: t('strategy.memoryUpdated') });
 },
 onError: () => toast({ title: t('strategy.failedToUpdateMemory'), variant: "destructive" }),
 });

 const startEdit = (mem: BusinessMemory) => {
 setEditingId(mem.id);
 setEditContent(mem.content);
 setEditType(mem.type);
 };

 const cancelEdit = () => {
 setEditingId(null);
 setEditContent('');
 setEditType('');
 };

 const saveEdit = () => {
 if (!editingId || !editContent.trim()) return;
 editMutation.mutate({ id: editingId, type: editType, content: editContent.trim() });
 };

 const handleSubmit = () => {
 if (!newContent.trim()) return;
 createMutation.mutate({ type: newType, content: newContent.trim() });
 };

 const typeConfig = (type: string) => MEMORY_TYPES.find(t => t.value === type) || MEMORY_TYPES[4];

 return (
 <Card className=" ">
 <CardHeader className="pb-3">
 <div className="flex items-center justify-between">
 <CardTitle className="text-sm text-foreground flex items-center gap-2">
 <BookOpen className="h-4 w-4 text-primary" />
 {t('strategy.businessMemory')}
 </CardTitle>
 <button
 onClick={() => setShowArchived(!showArchived)}
 className="text-[11px] text-naya-olive-35 hover:text-naya-olive-55 :text-naya-olive-18 transition-colors"
 >
 {showArchived ? t('strategy.hideArchived') : t('strategy.showArchived')}
 </button>
 </div>
 <p className="text-xs text-naya-olive-35 mt-1">
 {t('strategy.memoryDescription')}
 </p>
 </CardHeader>
 <CardContent className="space-y-4">
 <div className="space-y-2">
 <div className="flex gap-2">
 <Select value={newType} onValueChange={setNewType}>
 <SelectTrigger className="w-[140px] h-9 text-xs">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {MEMORY_TYPES.map(mt => (
 <SelectItem key={mt.value} value={mt.value}>
 <span className="flex items-center gap-1.5">
 <span>{mt.icon}</span>
 <span>{t(`strategy.memoryTypes.${mt.value}`)}</span>
 </span>
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 <Textarea
 value={newContent}
 onChange={e => setNewContent(e.target.value)}
 placeholder={t('strategy.memoryPlaceholder')}
 className="flex-1 min-h-[36px] max-h-[80px] text-sm resize-none py-2"
 onKeyDown={e => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 handleSubmit();
 }
 }}
 />
 <Button
 size="sm"
 onClick={handleSubmit}
 disabled={!newContent.trim() || createMutation.isPending}
 className="self-start"
 >
 {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
 </Button>
 </div>
 </div>

 {isLoading ? (
 <div className="space-y-2">
 {[1, 2].map(i => <div key={i} className="h-14 bg-naya-olive-10 rounded animate-pulse" />)}
 </div>
 ) : memories.length === 0 ? (
 <div className="text-center py-6">
 <BookOpen className="h-8 w-8 text-naya-olive-18 mx-auto mb-2" />
 <p className="text-sm text-naya-olive-55">{t('strategy.noMemoriesYet')}</p>
 <p className="text-xs text-naya-olive-35 mt-1">
 {t('strategy.recordDecisions')}
 </p>
 </div>
 ) : (
 <div className="space-y-2 max-h-[400px] overflow-y-auto">
 {memories.map((mem: BusinessMemory) => {
 const cfg = typeConfig(mem.type);
 const isEditing = editingId === mem.id;
 return (
 <div
 key={mem.id}
 className={`flex items-start gap-2.5 p-3 rounded-lg border transition-colors ${
 mem.archived
 ? 'bg-[color:var(--voile-fort-50)] border-[color:var(--voile-fort-50b)] opacity-60'
 : 'bg-naya-olive-06 border-naya-olive-18'
 }`}
 >
 {isEditing ? (
 <div className="flex-1 space-y-2">
 <div className="flex gap-2">
 <Select value={editType} onValueChange={setEditType}>
 <SelectTrigger className="w-[130px] h-8 text-xs">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {MEMORY_TYPES.map(mt => (
 <SelectItem key={mt.value} value={mt.value}>
 <span className="flex items-center gap-1.5">
 <span>{mt.icon}</span>
 <span>{t(`strategy.memoryTypes.${mt.value}`)}</span>
 </span>
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <Textarea
 value={editContent}
 onChange={e => setEditContent(e.target.value)}
 className="min-h-[60px] text-sm resize-none"
 onKeyDown={e => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 saveEdit();
 }
 if (e.key === 'Escape') cancelEdit();
 }}
 />
 <div className="flex gap-2">
 <Button size="sm" onClick={saveEdit} disabled={editMutation.isPending} className="h-7 text-xs">
 {editMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : t('common.save')}
 </Button>
 <Button size="sm" variant="ghost" onClick={cancelEdit} className="h-7 text-xs">{t('common.cancel')}</Button>
 </div>
 </div>
 ) : (
 <>
 <span className="text-sm flex-shrink-0 mt-0.5">{cfg.icon}</span>
 <div className="flex-1 min-w-0">
 <p className="text-sm text-naya-olive-70">{mem.content}</p>
 <div className="flex items-center gap-2 mt-1.5">
 <span className={`text-[10px] px-1.5 py-0.5 rounded ${cfg.color}`}>
 {t(`strategy.memoryTypes.${mem.type}`)}
 </span>
 <span className="text-[10px] text-naya-olive-35 ">
 {jourAffiche(mem.createdAt, i18n.language, { day: 'numeric', month: 'short' })}
 </span>
 </div>
 </div>
 <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
 {!mem.archived && (
 <button
 onClick={() => startEdit(mem)}
 className="text-naya-olive-18 hover:text-primary :text-primary transition-colors"
 title={t('affichage.modifier')}
 >
 <Edit2 className="h-3.5 w-3.5" />
 </button>
 )}
 {mem.archived ? (
 <button
 onClick={() => restoreMutation.mutate(mem.id)}
 className="text-naya-olive-18 hover:text-primary :text-primary transition-colors"
 title={t('strategy.restaurer')}
 >
 <RefreshCw className="h-3.5 w-3.5" />
 </button>
 ) : (
 <button
 onClick={() => archiveMutation.mutate(mem.id)}
 className="text-naya-olive-18 hover:text-naya-sulphur :text-naya-sulphur transition-colors"
 title={t('strategy.archiver')}
 >
 <Archive className="h-3.5 w-3.5" />
 </button>
 )}
 </div>
 </>
 )}
 </div>
 );
 })}
 </div>
 )}
 </CardContent>
 </Card>
 );
}
