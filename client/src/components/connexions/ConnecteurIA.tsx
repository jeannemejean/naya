// Connecteur Naya pour Claude et ChatGPT (Réglages, spec 2026-12-09) : l'adresse à coller dans
// l'application, la marche à suivre, et les applications connectées (Déconnecter).
// N'apparaît que pour une utilisatrice sous CONNECTEUR_USERS.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, PlugZap } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface Application { clientId: string; nom: string; depuis: string; dernier: string }
interface EtatConnecteur { actif: boolean; adresse?: string; applications?: Application[] }
const CLE = "/api/connecteur";

export default function ConnecteurIA() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<EtatConnecteur>({ queryKey: [CLE], throwOnError: false });
  const [copie, setCopie] = useState(false);
  const deconnecter = useMutation({
    mutationFn: (clientId: string) => apiRequest("DELETE", `${CLE}/applications/${encodeURIComponent(clientId)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: [CLE] }),
    onError: () => toast({ title: t("connecteur.echec"), variant: "destructive" }),
  });
  if (!data?.actif || !data.adresse) return null;
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
  const copier = async () => {
    try { await navigator.clipboard.writeText(data.adresse!); setCopie(true); setTimeout(() => setCopie(false), 2000); } catch { /* le champ reste sélectionnable */ }
  };
  return (
    <Card data-testid="connecteur-ia">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><PlugZap className="h-4 w-4" />{t("connecteur.titre")}</CardTitle>
        <CardDescription>{t("connecteur.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t("connecteur.explication")}</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 text-[13px] select-all" data-testid="connecteur-adresse">{data.adresse}</code>
          <Button variant="outline" size="sm" onClick={copier} aria-label={t("connecteur.copier")}>
            {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>{t("connecteur.etapes.claude")}</li>
          <li>{t("connecteur.etapes.chatgpt")}</li>
          <li>{t("connecteur.etapes.autoriser")}</li>
          <li>{t("connecteur.etapes.utiliser")}</li>
        </ol>
        <div className="space-y-2">
          <p className="font-medium">{t("connecteur.applications")}</p>
          {(data.applications ?? []).length === 0
            ? <p className="text-muted-foreground">{t("connecteur.aucune")}</p>
            : (data.applications ?? []).map((a) => (
              <div key={a.clientId} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2" data-testid={`connecteur-app-${a.clientId}`}>
                <div className="min-w-0">
                  <p className="truncate font-medium">{a.nom}</p>
                  <p className="text-[12px] text-muted-foreground">{t("connecteur.depuis", { date: date(a.depuis) })}</p>
                </div>
                <Button variant="outline" size="sm" disabled={deconnecter.isPending} onClick={() => deconnecter.mutate(a.clientId)}>{t("connecteur.deconnecter")}</Button>
              </div>
            ))}
        </div>
      </CardContent>
    </Card>
  );
}
