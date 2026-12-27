// Pause, reprise, suppression : ce qui va se passer est dit avant, avec les vrais nombres.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir } from "@/lib/strategies";
import { citer } from "@/lib/strategies-textes";
import { useToast } from "@/hooks/use-toast";
import { Fenetre } from "@/components/strategies/Fenetre";
import { BOUTON, BOUTON_FORT } from "@/components/strategies/formes";

type Projet = { id: number; nom: string };
type Apercu = { taches: number; campagnes: { id: number; nom: string }[]; posts: number };
type Fait = { taches: number; campagnes: number; echecs: string[] };

/** Le projet est en pause, mais une campagne a refusé : elle envoie encore, et c'est le seul fait qui compte. */
export function EchecPause({ noms }: { noms: string[] }) {
  const { t } = useTranslation();
  return <p role="alert" className="rounded-champ bg-accent p-4">{t("strategies.pause.echecs", { count: noms.length, noms: noms.map((n) => citer(t, n)).join(", ") })}</p>;
}
/** PURE. Ce que dit une reprise : les tâches revenues, et la campagne qui n'a pas pu repartir. */
export function messageReprise(t: TFunction, r: Fait & { nom: string }): { title: string; variant?: "destructive" } {
  const debut = r.taches ? t("strategies.reprise.faitTaches", { count: r.taches, nom: r.nom }) : t("strategies.reprise.fait", { nom: r.nom });
  return r.echecs.length ? { title: `${debut} ${t("strategies.reprise.echecs", { count: r.echecs.length, noms: r.echecs.map((n) => citer(t, n)).join(", ") })}`, variant: "destructive" } : { title: debut };
}

export function DialoguePause({ projet, onFermer }: { projet: Projet; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: a, isError } = useQuery<Apercu>({ queryKey: [`/api/projects/${projet.id}/pause/apercu`], staleTime: 0, gcTime: 0, throwOnError: false });
  const pause = useMutation({
    mutationFn: async (): Promise<Fait> => (await apiRequest("POST", `/api/projects/${projet.id}/pause`, {})).json(),
    onSuccess: (r) => {
      if (r.echecs.length) return; // la fenêtre reste, pour réessayer : la page se relit à sa fermeture
      rafraichir(qc);
      toast({ title: t("strategies.pause.fait", { nom: projet.nom }) });
      onFermer();
    },
  });
  const echecs = pause.data?.echecs ?? [];
  const fermer = () => { if (echecs.length) rafraichir(qc); onFermer(); };
  return (
    <Fenetre titre={t("strategies.pause.titre", { nom: projet.nom })} texte={t("strategies.pause.texte")} onFermer={fermer}>
        {echecs.length > 0 ? <EchecPause noms={echecs} /> : (        <div aria-live="polite" className="min-h-[24px]">
          {a ? (
            <>
            <ul className="mb-3 list-disc space-y-2 pl-5 empty:hidden">
              {a.taches > 0 && <li>{t("strategies.pause.taches", { count: a.taches })}</li>}
              {a.campagnes.length > 0 && <li>{t("strategies.pause.campagnes", { count: a.campagnes.length, noms: a.campagnes.map((c) => c.nom).join(", ") })}</li>}
              {a.posts > 0 && <li>{t("strategies.pause.posts", { count: a.posts })}</li>}
            </ul>
            <p>{t("strategies.pause.retour")}</p>
            </>
          ) : <p>{t(isError ? "strategies.projets.illisible" : "common.loading")}</p>}
        </div>)}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={BOUTON} onClick={fermer}>{t(echecs.length ? "common.close" : "common.cancel")}</button>
          <button type="button" className={BOUTON_FORT} disabled={!a || pause.isPending} onClick={() => pause.mutate()}>{t(echecs.length ? "strategies.projets.reessayer" : "strategies.pause.confirmer")}</button>
        </div>
    </Fenetre>
  );
}

export function useReprendre(apres: () => void = () => {}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: async ({ projet, campagnes }: { projet: Projet; campagnes: boolean }): Promise<Fait & { nom: string }> =>
      ({ ...(await (await apiRequest("POST", `/api/projects/${projet.id}/reprendre`, { campagnes })).json()), nom: projet.nom }),
    onSuccess: (r) => {
      rafraichir(qc);
      toast(messageReprise(t, r));
      apres();
    },
  });
}

/** Seulement quand la pause avait arrêté des campagnes : les relancer enverrait de vrais messages. */
export function DialogueReprise({ projet, onFermer }: { projet: Projet & { campagnes: number }; onFermer: () => void }) {
  const { t } = useTranslation();
  const [campagnes, setCampagnes] = useState(false);
  const reprendre = useReprendre(onFermer);
  return (
    <Fenetre titre={t("strategies.reprise.titre", { nom: projet.nom })} texte={t("strategies.reprise.texte")} onFermer={onFermer}>
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" checked={campagnes} onChange={(e) => setCampagnes(e.target.checked)} />
          <span>{t("strategies.reprise.campagnes", { count: projet.campagnes })}</span>
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={BOUTON} onClick={onFermer}>{t("common.cancel")}</button>
          <button type="button" className={BOUTON_FORT} disabled={reprendre.isPending} onClick={() => reprendre.mutate({ projet, campagnes })}>{t("strategies.reprise.confirmer")}</button>
        </div>
    </Fenetre>
  );
}

export function DialogueSuppression({ projet, onFermer }: { projet: Projet; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const supprimer = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/projects/${projet.id}`),
    onSuccess: () => { rafraichir(qc); toast({ title: t("strategies.suppression.fait", { nom: projet.nom }) }); onFermer(); },
    onError: () => toast({ title: t("strategies.suppression.echec"), variant: "destructive" }),
  });
  return (
    <Fenetre titre={t("strategies.suppression.titre", { nom: projet.nom })} texte={t("strategies.suppression.texte")} grave onFermer={onFermer}>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus className={BOUTON} onClick={onFermer}>{t("common.cancel")}</button>
          <button type="button" className={`${BOUTON} border-destructive text-destructive`} disabled={supprimer.isPending} onClick={() => supprimer.mutate()}>{t("strategies.suppression.confirmer")}</button>
        </div>
    </Fenetre>
  );
}
