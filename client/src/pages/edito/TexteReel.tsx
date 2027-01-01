// Le texte du Reel, page par page : à lire, et à corriger (la vidéo est alors refaite).
import { useEffect, useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ReelVue, TexteReel as Texte } from "@shared/edition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { insecables } from "@/lib/edition";
import { erreurReel, momentDit, reelsApi, texteModifiable } from "@/lib/reels-edito";
import { CHAMP } from "./ReglagesReel";

export default function TexteReel({ reel: r, prochainPassage, onChange, onSaisie }: { reel: ReelVue; prochainPassage: string; onChange: () => unknown; /** Une correction est ouverte : la carte garde sa forme. */ onSaisie: (ouverte: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const id = useId();
  const [corrige, setCorrige] = useState<Texte | null>(null);
  const [occupe, setOccupe] = useState(false);
  const ouverte = corrige !== null;
  useEffect(() => { onSaisie(ouverte); return () => onSaisie(false); }, [ouverte, onSaisie]);
  if (!r.texte) return null;

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    setOccupe(true);
    try {
      await reelsApi.corriger(r.id, { texte: corrige! });
      setCorrige(null);
    } catch (err) {
      toast({ title: erreurReel(err, t), variant: "destructive" });
    } finally {
      await onChange();
      setOccupe(false);
    }
  };

  if (!corrige) {
    const x = r.texte;
    return (
      <div className="space-y-3 pb-2">
        <ol className="space-y-2 text-[16px] leading-relaxed text-foreground">
          <li><span className="font-semibold">{insecables(x.titre)}</span>{x.sousTitre && <span className="block text-[15px] text-muted-foreground">{insecables(x.sousTitre)}</span>}</li>
          {x.pages.map((p, i) => <li key={i}>{insecables(p)}</li>)}
          <li><span className="font-semibold">{insecables(x.fin.formule)}</span>{x.fin.lignes.length > 0 && <span className="block text-[15px] text-muted-foreground">{x.fin.lignes.join(" · ")}</span>}</li>
        </ol>
        {texteModifiable(r) && <Button variant="outline" className="h-11" onClick={() => setCorrige(x)}>{t("edito.reel.corriger")}</Button>}
      </div>
    );
  }

  const mettre = (o: Partial<Texte>) => setCorrige({ ...corrige, ...o });
  const champ = (nom: string, cle: string, valeur: string, poser: (v: string) => void, page = false) => (
    <div key={cle} className="space-y-1">
      <label htmlFor={`${id}-${cle}`} className="text-[15px] font-semibold text-foreground">{nom}</label>
      {page ? <Textarea id={`${id}-${cle}`} value={valeur} maxLength={300} rows={3} disabled={occupe} onChange={(e) => poser(e.target.value)} className={`min-h-0 ${CHAMP}`} />
        : <Input id={`${id}-${cle}`} value={valeur} maxLength={90} disabled={occupe} onChange={(e) => poser(e.target.value)} className={`h-11 ${CHAMP}`} />}
    </div>
  );
  return (
    <form className="max-w-[640px] space-y-3 pb-2" onSubmit={enregistrer}>
      {champ(t("edito.reel.champs.titre"), "titre", corrige.titre, (titre) => mettre({ titre }))}
      {champ(t("edito.reel.champs.sousTitre"), "sous-titre", corrige.sousTitre, (sousTitre) => mettre({ sousTitre }))}
      {corrige.pages.map((p, i) => champ(t("edito.reel.champs.page", { n: i + 2 }), `page-${i}`, p, (v) => mettre({ pages: corrige.pages.map((x, j) => (j === i ? v : x)) }), true))}
      {champ(t("edito.reel.champs.formule"), "formule", corrige.fin.formule, (formule) => mettre({ fin: { ...corrige.fin, formule } }))}
      {corrige.fin.lignes.map((l, i) => champ(t("edito.reel.champs.ligne", { n: i + 1 }), `ligne-${i}`, l, (v) => mettre({ fin: { ...corrige.fin, lignes: corrige.fin.lignes.map((x, j) => (j === i ? v : x)) } })))}
      <p className="text-[15px] text-muted-foreground">{t("edito.reel.corrigerAide", { quand: momentDit(prochainPassage, t, i18n.language) })}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={occupe}>{t("edito.reel.enregistrer")}</Button>
        <Button type="button" variant="ghost" className="h-11" disabled={occupe} onClick={() => setCorrige(null)}>{t("edito.reel.annuler")}</Button>
      </div>
    </form>
  );
}
