// Les clients suivis dans un projet. Sorti de la fiche projet, à l'identique.
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { fetchJson } from "@/lib/fetchJson";
import { Plus, CheckCircle2, Circle, Loader2 } from "lucide-react";
import type { Client, Task } from "@shared/schema";

const createClientSchema = (t: (k: string) => string) => z.object({
 name: z.string().min(1, t('projectsPage.validation.clientNameRequired')),
 contactName: z.string().optional(),
 email: z.string().email(t('projectsPage.validation.invalidEmail')).optional().or(z.literal("")),
 lifecycleStage: z.string().default("active"),
 urgencyLevel: z.string().default("medium"),
});

export default function ClientsDuProjet({ project }: { project: { id: number } }) {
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
 client.urgencyLevel === 'critical' ? 'bg-[rgb(var(--ton-rose-rgb)/0.12)]0' :
 client.urgencyLevel === 'high' ? 'bg-[rgb(var(--ton-jaune-rgb)/0.12)]0' :
 client.urgencyLevel === 'medium' ? 'bg-[rgb(var(--ton-bleu-rgb)/0.12)]0' : 'bg-naya-olive-060'
 }`}>
 {client.urgencyLevel}
 </Badge>
 </div>
 </div>
 </CardHeader>
 {isExpanded && (
 <CardContent className="p-4 pt-0 border-t bg-[color:var(--voile-fort-50)] ">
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
