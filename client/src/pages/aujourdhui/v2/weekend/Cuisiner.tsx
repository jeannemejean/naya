// « Cuisiner et filmer » : trois idées, ou ce qu'elle aime déjà et un champ libre quand l'IA manque.
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHOIX, RADIO } from "@/components/strategies/formes";
import { cn } from "@/lib/utils";
import { dureeDite, useIdees } from "@/lib/weekend";
import { BTN, CHAMP_W, GESTES, LIEN_W, Titre, type PropsChoix } from "./commun";
import { FormulaireChoix } from "./Moment";

export function Cuisiner(p: PropsChoix & { nomProjet: string | null }) {
  const { t } = useTranslation();
  const nom = useId();
  const { lecture, autres } = useIdees();
  const [choisie, setChoisie] = useState<string | null>(null);
  const [libre, setLibre] = useState("");
  const [annonce, setAnnonce] = useState("");
  const idees = lecture.data?.idees ?? [];
  // Sans IA, un plat écrit à la main est accepté ; sinon, seulement l'une des idées montrées.
  const sansIa = p.vue.weekend?.detail.sansIa === true;
  // Une fournée remplacée : le choix d'avant n'existe plus, la première est proposée.
  const titre = libre.trim() ? null : idees.some((i) => i.titre === choisie) ? choisie : idees[0]?.titre ?? null;
  useEffect(() => { if (!sansIa) setLibre(""); }, [sansIa]);

  const demander = async () => {
    const avant = idees.map((i) => i.titre).join("\n");
    setAnnonce(t("weekend.cuisiner.autresEnCours"));
    try {
      const f = await autres.mutateAsync();
      setAnnonce(t(f.idees.map((i) => i.titre).join("\n") === avant ? "weekend.cuisiner.autresRien" : "weekend.cuisiner.autresArrivees"));
    } catch { setAnnonce(t("weekend.avis.panne")); }
  };

  // Le même en-tête du début à la fin : le titre garde le focus quand les idées arrivent.
  const entete = (
    <div>
      <Titre>{idees.length === 3 ? (p.nomProjet ? t("weekend.cuisiner.titre", { projet: p.nomProjet }) : t("weekend.cuisiner.titreSans")) : t("weekend.cuisiner.titreMoins")}</Titre>
      <p role="status">{t(lecture.isPending ? "weekend.cuisiner.cherche" : lecture.isError ? "weekend.cuisiner.rate" : !sansIa ? "weekend.cuisiner.aide" : idees.length ? "weekend.cuisiner.aideSansIa" : "weekend.cuisiner.aideLibre")}</p>
    </div>
  );
  if (!lecture.data) {
    return (
      <>
        {entete}
        <div className={GESTES}>
          {lecture.isError && <button type="button" className={BTN} disabled={lecture.isFetching} onClick={() => void lecture.refetch()}>{t("weekend.cuisiner.reessayer")}</button>}
          <button type="button" className={LIEN_W} onClick={p.onRetour}>{t("weekend.form.retour")}</button>
        </div>
      </>
    );
  }

  const preparer = () => {
    const idee = idees.find((i) => i.titre === titre);
    if (idee) return { choix: "cuisiner" as const, idee: { titre: idee.titre, dureeMin: idee.dureeMin, pourquoi: idee.pourquoi } };
    if (sansIa && libre.trim()) return { choix: "cuisiner" as const, idee: { titre: libre.trim(), dureeMin: 0, pourquoi: "" } };
    return t("weekend.form.manquePlat");
  };
  return (
    <>
      {entete}
      <FormulaireChoix {...p} heureDefaut="11:00" preparer={preparer} bloque={autres.isPending}>
        {idees.length > 0 && (
          <fieldset className="space-y-2.5" disabled={autres.isPending}>
            <legend className="sr-only">{t("weekend.cuisiner.idees")}</legend>
            {idees.map((i) => (
              <label key={i.titre} className={cn(CHOIX, "has-[:checked]:bg-white has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:ring-2")}>
                <input type="radio" name={nom} className={RADIO} checked={titre === i.titre} onChange={() => { setChoisie(i.titre); setLibre(""); }} />
                <span className="min-w-0 flex-1 sm:flex sm:justify-between sm:gap-4">
                  <span className="min-w-0 [overflow-wrap:anywhere]"><b className="block font-semibold">{i.titre}</b>{i.pourquoi && <span className="block text-muted-foreground">{i.pourquoi}</span>}</span>
                  {/* Sans IA, la durée est celle du créneau, pas celle du plat : on ne l'affiche pas. */}
                  {!sansIa && <span className="block shrink-0">{dureeDite(i.dureeMin)}</span>}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {(lecture.data.restantes > 0 || annonce) && (
          <div className={GESTES}>
            {lecture.data.restantes > 0 && <button type="button" className={LIEN_W} disabled={autres.isPending || p.occupe} onClick={() => void demander()}>{t("weekend.cuisiner.autres")}</button>}
            <p role="status">{annonce}</p>
          </div>
        )}
        {sansIa && (
          <label className="block font-semibold">{t(idees.length ? "weekend.cuisiner.ouLibre" : "weekend.cuisiner.libre")}
            <input value={libre} maxLength={200} onChange={(e) => setLibre(e.target.value)} placeholder={t("weekend.cuisiner.exempleLibre")} className={CHAMP_W} />
          </label>
        )}
      </FormulaireChoix>
    </>
  );
}
