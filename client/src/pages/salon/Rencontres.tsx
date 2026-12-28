// Les marques : sur place, on coche et on note ; après, chaque message est prêt à relire, copier et envoyer soi-même.
import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Check, Copy, Plus } from "lucide-react";
import type { VueRencontre, VueSalon } from "@shared/salons";
import { BOUTON, BOUTON_FORT, CARTE, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { useToast } from "@/hooks/use-toast";
import { jourLong } from "@/lib/strategies-textes";
import { formatLocalDate } from "@/lib/dateUtils";
import { lienMarques, useNote, type useGeste } from "./api";
import { Notes } from "./Notes";

type Geste = ReturnType<typeof useGeste>;
const memeMarque = (a: VueRencontre, b: VueRencontre) => (a.leadId != null ? a.leadId === b.leadId : a.id === b.id);
const remplacer = (r: VueRencontre, patch: Partial<VueRencontre>) => (v: VueSalon): VueSalon => ({ ...v, rencontres: v.rencontres.map((x) => (memeMarque(x, r) ? { ...x, ...patch } : x)) });
const net = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const filtrer = (l: VueRencontre[], cherche: string) => (net(cherche) ? l.filter((r) => net(`${r.nom} ${r.personne ?? ""}`).includes(net(cherche))) : l);

function Message({ r, geste, salonId }: { r: VueRencontre; geste: Geste; salonId: number }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const m = r.message!;
  const { texte, ecrire, etat } = useNote(`${salonId}_message_${r.id}`, m.texte, r.envoyeLe ? null : (v) => (v.trim() ? geste.mutateAsync({ methode: "PATCH", chemin: `/rencontres/${r.id}`, corps: { message: { sujet: m.sujet, texte: v } }, muet: true }) : Promise.resolve()));
  if (r.envoyeLe) return <p className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" aria-hidden />{t("salons.message.envoye", { jour: jourLong(i18n.language, formatLocalDate(new Date()), r.envoyeLe) })}</p>;
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); toast({ title: t("salons.message.copie") }); }
    catch { toast({ title: t("salons.message.copieRatee"), variant: "destructive" }); }
  };
  return (
    <div className="space-y-2 rounded-champ bg-accent/60 p-3.5">
      <label htmlFor={`message-${r.id}`} className="block font-semibold">{t(`salons.message.titre.${r.canal ?? "aucun"}`)}</label>
      {m.sujet && <p className="text-[15px]">{t("salons.message.objet", { sujet: m.sujet })}</p>}
      <textarea id={`message-${r.id}`} value={texte} onChange={(e) => ecrire(e.target.value)} rows={7} className={`${CHAMP} resize-y`} />
      <p role="status" className={`text-[14px] empty:hidden ${etat === "hors_ligne" || etat === "refuse" ? "text-destructive" : GRIS}`}>{etat === "vide" ? "" : t(`salons.notes.${etat}`)}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={BOUTON} onClick={() => void copier()}><Copy className="h-4 w-4" aria-hidden />{t("salons.message.copier")}</button>
        <button type="button" className={BOUTON} disabled={etat === "en_cours"} onClick={() => geste.mutate({ chemin: `/rencontres/${r.id}/envoyee`, partout: true })}>{t("salons.message.jelai")}</button>
        {r.leadId != null && r.campagneId != null && <Link href={lienMarques(r.campagneId, [r.leadId])} className={LIEN}>{t("salons.message.fiche")}</Link>}
      </div>
    </div>
  );
}

function Marque({ r, salon, geste }: { r: VueRencontre; salon: VueSalon; geste: Geste }) {
  const { t } = useTranslation();
  const vue = !r.vue;
  const cocher = () => geste.mutate(r.leadId != null
    ? { chemin: "/rencontres", corps: { leadId: r.leadId, vue }, avant: remplacer(r, { vue }) }
    : { methode: "PATCH", chemin: `/rencontres/${r.id}`, corps: { vue }, avant: remplacer(r, { vue }) });
  const patch = (corps: object) => geste.mutateAsync({ methode: "PATCH", chemin: `/rencontres/${r.id}`, corps, muet: true });
  return (
    <li className="py-1">
      <label className="flex min-h-[52px] cursor-pointer items-center gap-3 py-2">
        <input type="checkbox" checked={r.vue} onChange={cocher} className="h-6 w-6 shrink-0 accent-[#3957A3]" />
        <span className="min-w-0">
          <span className="block font-semibold">{r.nom}</span>
          {(r.personne || !r.prevenue) && <span className={`block text-[15px] ${GRIS}`}>{[r.personne, r.prevenue ? null : t("salons.marques.croisee")].filter(Boolean).join(" · ")}</span>}
        </span>
      </label>
      {r.vue && (
        <div className="space-y-3 pb-4 sm:pl-9">
          <Notes cle={`${salon.id}_${r.leadId != null ? `p${r.leadId}` : `r${r.id}`}`} titre={t("salons.marques.note", { nom: r.nom })} titreCache aide={t("salons.marques.aide")} valeur={r.notes} photos={r.photos}
            onNotes={r.id == null ? null : (notes) => patch({ notes })} onPhotos={r.id == null ? null : (photos) => patch({ photos })} />
          {r.message && r.id != null && <Message r={r} geste={geste} salonId={salon.id} />}
        </div>
      )}
    </li>
  );
}

export function Rencontres({ salon, geste }: { salon: VueSalon; geste: Geste }) {
  const { t } = useTranslation();
  const [cherche, setCherche] = useState("");
  // Après le salon, seules les marques vues comptent ; les autres restent à portée, pour un oubli.
  const [toutes, setToutes] = useState(salon.moment === "jour" || !salon.rencontres.some((r) => r.vue));
  const vues = salon.rencontres.filter((r) => r.vue).length;
  const liste = filtrer(toutes ? salon.rencontres : salon.rencontres.filter((r) => r.vue), cherche);
  const nom = cherche.trim(), connue = salon.rencontres.some((r) => net(r.nom) === net(nom));
  const ajouter = () => geste.mutate({ chemin: "/rencontres", corps: { nom } }, { onSuccess: () => setCherche("") });
  return (
    <section className={`${CARTE} p-[18px] sm:p-6`} aria-labelledby="salon-marques">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="salon-marques" className="text-[18px] font-semibold">{t(salon.moment === "jour" ? "salons.marques.titreJour" : "salons.marques.titreApres")}</h2>
        <p className={`text-[15px] ${GRIS}`}>{t("salons.marques.vues", { count: vues })}</p>
      </div>
      {toutes && (
        <form className="mb-2 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); if (nom && !connue) ajouter(); }}>
          <label htmlFor="salon-cherche" className="sr-only">{t("salons.marques.chercher")}</label>
          <input id="salon-cherche" value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder={t("salons.marques.chercher")} maxLength={200} autoComplete="off" className={`${CHAMP} min-w-0 flex-1 placeholder:text-muted-foreground`} />
          {nom && !connue && <button type="submit" className={`${BOUTON} max-w-full`} disabled={geste.isPending}><Plus className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{t("salons.marques.ajouter", { nom })}</span></button>}
        </form>
      )}
      {liste.length > 0
        ? <ul className="divide-y divide-border">{liste.map((r) => <Marque key={r.leadId != null ? `p${r.leadId}` : `r${r.id}`} r={r} salon={salon} geste={geste} />)}</ul>
        : <p className={`py-2 ${GRIS}`}>{t(nom ? "salons.marques.inconnue" : "salons.marques.vide")}</p>}
      {!toutes && <button type="button" className={LIEN} onClick={() => setToutes(true)}>{t("salons.marques.oubli")}</button>}
    </section>
  );
}

/** « J'ai fini mes notes » : Naya écrit ce qu'elles permettent. L'attente dit où elle en est, l'échec aussi. */
export function FiniNotes({ salon, geste, lance, onLancer }: { salon: VueSalon; geste: Geste; lance: boolean; onLancer: () => void }) {
  const { t } = useTranslation();
  if (salon.enTrain) return <p role="status" className={`${CARTE} p-[18px] sm:p-6`}>{t("salons.fini.enCours", { count: salon.aEcrire })}</p>;
  if (!salon.aEcrire) return null;
  return (
    <section className={`${CARTE} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-[18px] sm:p-6`}>
      <p className="min-w-0 flex-1 basis-[260px]" role={lance ? "alert" : undefined}>{t(lance ? "salons.fini.reste" : "salons.fini.texte", { count: salon.aEcrire })}</p>
      <button type="button" className={BOUTON_FORT} disabled={geste.isPending} onClick={onLancer}>{t(lance ? "salons.fini.encore" : "salons.fini.bouton")}</button>
    </section>
  );
}
