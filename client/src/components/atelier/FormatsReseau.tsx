// Spec Metricool § 8 : sur la carte de l'atelier, le format du post (tous ceux de son réseau, au
// choix d'un clic), les options de ce réseau (titre, sondage, tableau Pinterest, audience YouTube,
// partenariat Instagram), et ce que le type du compte retire, dit en clair.
import { useTranslation } from "react-i18next";
import { AlignLeft, CircleDashed, Clapperboard, FileText, FlaskConical, Image, Images, ListChecks, Newspaper, Video, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatsDu, reseauDe } from "@shared/formats-reseaux";
import { champsOptions, type OptionsReseau } from "@shared/options-reseau";
import type { OptionCompte } from "@shared/envoi-metricool";

/** Le nom d'un format sur un réseau : « Vidéo » sur TikTok, « Short » sur YouTube, sinon le nom commun. */
export function useNomFormat() {
  const { t } = useTranslation();
  return (reseau: string, f: string) =>
    t(`atelier.formatsReseau.${reseauDe(reseau) ?? reseau}.${f}`, { defaultValue: t(`atelier.formats.${f}`, { defaultValue: f }) });
}

const ICONES: Record<string, LucideIcon> = {
  feed_image: Image, carousel: Images, story: CircleDashed, reel: Clapperboard, trial_reel: FlaskConical, short: Clapperboard,
  feed_video: Video, text: AlignLeft, document: FileText, poll: ListChecks, article: Newspaper,
};

/**
 * Les formats du réseau, en boutons : une icône, un nom, une ligne qui dit à quoi il sert. Celui de la
 * carte est marqué ; un ancien format gardé reste montré. Post validé ou publié : le sien seulement.
 */
export function ChoixFormat({ reseau, format, modifiable, onChoisir }: {
  reseau: string; format: string | null; modifiable: boolean; onChoisir: (f: string) => void;
}) {
  const { t } = useTranslation();
  const nom = useNomFormat();
  const possibles: string[] = formatsDu(reseau);
  const tous = format && !possibles.includes(format) ? [...possibles, format] : possibles;
  const liste = modifiable ? tous : tous.filter((f) => f === format);
  if (!liste.length) return null;
  const precision = t(`atelier.formatPrecision.${format}`, { defaultValue: "" });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={t("atelier.format")} data-testid="choix-format">
        {liste.map((f) => {
          const Icone = ICONES[f] ?? Image;
          const choisi = f === format;
          return (
            <button key={f} type="button" disabled={!modifiable} aria-pressed={choisi} data-testid={`format-${f}`} onClick={() => { if (!choisi) onChoisir(f); }}
              className={cn(
                "flex min-h-[76px] flex-col items-start gap-0.5 rounded-2xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                choisi ? "border-primary bg-[rgb(var(--naya-salvia-rgb)/0.07)] ring-1 ring-primary" : "border-border hover:border-[rgb(var(--naya-olive-rgb)/0.28)] hover:bg-muted",
              )}>
              <span className={cn("flex items-center gap-2 text-sm font-medium", choisi ? "text-primary" : "text-foreground")}>
                <Icone className="h-4 w-4 flex-shrink-0" strokeWidth={1.75} />{nom(reseau, f)}
              </span>
              <span className="text-[12px] leading-snug text-muted-foreground">{t(`atelier.formatAideCourte.${f}`, { defaultValue: "" })}</span>
            </button>
          );
        })}
      </div>
      {precision && modifiable && <p className="text-[12px] text-muted-foreground" data-testid="format-precision">{precision}</p>}
    </div>
  );
}

/** Retire les champs vides : null quand plus rien n'est choisi. */
function nettoyer(o: OptionsReseau): OptionsReseau | null {
  const n = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as OptionsReseau;
  return Object.keys(n).length ? n : null;
}

export function OptionsDuReseau({ postId, reseau, format, titreCarte, options, retirees, parMetricool, modifiable, onEnregistrer }: {
  postId: number; reseau: string; format: string | null; titreCarte: string; options: OptionsReseau | null;
  retirees: OptionCompte[]; parMetricool: boolean; modifiable: boolean; onEnregistrer: (o: OptionsReseau | null) => void;
}) {
  const { t } = useTranslation();
  // Le partenariat rémunéré ne part que par Metricool.
  const c = { ...champsOptions(reseau, format), ...(parMetricool ? {} : { partenariat: false }) };
  const o: OptionsReseau = options ?? {};
  const maj = (patch: Partial<OptionsReseau>) => onEnregistrer(nettoyer({ ...o, ...patch }));
  const r = reseauDe(reseau);
  const titreLabel = r === "youtube" ? "titreYoutube" : r === "pinterest" ? "titrePinterest" : r === "linkedin" ? "titreDocument" : "titreVideo";
  const jours = r === "twitter" ? [1, 3, 7] : [1, 3, 7, 14];
  const sondage = o.sondage ?? { choix: [], jours: 7 };
  if (!c.titre && !c.sondage && !c.pinterest && !c.youtube && !c.partenariat) return null;
  return (
    <section className="space-y-3" data-testid="options-reseau">
      {c.titre && (
        <div className="space-y-1">
          <Label htmlFor={`titre-reseau-${postId}`} className="text-xs">{t(`atelier.optionsReseau.${titreLabel}`)}</Label>
          <Input id={`titre-reseau-${postId}`} className="h-8 text-sm" disabled={!modifiable} maxLength={200}
            key={`t-${o.titre ?? ""}`} defaultValue={o.titre ?? ""} placeholder={titreCarte}
            onBlur={(e) => { if (e.target.value.trim() !== (o.titre ?? "")) maj({ titre: e.target.value.trim() || undefined }); }} />
          <p className="text-[11px] text-muted-foreground">{t("atelier.optionsReseau.titreAide")}</p>
        </div>
      )}
      {c.sondage && (
        <div className="space-y-2">
          {c.sondage === "question" ? (
            <div className="space-y-1">
              <Label htmlFor={`question-${postId}`} className="text-xs">{t("atelier.optionsReseau.question")}</Label>
              <Input id={`question-${postId}`} className="h-8 text-sm" disabled={!modifiable} maxLength={140}
                key={`q-${sondage.question ?? ""}`} defaultValue={sondage.question ?? ""}
                onBlur={(e) => { if (e.target.value.trim() !== (sondage.question ?? "")) maj({ sondage: { ...sondage, question: e.target.value.trim() || undefined } }); }} />
            </div>
          ) : <p className="text-[11px] text-muted-foreground">{t("atelier.optionsReseau.questionX")}</p>}
          <div className="space-y-1">
            <Label htmlFor={`choix-${postId}`} className="text-xs">{t("atelier.optionsReseau.choix")}</Label>
            <Textarea id={`choix-${postId}`} rows={4} className="text-sm" disabled={!modifiable}
              key={`c-${sondage.choix.join("|")}`} defaultValue={sondage.choix.join("\n")}
              onBlur={(e) => {
                const choix = e.target.value.split("\n").map((x) => x.trim()).filter(Boolean);
                if (choix.join("|") !== sondage.choix.join("|")) maj({ sondage: { ...sondage, choix } });
              }} />
            <p className="text-[11px] text-muted-foreground">{t(r === "twitter" ? "atelier.optionsReseau.choixAideX" : "atelier.optionsReseau.choixAide")}</p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t("atelier.optionsReseau.duree")}</Label>
            <Select disabled={!modifiable} value={String(sondage.jours)} onValueChange={(v) => maj({ sondage: { ...sondage, jours: Number(v) } })}>
              <SelectTrigger className="h-8 w-40 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {jours.map((j) => <SelectItem key={j} value={String(j)}>{t("atelier.optionsReseau.jours", { count: j })}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      {c.pinterest && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`tableau-${postId}`} className="text-xs">{t("atelier.optionsReseau.tableau")}</Label>
            <Input id={`tableau-${postId}`} className="h-8 text-sm" disabled={!modifiable} maxLength={200}
              key={`b-${o.tableau ?? ""}`} defaultValue={o.tableau ?? ""} placeholder={t("atelier.optionsReseau.tableauAide")}
              onBlur={(e) => { if (e.target.value.trim() !== (o.tableau ?? "")) maj({ tableau: e.target.value.trim() || undefined }); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`lien-${postId}`} className="text-xs">{t("atelier.optionsReseau.lien")}</Label>
            <Input id={`lien-${postId}`} type="url" className="h-8 text-sm" disabled={!modifiable} maxLength={2000}
              key={`l-${o.lien ?? ""}`} defaultValue={o.lien ?? ""} placeholder={t("atelier.optionsReseau.lienExemple")}
              onBlur={(e) => { if (e.target.value.trim() !== (o.lien ?? "")) maj({ lien: e.target.value.trim() || undefined }); }} />
          </div>
        </div>
      )}
      {c.youtube && (
        <div className="flex flex-wrap items-center gap-4">
          <div className="space-y-1">
            <Label className="text-xs">{t("atelier.optionsReseau.visibilite")}</Label>
            <Select disabled={!modifiable} value={o.visibilite ?? "public"} onValueChange={(v) => maj({ visibilite: v === "public" ? undefined : v as OptionsReseau["visibilite"] })}>
              <SelectTrigger className="h-8 w-44 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["public", "unlisted", "private"] as const).map((v) => <SelectItem key={v} value={v}>{t(`atelier.optionsReseau.${v}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-xs pt-4">
            <Switch disabled={!modifiable} checked={o.pourEnfants === true} onCheckedChange={(v) => maj({ pourEnfants: v || undefined })} />
            {t("atelier.optionsReseau.pourEnfants")}
          </label>
        </div>
      )}
      {c.partenariat && (retirees.includes("partenariat") ? (
        <p className="text-[11px] text-muted-foreground" data-testid="compte-sans-partenariat">{t("atelier.compte.partenariat")}</p>
      ) : (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-xs">
            <Switch disabled={!modifiable} checked={!!o.partenariat} data-testid="partenariat"
              onCheckedChange={(v) => maj({ partenariat: v ? { marques: o.partenariat?.marques ?? [] } : undefined })} />
            {t("atelier.optionsReseau.partenariat")}
          </label>
          {o.partenariat && (
            <Input className="h-8 text-sm" disabled={!modifiable} aria-label={t("atelier.optionsReseau.partenariatMarques")}
              key={`p-${o.partenariat.marques.join(",")}`} defaultValue={o.partenariat.marques.join(", ")}
              placeholder={t("atelier.optionsReseau.partenariatMarques")}
              onBlur={(e) => {
                const marques = e.target.value.split(/[\s,;]+/).map((x) => x.trim().replace(/^@/, "")).filter(Boolean);
                if (marques.join(",") !== o.partenariat!.marques.join(",")) maj({ partenariat: { marques } });
              }} />
          )}
          <p className="text-[11px] text-muted-foreground">{t("atelier.optionsReseau.partenariatAide")}</p>
        </div>
      ))}
    </section>
  );
}
