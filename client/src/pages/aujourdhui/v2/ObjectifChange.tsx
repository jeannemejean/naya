// « L'objectif a changé » : elle réécrit l'objectif dont parle la question et lui donne une date.
import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { QuestionNaya } from "@shared/equipe";
import { useToast } from "@/hooks/use-toast";
import { changerObjectif } from "@/lib/equipe";
import { aujourdhuiParis } from "@/pages/atelier/navigation";

type Objectif = NonNullable<QuestionNaya["objectif"]>;
const propre = (s: string) => s.replace(/\s+/g, " ").trim();

/** PURE. Il y a quelque chose à enregistrer : un texte ou une date qui change. */
export const pretAChanger = (o: Objectif, titre: string, date: string): boolean =>
  propre(titre).length > 0 && (propre(titre) !== propre(o.titre) || (date !== "" && date !== o.echeance));

const MOTIFS: Record<string, string> = { date_passee: "passee", date_invalide: "invalide", strategie_en_cours: "strategie", objectif_termine: "termine" };
/** PURE. La phrase qui dit pourquoi ce n'est pas passé, et quoi faire. */
export const motifObjectif = (e: unknown): string =>
  `equipe.objectif.${MOTIFS[Object.keys(MOTIFS).find((m) => String((e as Error)?.message ?? "").includes(m)) ?? ""] ?? "erreur"}`;

const CHAMP = "mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert,#2D4683)]";

export function ObjectifChange({ question, onFini, onRevenir }: { question: QuestionNaya; onFini: () => void; onRevenir: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const id = useId();
  const objectif = question.objectif ?? { titre: "", echeance: null };
  const [titre, setTitre] = useState(objectif.titre);
  const [date, setDate] = useState(objectif.echeance ?? "");
  const [motif, setMotif] = useState<string | null>(null);
  const texte = useRef<HTMLTextAreaElement>(null), champDate = useRef<HTMLInputElement>(null);
  // Le texte actuel est sélectionné : elle le remplace en écrivant, ou elle clique dedans pour le retoucher.
  useEffect(() => { texte.current?.focus(); texte.current?.select(); }, []);

  const envoi = useMutation({
    mutationFn: () => changerObjectif(question, propre(titre), date || null),
    onSuccess: () => { toast({ title: t("equipe.objectif.change"), description: t(date ? "equipe.objectif.changeAide" : "equipe.objectif.changeSansDate") }); onFini(); },
    onError: (e) => setMotif(motifObjectif(e)),
  });
  const pret = pretAChanger(objectif, titre, date) && !envoi.isPending;
  const envoyer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pret) return;
    // Une date à moitié tapée vaut « vide » pour le navigateur : sans ce contrôle, elle serait perdue en silence.
    if (champDate.current?.validity.badInput) return setMotif("equipe.objectif.invalide");
    if (date && date < aujourdhuiParis()) return setMotif("equipe.objectif.passee");
    setMotif(null);
    envoi.mutate();
  };
  return (
    <form onSubmit={envoyer} noValidate>
      <label htmlFor={`${id}-t`} className="block text-[14px] text-foreground">{t("equipe.objectif.texte")}</label>
      <textarea id={`${id}-t`} ref={texte} rows={4} maxLength={500} value={titre} onChange={(e) => setTitre(e.target.value)} className={CHAMP} />
      <label htmlFor={`${id}-d`} className="mt-4 block text-[14px] text-foreground">{t("equipe.objectif.date")}</label>
      <input id={`${id}-d`} ref={champDate} type="date" min={aujourdhuiParis()} value={date} onChange={(e) => { setDate(e.target.value); setMotif(null); }}
        aria-describedby={`${id}-a`} className={CHAMP} />
      <p id={`${id}-a`} className="mt-1.5 text-[13px] text-muted-foreground">{t("equipe.objectif.sansDate")}</p>
      {motif && <p role="alert" className="mt-3 text-[14px] text-destructive">{t(motif)}</p>}
      <p className="mt-4 text-[14px] text-muted-foreground">{t("equipe.objectif.ancien")}</p>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onRevenir} disabled={envoi.isPending}
          className="min-h-[44px] rounded-full px-4 text-[14px] text-muted-foreground hover:text-foreground">
          {t("equipe.objectif.revenir")}
        </button>
        <button type="submit" disabled={!pret}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--v2-vert,#2D4683)] px-5 text-[14px] text-white hover:opacity-90 disabled:opacity-40">
          {envoi.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}{t("equipe.objectif.enregistrer")}
        </button>
      </div>
    </form>
  );
}
