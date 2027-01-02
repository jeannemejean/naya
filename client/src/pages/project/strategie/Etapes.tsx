// Les étapes du plan et leurs tâches : cocher, changer la date ou le texte, retirer, passer à la suite.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown } from "lucide-react";
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { EtapeVue, TacheVue, VueStrategie } from "@shared/strategie/vue";
import { BOUTON, BOUTON_FORT, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { jourLong, quand } from "@/lib/strategies-textes";
import { regrouper, type LigneEtape } from "./regrouper";

export type GestesTache = {
  cocher: (t: TacheVue) => void;
  ecrire: (id: number, champs: { title?: string; scheduledDate?: string }) => Promise<unknown>;
  retirer: (t: TacheVue) => void;
  suite: (etape: number) => void;
  occupe: boolean;
  /** Projet en pause : on coche, rien d'autre. */
  lecture: boolean;
};
const PETIT = "min-h-[44px] shrink-0 rounded-sm px-1 text-[14px] text-primary underline underline-offset-[3px] hover:text-[color:var(--salvia-texte)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[32px]";

function Tache({ tache: x, vue, g }: { tache: TacheVue; vue: VueStrategie; g: GestesTache }) {
  const { t, i18n } = useTranslation();
  const [ouvert, setOuvert] = useState(false);
  const [titre, setTitre] = useState(x.titre), [jour, setJour] = useState(x.quand.jour ?? "");
  const [attente, setAttente] = useState(false);
  const l = i18n.language, regulier = estRepetition(x.cle);
  const date = x.quand.jour ? jourLong(l, vue.aujourdhui, x.quand.jour, true) : "";
  const texte = x.faite ? t("strategies.suivre.faiteLe", { jour: jourLong(l, vue.aujourdhui, x.quand.jour!) }) : x.retard && date ? t("strategies.suivre.prevueLe", { jour: date }) : quand(t, l, vue.aujourdhui, x.quand);
  const enregistrer = async () => {
    const champs = { ...(titre.trim() && titre.trim() !== x.titre ? { title: titre.trim() } : {}), ...(jour && jour !== x.quand.jour ? { scheduledDate: jour } : {}) };
    if (!Object.keys(champs).length) return setOuvert(false);
    setAttente(true);
    try { await g.ecrire(x.id!, champs); setOuvert(false); } catch { /* le message est déjà affiché */ } finally { setAttente(false); }
  };
  const retirer = <button type="button" className={PETIT} disabled={g.occupe} aria-label={t(regulier ? "strategies.suivre.arreterX" : "strategies.suivre.retirerX", { titre: x.titre })} onClick={() => g.retirer(x)}>{t(regulier ? "strategies.suivre.arreterRegulier" : "strategies.suivre.retirer")}</button>;
  return (
    <li className="border-t border-[rgb(var(--naya-olive-rgb)/0.1)] py-1 first:border-t-0">
      <div className="flex items-center gap-x-3">
        {x.id !== null ? (
          <button type="button" onClick={() => g.cocher(x)} aria-pressed={x.faite}
            aria-label={t(x.faite ? "strategies.suivre.decocher" : "strategies.suivre.cocher", { titre: x.titre })}
            className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className={`flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] transition-colors duration-150 motion-reduce:transition-none ${x.faite ? "border-primary bg-primary text-primary-foreground" : "border-[var(--contour)] bg-card"}`}>
              {x.faite && <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />}
            </span>
          </button>
        ) : <span className="ml-1 h-2 w-2 shrink-0 rounded-full bg-[var(--contour)]" aria-hidden="true" />}
        <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <span className={`[overflow-wrap:anywhere] ${x.faite ? GRIS : ""}`}>{x.titre}</span>
          <span className={`text-[14px] sm:shrink-0 sm:text-right ${x.retard ? "text-destructive" : GRIS}`}>{texte}</span>
        </div>
        {x.faite || g.lecture ? null : x.id === null ? retirer
          : <button type="button" className={PETIT} aria-expanded={ouvert} aria-label={t("strategies.suivre.modifierX", { titre: x.titre })} onClick={() => { setTitre(x.titre); setJour(x.quand.jour ?? ""); setOuvert(!ouvert); }}>{t("strategies.suivre.modifier")}</button>}
      </div>
      {ouvert && x.id !== null && !x.faite && !g.lecture && (
        <form className="mb-3 mt-1 grid gap-3 rounded-champ bg-accent p-4 sm:ml-10 sm:grid-cols-[1fr_auto]" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
          <label className="text-[14px] font-semibold">{t("strategies.suivre.texte")}<input className={`mt-1 font-normal ${CHAMP}`} value={titre} maxLength={200} onChange={(e) => setTitre(e.target.value)} /></label>
          <label className="text-[14px] font-semibold">{t("strategies.suivre.jour")}<input type="date" className={`mt-1 font-normal ${CHAMP}`} value={jour} min={x.quand.jour && x.quand.jour < vue.aujourdhui ? x.quand.jour : vue.aujourdhui} onChange={(e) => setJour(e.target.value)} /></label>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
            <button type="submit" className={BOUTON_FORT} disabled={attente || !titre.trim()}>{t("common.save")}</button>
            <button type="button" className={BOUTON} onClick={() => setOuvert(false)}>{t("common.cancel")}</button>
            {!x.cle.startsWith("couche|") && retirer}
          </div>
        </form>
      )}
    </li>
  );
}

/** Un geste régulier pas encore dans le planning : combien de fois, jusqu'à quand. */
function Geste({ x, vue, g }: { x: Extract<LigneEtape, { genre: "geste" }>; vue: VueStrategie; g: GestesTache }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex min-h-[52px] items-center gap-x-3 border-t border-[rgb(var(--naya-olive-rgb)/0.1)] py-1 first:border-t-0">
      <span className="ml-1 h-2 w-2 shrink-0 rounded-full bg-[var(--contour)]" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <span className="[overflow-wrap:anywhere]">{x.titre}</span>
        <span className={`text-[14px] sm:shrink-0 sm:text-right ${GRIS}`}>
          {t("strategies.suivre.fois", { count: x.fois, jour: jourLong(i18n.language, vue.aujourdhui, x.jusquau) })}
          {x.retard > 0 && <span className="text-destructive">{t("strategies.suivre.dontRetard", { count: x.retard })}</span>}
        </span>
      </div>
      {!g.lecture && <button type="button" className={PETIT} disabled={g.occupe} aria-label={t("strategies.suivre.arreterX", { titre: x.titre })} onClick={() => g.retirer({ ...x.tache, titre: x.titre })}>{t("strategies.suivre.arreterRegulier")}</button>}
    </li>
  );
}

export default function Etapes({ vue, g }: { vue: VueStrategie; g: GestesTache }) {
  const { t, i18n } = useTranslation();
  const [choix, setChoix] = useState<Record<number, boolean>>({});
  const jour = (j: string) => jourLong(i18n.language, vue.aujourdhui, j);
  const compte = (e: EtapeVue) => (e.statut === "a_venir" ? t("strategies.suivre.nbTaches", { count: e.total }) : t("strategies.suivre.faitesSur", { faites: e.faites, total: e.total }));
  return (
    <ol>
      {vue.etapes.map((e) => {
        const ouverte = choix[e.numero] ?? e.statut === "en_cours", id = `etape-${e.numero}`;
        return (
          <li key={e.numero} className="border-t border-[rgb(var(--naya-olive-rgb)/0.14)] first:border-t-0">
            <button type="button" aria-expanded={ouverte} aria-controls={id} onClick={() => setChoix((c) => ({ ...c, [e.numero]: !ouverte }))}
              className="grid min-h-[64px] w-full grid-cols-[32px_minmax(0,1fr)_auto_20px] items-center gap-x-3 rounded-sm py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold ${e.statut === "faite" ? "bg-accent text-[color:var(--salvia-texte)]" : e.statut === "en_cours" ? "bg-primary text-primary-foreground" : "border-[1.5px] border-[var(--contour)] text-muted-foreground"}`}>
                {e.statut === "faite" ? <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" /> : e.numero}
              </span>
              <span className="min-w-0">
                <strong className="font-semibold [overflow-wrap:anywhere]">{e.titre}</strong>
                <span className={`block text-[14px] ${GRIS}`}>
                  <span className="sr-only">{t(`strategies.suivre.statut.${e.statut}`)}. </span>{t("strategies.suivre.periode", { du: jour(e.du), au: jour(e.au) })}
                </span>
              </span>
              <span className={`text-right text-[14px] ${GRIS}`}>{compte(e)}</span>
              <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none ${ouverte ? "rotate-180" : ""}`} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <div id={id} hidden={!ouverte} className="pb-4 sm:pl-11">
              {e.taches.length ? <ul>{regrouper(e.taches).map((x) => (x.genre === "geste" ? <Geste key={x.tache.cle} x={x} vue={vue} g={g} /> : <Tache key={x.tache.id ?? x.tache.cle} tache={x.tache} vue={vue} g={g} />))}</ul> : <p className={GRIS}>{t("strategies.suivre.sansTache")}</p>}
              {e.statut === "en_cours" && !g.lecture && <button type="button" className={LIEN} disabled={g.occupe} onClick={() => g.suite(e.id!)}>{t("strategies.suivre.suite")}</button>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
