// Chantier D : l'article de la semaine prêt à coller. Un bouton pour Substack (Markdown), un pour
// l'article LinkedIn (texte simple). La publication se coche sur la tâche « Publier » de la journée.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import Sidebar from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { blocsArticle, lireARevoir, texteLinkedin, texteSubstack } from "./article-logique";

type Vue = { id: number; titre: string; autreTitre: string | null; sousTitre: string; corps: string; aRevoir: string[]; publie: boolean };

export default function ArticlePage({ id, onSearchClick }: { id: number; onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery<Vue>({ queryKey: [`/api/articles/${id}`], retry: false });
  const [autre, setAutre] = useState(false);
  const [copie, setCopie] = useState<"substack" | "linkedin" | null>(null);

  const titre = data ? (autre && data.autreTitre ? data.autreTitre : data.titre) : "";
  const copier = async (canal: "substack" | "linkedin") => {
    if (!data) return;
    const a = { titre, sousTitre: data.sousTitre, corps: data.corps };
    await navigator.clipboard.writeText(canal === "substack" ? texteSubstack(a) : texteLinkedin(a));
    setCopie(canal);
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="flex-1 overflow-y-auto px-4 pb-32 pt-6 sm:px-6 sm:pb-10">
        <div className="mx-auto max-w-2xl space-y-5">
          <header className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("articles.page.titre")}</h1>
            <p className="text-[14px] text-muted-foreground">{t("articles.page.sousTitre")}</p>
          </header>
          {isLoading && <Skeleton className="h-60 w-full" />}
          {isError && <p className="text-muted-foreground">{t("articles.page.erreur")}</p>}
          {data && (
            <>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button onClick={() => void copier("substack")} className="gap-2">
                  {copie === "substack" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  {copie === "substack" ? t("articles.page.copie") : t("articles.page.copierSubstack")}
                </Button>
                <Button variant="outline" onClick={() => void copier("linkedin")} className="gap-2">
                  {copie === "linkedin" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  {copie === "linkedin" ? t("articles.page.copie") : t("articles.page.copierLinkedin")}
                </Button>
              </div>
              <p role="status" className="rounded-xl bg-muted p-3 text-[14px] text-foreground">
                {data.publie ? t("articles.page.publie") : t("articles.page.finir")}
              </p>
              {data.aRevoir.length > 0 && (
                <section className="rounded-xl border border-[color:var(--attente-trait-fort)] bg-[color:var(--attente-fond)] p-3 text-[13px] text-[color:var(--attente-texte-fort)]">
                  <p className="font-medium">{t("articles.page.aRevoir")}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">{data.aRevoir.map((r, i) => {
                    const a = lireARevoir(r);
                    return <li key={i} className="break-words">{a.code ? `${t(`articles.tics.${a.code}`)} : « ${a.extrait} »` : a.extrait}</li>;
                  })}</ul>
                </section>
              )}
              <article className="space-y-3 rounded-xl border border-border bg-card p-5">
                <h2 className="text-[22px] font-semibold leading-snug text-foreground">{titre}</h2>
                {data.autreTitre && (
                  <p className="text-[13px] text-muted-foreground">
                    {t("articles.page.autreTitre", { titre: autre ? data.titre : data.autreTitre })}{" "}
                    <button type="button" className="underline underline-offset-2" onClick={() => { setAutre((x) => !x); setCopie(null); }}>
                      {t("articles.page.utiliserAutre")}
                    </button>
                  </p>
                )}
                {data.sousTitre && <p className="text-[15px] italic text-muted-foreground">{data.sousTitre}</p>}
                <div className="space-y-3 break-words text-[15px] leading-relaxed text-foreground">
                  {blocsArticle(data.corps).map((b, i) => b.genre === "intertitre"
                    ? <h3 key={i} className="pt-2 text-[17px] font-semibold text-foreground">{b.texte}</h3>
                    : <p key={i} className="whitespace-pre-line">{b.texte}</p>)}
                </div>
              </article>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
