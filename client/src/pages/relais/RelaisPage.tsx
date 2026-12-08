// Chantier B : la page d'un relais. Le post de l'Agence, la question, la réponse (micro ou
// clavier) ; puis le relais LinkedIn écrit par Naya (repartage), les textes de story ; valider.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { MicroDictee } from "@/components/MicroDictee";
import { ajouterDictee } from "@/components/micro-logique";

type Vue = {
  id: number; statut: string; question: string; reponse: string | null; texteLinkedin: string | null; textesStories: string[];
  raison: string | null; source: { texte: string; media: string | null; publieLe: string; instagramUrl: string | null };
  aLinkedin: boolean; aStories: boolean;
};

export default function RelaisPage({ id, onSearchClick }: { id: number; onSearchClick?: () => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const cle = [`/api/relais/${id}`];
  const { data, isLoading, isError } = useQuery<Vue>({ queryKey: cle, retry: false });
  const [reponse, setReponse] = useState("");
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [publieLe, setPublieLe] = useState<string | null>(null);
  useEffect(() => { if (data?.texteLinkedin != null) setTexte(data.texteLinkedin); if (data?.reponse) setReponse(data.reponse); }, [data?.texteLinkedin, data?.reponse]);

  const rafraichir = () => { qc.invalidateQueries({ queryKey: cle }); qc.invalidateQueries({ queryKey: ["/api/tasks/range"] }); };
  const ecrire = useMutation({ mutationFn: () => apiRequest("POST", `/api/relais/${id}/reponse`, { texte: reponse }), onSuccess: rafraichir, onError: () => setErreur(t("relais.erreur")) });
  const sansAvis = useMutation({ mutationFn: () => apiRequest("POST", `/api/relais/${id}/sans-avis`), onSuccess: rafraichir, onError: () => setErreur(t("relais.erreur")) });
  const valider = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/relais/${id}/valider`, { texteLinkedin: texte })).json(),
    onSuccess: (r: { publieLe: string | null }) => { setPublieLe(r.publieLe); rafraichir(); },
    onError: () => setErreur(t("relais.erreur")),
  });
  const occupe = ecrire.isPending || sansAvis.isPending || valider.isPending;
  const date = (iso: string) => new Date(iso).toLocaleString(i18n.language || "fr", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("relais.titre")}</h1>
          {isLoading && <Skeleton className="h-40 w-full" />}
          {isError && <p className="text-muted-foreground">{t("relais.erreur")}</p>}
          {data && (
            <>
              <section aria-label={t("relais.postAgence")} className="rounded-xl border border-border bg-card p-4">
                <p className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{t("relais.postAgence")}</p>
                <div className="mt-2 flex gap-3">
                  {data.source.media && <img src={data.source.media} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />}
                  <p className="min-w-0 whitespace-pre-line break-words text-[14px] leading-snug text-foreground line-clamp-6">{data.source.texte}</p>
                </div>
              </section>

              {data.statut === "valide" || publieLe ? (
                <p role="status" className="rounded-xl bg-muted p-4 text-[15px] text-foreground">
                  {publieLe ? t("relais.publieLe", { date: date(publieLe) }) : t("relais.fini")}
                </p>
              ) : data.statut === "sans_avis" ? (
                <p role="status" className="rounded-xl bg-muted p-4 text-[15px] text-foreground">{t("relais.sansAvisFait")}</p>
              ) : data.statut === "archive" ? (
                <p role="status" className="rounded-xl bg-muted p-4 text-[15px] text-foreground">{t("relais.archive")}</p>
              ) : (
                <>
                  <section className="space-y-3">
                    <p className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{t("relais.question")}</p>
                    <p className="text-[20px] font-semibold leading-snug text-foreground">{data.question}</p>
                    <MicroDictee onTexte={(d) => setReponse((r) => ajouterDictee(r, d))} desactive={occupe} />
                    <Textarea value={reponse} onChange={(e) => setReponse(e.target.value)} placeholder={t("relais.repondre")}
                      className="min-h-[110px] text-[15px]" aria-label={t("relais.repondre")} />
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={occupe || !reponse.trim()} onClick={() => { setErreur(null); ecrire.mutate(); }}>{t("relais.ecrire")}</Button>
                      <Button variant="ghost" disabled={occupe} onClick={() => { setErreur(null); sansAvis.mutate(); }}>{t("relais.sansAvis")}</Button>
                    </div>
                  </section>

                  {data.statut === "ecrit" && (
                    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                      {data.aLinkedin && (
                        <>
                          <p className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{t("relais.relaisLinkedin")}</p>
                          <Textarea value={texte} onChange={(e) => setTexte(e.target.value)} className="min-h-[160px] text-[15px]" aria-label={t("relais.relaisLinkedin")} />
                          <p className="text-[12px] text-muted-foreground">{t("relais.repartage")}</p>
                        </>
                      )}
                      {data.aStories && data.textesStories.length > 0 && (
                        <>
                          <p className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{t("relais.stories")}</p>
                          <ol className="list-decimal space-y-1 pl-5 text-[14px] text-foreground">
                            {data.textesStories.map((s, i) => <li key={i} className="break-words">{s}</li>)}
                          </ol>
                        </>
                      )}
                      <Button disabled={occupe || (data.aLinkedin && !texte.trim())} onClick={() => { setErreur(null); valider.mutate(); }}>{t("relais.valider")}</Button>
                    </section>
                  )}
                </>
              )}
              {erreur && <p role="alert" className="text-[14px] text-destructive">{erreur}</p>}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
