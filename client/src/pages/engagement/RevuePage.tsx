// Chantier C : la revue de la semaine, en atelier. Une case devant chaque personne, ses messages
// déjà écrits et modifiables sur place, la campagne qu'on peut changer ; puis valider la sélection.
// Valider n'envoie rien : la page mène ensuite à la campagne, où l'envoi se lance à la main.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import Sidebar from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { RegistreSauvegardes, basculer, etatInitial, nouvellesCoches, libelleBouton, libelleOrigine, type BilanRevue, type LigneRevue, type MessageRevue } from "./revue-logique";
import SuiteRevue from "./SuiteRevue";

type Vue = { personnes: LigneRevue[]; campagnes: { id: number; nom: string }[] };
const CLE = ["/api/engagement/revue"];

function Message({ leadId, m, registre }: { leadId: number; m: MessageRevue; registre: RegistreSauvegardes }) {
  const { t } = useTranslation();
  const [texte, setTexte] = useState(m.texte);
  const [enregistre, setEnregistre] = useState(false);
  const sauver = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/leads/${leadId}`, m.canal === "linkedin" ? { linkedinMessage: texte } : { emailMessage: texte }),
    onSuccess: () => setEnregistre(true),
  });
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <span className="font-medium uppercase tracking-wide">{t(`engagement.message.${m.canal}`)}</span>
        {m.aRevoir && !enregistre && <span className="rounded-full bg-[color:var(--task-sulphur)] px-2 py-0.5 text-[color:var(--task-sulphur-text)]">{t("engagement.aRevoir")}</span>}
        {enregistre && <span role="status">{t("engagement.enregistre")}</span>}
      </div>
      <Textarea
        value={texte}
        onChange={(e) => { setTexte(e.target.value); setEnregistre(false); }}
        onBlur={() => { if (texte.trim() && texte !== m.texte) registre.ajouter(sauver.mutateAsync()); }}
        className="min-h-[110px] text-[14px]"
        aria-label={t(`engagement.message.${m.canal}`)}
      />
    </div>
  );
}

export default function RevuePage({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery<Vue>({ queryKey: CLE, retry: false });
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [campagnes, setCampagnes] = useState<Record<number, number>>({});
  const [fait, setFait] = useState<BilanRevue | null>(null);
  const registre = useRef(new RegistreSauvegardes()).current;
  useEffect(() => { if (data) setCoches(etatInitial(data.personnes)); }, [data]);

  const valider = useMutation({
    mutationFn: async () => {
      // Un message en cours de frappe s'enregistre d'abord : c'est ce texte-là qu'elle valide.
      (document.activeElement as HTMLElement | null)?.blur?.();
      await registre.attendre();
      return (await apiRequest("POST", "/api/engagement/revue/valider", { retenus: [...coches], campagnes })).json();
    },
    onSuccess: (r: BilanRevue) => {
      setCampagnes({});
      setFait(r);
      qc.invalidateQueries({ queryKey: CLE });
      qc.invalidateQueries({ queryKey: ["/api/tasks/range"] });
      // La campagne ouverte juste après doit déjà compter les personnes retenues.
      qc.invalidateQueries({ queryKey: ["/api/leads"] });
    },
  });

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="flex-1 overflow-y-auto px-4 pb-32 pt-6 sm:px-6 sm:pb-10">
        <div className="mx-auto max-w-2xl space-y-5">
          <header className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t("engagement.titre")}{data?.personnes.length ? ` (${data.personnes.length})` : ""}
            </h1>
            <p className="text-[14px] text-muted-foreground">{t("engagement.intro")}</p>
          </header>
          {isLoading && <Skeleton className="h-40 w-full" />}
          {isError && <p className="text-muted-foreground">{t("engagement.erreur")}</p>}
          {fait && <SuiteRevue bilan={fait} />}
          {data && data.personnes.length === 0 && !fait && <p className="text-muted-foreground">{t("engagement.vide")}</p>}

          {data?.personnes.map((p) => {
            const coche = coches.has(p.id);
            return (
              <article key={p.id} className={`rounded-xl border bg-card p-4 transition-colors ${coche ? "border-primary" : "border-border"}`}>
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={coche}
                    disabled={p.dejaValide}
                    onChange={() => setCoches((s) => basculer(s, p.id))}
                    aria-label={t("engagement.cocher", { nom: p.nom ?? "" })}
                    className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
                  />
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <h2 className="text-[16px] font-semibold text-foreground">{p.nom}</h2>
                        {p.profilUrl && (
                          <a href={p.profilUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-muted-foreground underline-offset-2 hover:underline">
                            {t("engagement.profil")} <ExternalLink className="h-3 w-3" aria-hidden />
                          </a>
                        )}
                        {p.dejaValide && <span className="text-[12px] text-muted-foreground">{t("engagement.dejaValide")}</span>}
                      </div>
                      {p.titre && <p className="break-words text-[13px] text-muted-foreground">{p.titre}</p>}
                      <p className="mt-1 text-[13px] text-foreground">{libelleOrigine(p, t)}</p>
                      {p.postExtrait && <p className="mt-1 break-words text-[13px] italic text-muted-foreground line-clamp-2">« {p.postExtrait} »</p>}
                    </div>
                    {p.raison && (
                      <p className="text-[13px] text-foreground">
                        <span className="font-medium">{t("engagement.raison")} : </span>{p.raison}
                      </p>
                    )}
                    <label className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                      {t("engagement.campagne")}
                      <select
                        value={campagnes[p.id] ?? p.campagneId ?? ""}
                        onChange={(e) => setCampagnes((c) => ({ ...c, [p.id]: Number(e.target.value) }))}
                        disabled={p.dejaValide}
                        className="max-w-full rounded-md border border-border bg-background px-2 py-1 text-[13px] text-foreground"
                      >
                        {data.campagnes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                      </select>
                    </label>
                    {p.messages.map((m) => <Message key={`${p.leadId}-${m.canal}-${m.texte.length}`} leadId={p.leadId} m={m} registre={registre} />)}
                  </div>
                </div>
              </article>
            );
          })}
          {data && data.personnes.length > 0 && (
            // Ordinateur : collé en bas de l'écran pendant le défilement. Téléphone : en fin de liste,
            // la barre de navigation occupe le bas de l'écran.
            <div className="flex sm:sticky sm:bottom-6 sm:z-10 sm:justify-end">
              <Button className="w-full sm:w-auto sm:shadow-lg" disabled={valider.isPending} onClick={() => valider.mutate()}>
                {libelleBouton(nouvellesCoches(coches, data.personnes), t)}
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
