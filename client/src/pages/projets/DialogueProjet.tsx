// Créer ou modifier un projet : un nom, pour qui, et le reste replié.
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir } from "@/lib/strategies";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT, CHAMP } from "@/components/strategies/formes";
import { COULEURS, corpsProjet, erreursProjet, PRIORITES, REVENUS, TYPES_PROJET, VIDE, valeursDe, type ErreursProjet, type ValeursProjet } from "./formulaire";

const LIBELLES_REVENUS: Record<string, string> = { "revenue-now": "revenueNow", "authority-building": "authorityBuilding", exploratory: "exploratory", none: "nonCommercial" };
const LIBELLES_PRIORITE: Record<string, string> = { primary: "projectsPage.principale", secondary: "projectsPage.secondaire", background: "projectsPage.enFond" };

function Champ({ titre, erreur, children }: { titre: string; erreur?: string; children: (id: string, erreurId: string | undefined) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">{titre}</label>
      {children(id, erreur ? `${id}-e` : undefined)}
      {erreur && <p id={`${id}-e`} role="alert" className="mt-1 text-[14px] text-destructive">{erreur}</p>}
    </div>
  );
}

function Formulaire({ depart, projectId, onFait, onFermer }: { depart: ValeursProjet; projectId: number | null; onFait: (id: number, nom: string) => void; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [v, setV] = useState(depart);
  const [erreurs, setErreurs] = useState<ErreursProjet>({});
  const poser = <K extends keyof ValeursProjet>(k: K, x: ValeursProjet[K]) => { setV((a) => ({ ...a, [k]: x })); setErreurs({}); };
  const envoi = useMutation({
    mutationFn: async () => (await apiRequest(projectId ? "PATCH" : "POST", projectId ? `/api/projects/${projectId}` : "/api/projects", corpsProjet(v, !!projectId))).json(),
    onSuccess: (p: { id: number; name: string }) => {
      rafraichir(qc);
      toast({ title: t(projectId ? "strategies.formulaire.enregistre" : "strategies.formulaire.cree", { nom: v.name.trim() }) });
      onFait(p?.id ?? projectId!, v.name.trim());
    },
  });
  const valider = (e: FormEvent) => {
    e.preventDefault();
    const err = erreursProjet(v);
    setErreurs(err);
    if (!Object.keys(err).length) envoi.mutate();
  };
  const client = v.projectKind === "client";
  const dit = (k?: string) => (k ? t(`strategies.formulaire.${k}`) : undefined);

  return (
    <form onSubmit={valider} noValidate className="space-y-5">
      <Champ titre={t("strategies.formulaire.nom")} erreur={dit(erreurs.name)}>
        {(id, e) => <input id={id} type="text" autoFocus className={CHAMP} value={v.name} maxLength={120} aria-invalid={!!e} aria-describedby={e} onChange={(x) => poser("name", x.target.value)} />}
      </Champ>
      <fieldset>
        <legend className="mb-2 font-semibold">{t("strategies.formulaire.pourQui")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["personal", "client"] as const).map((k) => (
            <label key={k} className="flex min-h-[44px] cursor-pointer items-center rounded-full border-[1.5px] border-[var(--contour)] bg-card px-5 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2">
              <input type="radio" name="pour-qui" className="sr-only" checked={v.projectKind === k} onChange={() => poser("projectKind", k)} />
              {t(k === "client" ? "strategies.formulaire.client" : "strategies.formulaire.toi")}
            </label>
          ))}
        </div>
      </fieldset>
      {client && (
        <Champ titre={t("strategies.formulaire.nomClient")} erreur={dit(erreurs.clientName)}>
          {(id, e) => <input id={id} type="text" className={CHAMP} value={v.clientName} aria-invalid={!!e} aria-describedby={e} onChange={(x) => poser("clientName", x.target.value)} />}
        </Champ>
      )}
      <details className="border-t border-border">
        <summary className="flex min-h-[44px] cursor-pointer items-center py-3 font-semibold">{t("strategies.formulaire.details")}</summary>
        <div className="space-y-5 pb-2">
          <Champ titre={t("strategies.formulaire.description")}>{(id) => <textarea id={id} rows={2} className={CHAMP} value={v.description} onChange={(x) => poser("description", x.target.value)} />}</Champ>
          {client && (
            <>
              <Champ titre={t("strategies.formulaire.contact")}>{(id) => <input id={id} type="text" className={CHAMP} value={v.clientContact} onChange={(x) => poser("clientContact", x.target.value)} />}</Champ>
              <Champ titre={t("strategies.formulaire.brief")}>{(id) => <textarea id={id} rows={2} className={CHAMP} value={v.clientBrief} onChange={(x) => poser("clientBrief", x.target.value)} />}</Champ>
            </>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Champ titre={t("strategies.formulaire.genre")}>
              {(id) => (
                <select id={id} className={CHAMP} value={v.type || (client ? "Client Project" : "Business")} onChange={(x) => poser("type", x.target.value)}>
                  {[...new Set([...Object.keys(TYPES_PROJET), ...(v.type ? [v.type] : [])])].map((k) => <option key={k} value={k}>{t(`typesProjet.${k}`, { defaultValue: k })}</option>)}
                </select>
              )}
            </Champ>
            <Champ titre={t("strategies.formulaire.revenus")}>
              {(id) => (
                <select id={id} className={CHAMP} value={v.monetizationIntent} onChange={(x) => poser("monetizationIntent", x.target.value)}>
                  {REVENUS.map((k) => <option key={k} value={k}>{t(`projectsPage.monetization.${LIBELLES_REVENUS[k]}`)}</option>)}
                </select>
              )}
            </Champ>
            <Champ titre={t("strategies.formulaire.priorite")}>
              {(id) => (
                <select id={id} className={CHAMP} value={v.priorityLevel} onChange={(x) => poser("priorityLevel", x.target.value)}>
                  {PRIORITES.map((k) => <option key={k} value={k}>{t(LIBELLES_PRIORITE[k])}</option>)}
                </select>
              )}
            </Champ>
            <Champ titre={t("strategies.formulaire.heures")}>
              {(id) => <input id={id} type="number" min={0} max={16} inputMode="numeric" className={CHAMP} value={v.dailyTimeBudgetHours} onChange={(x) => poser("dailyTimeBudgetHours", x.target.value)} />}
            </Champ>
          </div>
          <fieldset>
            <legend className="mb-2 font-semibold">{t("strategies.formulaire.couleur")}</legend>
            <div className="flex flex-wrap gap-2">
              {[...new Set([v.color, ...COULEURS])].map((c, i) => (
                <label key={c} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 border-transparent has-[:checked]:border-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                  <input type="radio" name="couleur" className="sr-only" checked={v.color === c} onChange={() => poser("color", c)} />
                  <span className="h-7 w-7 rounded-full" style={{ backgroundColor: c }} aria-hidden="true" />
                  <span className="sr-only">{t("strategies.formulaire.couleurN", { n: i + 1 })}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className={BOUTON} onClick={onFermer}>{t("common.cancel")}</button>
        <button type="submit" className={BOUTON_FORT} disabled={envoi.isPending}>{t(projectId ? "strategies.formulaire.enregistrer" : "strategies.formulaire.creer")}</button>
      </div>
    </form>
  );
}

/** `projectId` null : un nouveau projet. */
export default function DialogueProjet({ projectId, onFait, onFermer }: { projectId: number | null; onFait: (id: number, nom: string) => void; onFermer: () => void }) {
  const { t } = useTranslation();
  const { data, isError } = useQuery<Record<string, unknown>>({ queryKey: [`/api/projects/${projectId}`], enabled: projectId !== null, throwOnError: false });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent aria-describedby={undefined} className="gap-5 bg-card p-6 sm:max-w-[620px]">
        <DialogHeader><DialogTitle>{t(projectId ? "strategies.formulaire.modifier" : "strategies.formulaire.nouveau")}</DialogTitle></DialogHeader>
        {projectId === null ? <Formulaire depart={VIDE} projectId={null} onFait={onFait} onFermer={onFermer} />
          : data ? <Formulaire key={projectId} depart={valeursDe(data)} projectId={projectId} onFait={onFait} onFermer={onFermer} />
          : <p role="status">{t(isError ? "strategies.projets.illisible" : "common.loading")}</p>}
      </DialogContent>
    </Dialog>
  );
}
