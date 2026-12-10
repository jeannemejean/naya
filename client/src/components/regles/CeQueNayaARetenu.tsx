// « Ce que Naya a retenu » (spec 2026-12-06, objectif 5) : dans l'atelier, les règles de contenu
// d'une marque (ou de toutes), à modifier ou retirer, le rythme, et les règles proposées en attente.
// Invisible hors interrupteur.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import CarteRetenir from "./CarteRetenir";
import {
  annulerProposition, changerRythme, CLE_REGLES, cleRegles, lignesCochees, lireRegles, modifierRegle, retirerRegle,
  validerProposition, type PropositionRegle, type RegleVue,
} from "@/lib/regles";

const RYTHMES = Array.from({ length: 15 }, (_, i) => i);

function LigneRegle({ regle, onChange }: { regle: RegleVue; onChange: () => void }) {
  const { t } = useTranslation();
  const [edition, setEdition] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const enregistrer = async () => {
    if (edition == null) return;
    try { await modifierRegle(regle.id, edition); setEdition(null); setErreur(null); onChange(); }
    catch (e: any) { setErreur(e?.message === "deja_retenue" ? t("regles.encadre.dejaRetenue") : t("regles.erreur")); }
  };
  const retirer = async () => {
    try { await retirerRegle(regle.id); onChange(); } catch { setErreur(t("regles.erreur")); }
  };
  return (
    <li className="py-2 border-t border-border first:border-t-0 text-[14px]">
      {edition == null ? (
        <div className="flex items-start gap-2">
          <span className="flex-1 min-w-0 leading-[1.5]">
            {regle.texte}
            {regle.sens === "eviter" && <span className="ml-1 text-[12px] text-muted-foreground">({t("regles.encadre.aEviter")})</span>}
          </span>
          <button type="button" className="text-[13px] text-muted-foreground hover:text-foreground" onClick={() => setEdition(regle.texte)}>{t("regles.encadre.modifier")}</button>
          <button type="button" className="text-[13px] text-muted-foreground hover:text-destructive" onClick={retirer}>{t("regles.encadre.retirer")}</button>
        </div>
      ) : (
        <div className="space-y-2">
          <textarea className="w-full rounded-md border border-border bg-card p-2 text-[14px]" rows={2} maxLength={200}
            value={edition} onChange={(e) => setEdition(e.target.value)} aria-label={t("regles.encadre.modifier")} />
          <div className="flex gap-2">
            <Button size="sm" onClick={enregistrer} disabled={!edition.trim()}>{t("regles.encadre.enregistrer")}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setEdition(null); setErreur(null); }}>{t("regles.encadre.annuler")}</Button>
          </div>
        </div>
      )}
      {erreur && <p className="text-[13px] text-destructive mt-1">{erreur}</p>}
    </li>
  );
}

function CarteReprise({ proposition, onFini }: { proposition: PropositionRegle; onFini: () => void }) {
  const { t } = useTranslation();
  const [coches, setCoches] = useState<boolean[]>(() => proposition.changements.map(() => true));
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);
  const n = proposition.changements.length;
  const garder = async () => {
    setOccupe(true); setErreur(false);
    try {
      const lignes = lignesCochees(coches);
      await (lignes.length ? validerProposition(proposition.id, lignes) : annulerProposition(proposition.id));
      onFini();
    } catch { setErreur(true); } finally { setOccupe(false); }
  };
  return (
    <div className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 text-[14px] space-y-2">
      <p className="font-medium">{t("regles.reprise.titre", { count: n, n })}</p>
      <ul className="space-y-1">
        {proposition.changements.map((c, i) => (
          <li key={i}>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" className="mt-1" checked={coches[i]} onChange={(e) => setCoches((cs) => cs.map((x, j) => (j === i ? e.target.checked : x)))} />
              <span className="leading-[1.5]">{c.apres} <span className="text-[12px] text-muted-foreground">· {c.libelle}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={occupe} onClick={garder}>{t("regles.reprise.garder", { count: lignesCochees(coches).length })}</Button>
        <Button size="sm" variant="ghost" disabled={occupe} onClick={async () => { setOccupe(true); try { await annulerProposition(proposition.id); onFini(); } catch { setErreur(true); } finally { setOccupe(false); } }}>
          {t("regles.reprise.rien")}
        </Button>
      </div>
      {erreur && <p className="text-[13px] text-destructive">{t("regles.erreur")}</p>}
    </div>
  );
}

export default function CeQueNayaARetenu({ projetParDefaut, masquer }: { projetParDefaut: number | "tous" | null; /** Proposition déjà affichée ailleurs (en haut de l'atelier). */ masquer?: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [projet, setProjet] = useState<number | "tous" | null>(projetParDefaut);
  // Le post ouvert change : l'encadré suit sa marque, tant que l'utilisatrice n'a rien choisi.
  const [choisi, setChoisi] = useState(false);
  useEffect(() => { if (!choisi && projetParDefaut != null) setProjet(projetParDefaut); }, [projetParDefaut, choisi]);
  const portee = projet ?? "tous";
  const { data } = useQuery({ queryKey: cleRegles(portee), queryFn: () => lireRegles(portee) });
  useEffect(() => {
    // Sans post ouvert, le premier projet par défaut.
    if (projet == null && data?.actif && data.projets.length) setProjet(data.projets[0].id);
  }, [projet, data]);
  if (!data?.actif) return null;
  const rafraichir = () => qc.invalidateQueries({ queryKey: [CLE_REGLES] });
  const reprise = data.propositions.find((p) => p.outil === "reprendre_regles");
  const enAttente = data.propositions.filter((p) => p.outil === "retenir_regle" && p.id !== masquer);
  const rythme = data.rythme ? Number.parseFloat(data.rythme) : null;

  return (
    <section aria-label={t("regles.encadre.titre")} className="rounded-lg border border-border bg-card p-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[14px] font-semibold text-foreground flex-1 min-w-0">{t("regles.encadre.titre")}</h2>
        <select className="rounded-md border border-border bg-card px-2 py-1 text-[13px] max-w-full" aria-label={t("regles.encadre.marque")}
          value={String(portee)} onChange={(e) => { setChoisi(true); setProjet(e.target.value === "tous" ? "tous" : Number(e.target.value)); }}>
          {data.projets.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
          <option value="tous">{t("regles.encadre.toutes")}</option>
        </select>
      </div>
      {reprise && <CarteReprise proposition={reprise} onFini={rafraichir} />}
      {enAttente.map((p) => <CarteRetenir key={p.id} proposition={p} onFini={rafraichir} />)}
      {typeof portee === "number" && (
        <label className="flex flex-wrap items-center gap-2 text-[14px]">
          <span>{t("regles.encadre.rythme")}</span>
          <select className="rounded-md border border-border bg-card px-2 py-1 text-[13px]" value={rythme != null && Number.isInteger(rythme) ? String(rythme) : ""}
            onChange={async (e) => { if (e.target.value !== "") { await changerRythme(portee, Number(e.target.value)).catch(() => {}); rafraichir(); } }}>
            <option value="">{t("regles.encadre.rythmeAucun")}</option>
            {RYTHMES.map((n) => <option key={n} value={n}>{t("regles.encadre.parSemaine", { count: n })}</option>)}
          </select>
        </label>
      )}
      {data.regles.length === 0 ? (
        <p className="text-[13px] text-muted-foreground leading-[1.5]">{t("regles.encadre.vide")}</p>
      ) : (
        <ul>{data.regles.map((r) => <LigneRegle key={r.id} regle={r} onChange={rafraichir} />)}</ul>
      )}
    </section>
  );
}
