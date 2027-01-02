// Page « Déposer dans Naya » (connecteur, 9 déc. 2026) : Claude ou ChatGPT donnent ce lien quand ils
// n'ont pas le fichier sous la main. Elle y dépose vidéos, images ou documents, rangés sur la tâche
// ou dans le projet choisi, avec une note. Même chemin que le dépôt d'une tâche (livrables).
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Upload, X } from "lucide-react";
import Sidebar from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { estCleListeLivrables, televerser } from "@/lib/livrables-api";
import { kindDe, lireParams } from "./deposer-logique";

type Etat = { nom: string; statut: "envoi" | "ok" | "erreur"; raison?: string };

export default function DeposerPage({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [params] = useState(() => lireParams(window.location.search));
  const { data: projets = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/projects"], throwOnError: false });
  const [projet, setProjet] = useState<number | null>(params.projet);
  const [note, setNote] = useState(params.note);
  const [etats, setEtats] = useState<Etat[]>([]);
  const [survol, setSurvol] = useState(false);
  const champ = useRef<HTMLInputElement>(null);

  const maj = (i: number, e: Partial<Etat>) => setEtats((l) => l.map((x, j) => (j === i ? { ...x, ...e } : x)));

  const deposer = async (fichiers: File[]) => {
    const debut = etats.length;
    setEtats((l) => [...l, ...fichiers.map((f) => ({ nom: f.name, statut: "envoi" as const }))]);
    await Promise.all(fichiers.map(async (f, k) => {
      const i = debut + k;
      const kind = kindDe(f.type || "");
      if (!kind) return maj(i, { statut: "erreur", raison: t("depot.typeRefuse") });
      try {
        const { url } = await televerser(kind, f);
        await apiRequest("POST", "/api/livrables", {
          taskId: params.tache, projectId: params.tache ? null : projet, kind, url,
          content: note.trim() || null, fileName: f.name, mimeType: f.type, size: f.size,
        });
        maj(i, { statut: "ok" });
      } catch (e: any) {
        maj(i, { statut: "erreur", raison: e?.message === "file_too_large" ? t("depot.tropLourd") : t("depot.echec") });
      }
    }));
    qc.invalidateQueries({ predicate: (q) => estCleListeLivrables(q.queryKey) });
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="flex-1 overflow-y-auto px-4 pb-32 pt-6 sm:px-6 sm:pb-10">
        <div className="mx-auto max-w-xl space-y-5">
          <header className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("depot.titre")}</h1>
            <p className="text-[14px] text-muted-foreground">{t("depot.sousTitre")}</p>
          </header>

          {params.tache ? (
            <p className="rounded-xl bg-muted p-3 text-[14px]">{t("depot.surTache")}</p>
          ) : (
            <label className="block space-y-1 text-[14px]">
              <span className="font-medium">{t("depot.projet")}</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={projet ?? ""}
                onChange={(e) => setProjet(e.target.value ? Number(e.target.value) : null)}
                data-testid="depot-projet"
              >
                <option value="">{t("depot.projetActif")}</option>
                {projets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}

          <label className="block space-y-1 text-[14px]">
            <span className="font-medium">{t("depot.note")}</span>
            <textarea
              className="min-h-[72px] w-full rounded-md border bg-background px-3 py-2"
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("depot.notePlaceholder")}
            />
          </label>

          <div
            role="button"
            tabIndex={0}
            onClick={() => champ.current?.click()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") champ.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
            onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); void deposer(Array.from(e.dataTransfer.files)); }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center ${survol ? "border-primary bg-primary/5" : "border-border"}`}
            data-testid="depot-zone"
          >
            <Upload className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="text-[14px] font-medium">{t("depot.zone")}</p>
            <p className="text-[12px] text-muted-foreground">{t("depot.limites")}</p>
            <input
              ref={champ}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; if (l.length) void deposer(l); }}
            />
          </div>

          {etats.length > 0 && (
            <ul className="space-y-2" aria-live="polite">
              {etats.map((e, i) => (
                <li key={i} className="flex items-center gap-2 rounded-md border px-3 py-2 text-[14px]">
                  {e.statut === "envoi" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {e.statut === "ok" && <Check className="h-4 w-4 text-[color:var(--accord-coche)]" aria-hidden />}
                  {e.statut === "erreur" && <X className="h-4 w-4 text-destructive" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate">{e.nom}</span>
                  <span className="text-muted-foreground">
                    {e.statut === "envoi" ? t("depot.envoi") : e.statut === "ok" ? t("depot.range") : e.raison}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {etats.some((e) => e.statut === "ok") && (
            <Button variant="outline" onClick={() => setEtats([])}>{t("depot.encore")}</Button>
          )}
        </div>
      </main>
    </div>
  );
}
