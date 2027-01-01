// La page d'un salon : son contenu suit le moment. Avant l'accord, la suite à valider ; avant le jour, ce qui
// est en place ; sur place, les marques vues ; après, les messages et les posts. Spec 2026-12-28.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { nomReseau } from "@shared/formats-reseaux";
import { joursEntre, phraseJours, type VuePostSalon, type VueSalon } from "@shared/salons";
import Sidebar from "@/components/sidebar";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { formatLocalDate } from "@/lib/dateUtils";
import { heureAffichee, jourLong, majuscule } from "@/lib/strategies-textes";
import { useToast } from "@/hooks/use-toast";
import { lienMarques, lienPost, parCampagne, useCoches, useGeste, useSalon } from "./api";
import { ChoixJours, joursAEnvoyer } from "./ChoixJours";
import { Notes } from "./Notes";
import { FiniNotes, Rencontres } from "./Rencontres";
import { SuiteAValider } from "./SuiteAValider";

const PAVE = `${CARTE} p-[18px] sm:p-6`;
const Titre = ({ id, children }: { id?: string; children: ReactNode }) => <h2 id={id} className="text-[18px] font-semibold">{children}</h2>;
const useLangue = () => (useTranslation().i18n.language?.startsWith("en") ? "en" as const : "fr" as const);

/** Où en est un post du salon : celui du jour et celui d'après attendent ses notes ; un texte périmé passe avant tout. */
export function etatPostSalon(p: VuePostSalon, salon: Pick<VueSalon, "aEcrire" | "notes" | "photos" | "rencontres">): "a_corriger" | "attend_notes" | "a_rediger" | "brouillon" | "valide" | "publie" {
  if (p.faux && p.etat !== "publie") return "a_corriger";
  const desNotes = !!salon.notes.trim() || salon.rencontres.some((r) => r.vue && r.notes.trim());
  return p.etat === "a_rediger" && p.role !== "annonce" && !desNotes ? "attend_notes" : p.etat;
}

function Posts({ salon, roles, titre = "salons.posts.titre" }: { salon: VueSalon; roles: VuePostSalon["role"][]; titre?: string }) {
  const { t } = useTranslation();
  const langue = useLangue();
  const posts = salon.posts.filter((p) => roles.includes(p.role));
  if (!posts.length) return null;
  return (
    <section className={PAVE} aria-labelledby={`salon-posts-${roles[0]}`}>
      <Titre id={`salon-posts-${roles[0]}`}>{t(titre)}</Titre>
      <ul className="mt-1 divide-y divide-border">
        {posts.map((p) => {
          const etat = etatPostSalon(p, salon);
          const jour = p.jour ? phraseJours([p.jour], langue) : "";
          const quand = p.jour && p.heure ? t("salons.jourHeure", { jour, heure: heureAffichee(langue, p.heure) }) : jour;
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
              <div className="min-w-0 flex-1 basis-[240px]">
                <Link href={lienPost(p)} className={`${LIEN} font-semibold`}>{p.titre || t("salons.posts.sansTitre")}</Link>
                <p className={`text-[15px] ${GRIS}`}>{[nomReseau(p.reseau), p.projet, quand, p.avec && t("salons.posts.avec", { salon: p.avec })].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`text-[15px] ${etat === "a_corriger" ? "text-destructive" : GRIS}`}>{t(`salons.posts.etat.${etat}`)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Un lien par campagne ; son nom n'est dit que s'il y en a plusieurs. */
function LiensMarques({ salon, marques, texte }: { salon: VueSalon; marques: { leadId: number; campagneId: number }[]; texte: string }) {
  const groupes = parCampagne(marques);
  return (
    <div className="flex flex-wrap gap-x-5">
      {groupes.map((g) => <Link key={g.campagneId} href={lienMarques(g.campagneId, g.ids)} className={LIEN}>{groupes.length > 1 ? `${texte} (${salon.campagnes.find((c) => c.id === g.campagneId)?.nom ?? ""})` : texte}</Link>)}
    </div>
  );
}

/** Le jour a changé, ou elle n'y va plus : qui le croit encore, et ce qui reste à corriger. */
function ApresChangement({ salon }: { salon: VueSalon }) {
  const { t } = useTranslation();
  const langue = useLangue();
  if (!salon.changement) return null;
  const { prevenues, retenus } = salon.prospection, perdues = prevenues.filter((p) => p.avant);
  if (!perdues.length && !retenus.length) return null;
  const annule = salon.changement.genre === "annulation", anciens = phraseJours(salon.changement.anciens, langue);
  return (
    <section className={PAVE} aria-labelledby="salon-changement">
      <Titre id="salon-changement">{t("salons.changement.titre")}</Titre>
      <ul className="mt-1 divide-y divide-border">
        {retenus.length > 0 && (
          <li className="py-3">
            <p>{t(annule ? "salons.changement.retenusAnnule" : "salons.changement.retenus", { count: retenus.length, jour: anciens })}</p>
            <LiensMarques salon={salon} marques={retenus} texte={t("salons.changement.corriger")} />
          </li>
        )}
        {perdues.length > 0 && (
          <li className="py-3">
            <p>{t(annule ? "salons.changement.prevenuesAnnule" : "salons.changement.prevenues", { count: perdues.length, jour: anciens })}</p>
            <p className={`text-[15px] ${GRIS}`}>{perdues.map((p) => p.nom).join(", ")}</p>
            <LiensMarques salon={salon} marques={perdues} texte={t("salons.changement.ecrire", { count: perdues.length })} />
          </li>
        )}
      </ul>
    </section>
  );
}

function EnPlace({ salon }: { salon: VueSalon }) {
  const { t } = useTranslation();
  const langue = useLangue();
  // Celles qui ont l'ancien jour, et les messages retenus, ont déjà leur carte (ApresChangement).
  const { prevenues, retenus, aValider } = salon.prospection, aJour = prevenues.filter((p) => !salon.changement || !p.avant).length, enAttente = salon.prospection.enAttente - retenus.length;
  const quiSait = [aJour > 0 ? t("salons.avant.prevenues", { count: aJour }) : !prevenues.length && t("salons.avant.personne"), enAttente > 0 && t("salons.avant.enAttente", { count: enAttente })].filter(Boolean).join(" ");
  const messages = salon.suite?.lignes.find((l) => l.genre === "messages");
  return (
    <section className={PAVE} aria-labelledby="salon-place">
      <Titre id="salon-place">{t("salons.avant.titre")}</Titre>
      <ul className="mt-2 space-y-2">
        {(quiSait || aValider.length > 0) && (
          <li>
            {quiSait && <p>{quiSait}</p>}
            {aValider.length > 0 && <LiensMarques salon={salon} marques={aValider} texte={t("salons.avant.valider", { count: aValider.length })} />}
          </li>
        )}
        <li>{t("salons.avant.surPlace")}</li>
        {messages && <li>{t("salons.avant.messages", { jour: phraseJours([messages.jour], langue) })}</li>}
      </ul>
    </section>
  );
}

export function FicheSalon({ salon, onRelire }: { salon: VueSalon; onRelire: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const langue = useLangue(), geste = useGeste(salon.id), discret = useGeste(salon.id);
  const coches = useCoches(salon, discret);
  const aujourdhui = formatLocalDate(new Date());
  const [changer, setChanger] = useState(false);
  const [alertes, setAlertes] = useState<string[]>([]);
  const [lance, setLance] = useState(false);
  // Tout est écrit : une note complétée ensuite n'est pas un échec.
  useEffect(() => { if (!salon.aEcrire) setLance(false); }, [salon.aEcrire]);
  // La suite est demandée une fois à l'ouverture ; un changement de jour la refait tout seul.
  const [suiteDemandee, setSuiteDemandee] = useState(false);
  const occupe = geste.isPending, { moment } = salon;
  const jours = phraseJours(salon.jours, langue), dates = phraseJours(joursEntre(salon.debut, salon.fin), langue);
  const lancer = (demande: (v: boolean) => void) => geste.mutate({ chemin: "/preparer" }, { onSuccess: () => { demande(true); onRelire(); } });
  // Une fiche sans suite (le passage du matin n'a pas abouti, ou le jour vient de changer) : Naya s'y met à l'ouverture.
  const sansSuite = moment === "a_valider" && !salon.suite;
  useEffect(() => { if (sansSuite && !salon.enTrain && !suiteDemandee) lancer(setSuiteDemandee); }, [sansSuite]); // eslint-disable-line react-hooks/exhaustive-deps

  const agir = (chemin: string, corps?: unknown, dire?: string | ((s: VueSalon | null) => string)) => geste.mutate({ chemin, corps, partout: true }, {
    onSuccess: (r) => {
      setChanger(false); setAlertes(r.alertes ?? []); if (chemin === "/jours") setSuiteDemandee(true);
      if (dire) toast({ title: t(typeof dire === "string" ? dire : dire(r.salon)), description: r.messages ? t("salons.fait.messages", { count: r.messages }) : undefined });
    },
  });
  // Un premier jour déjà fait : seuls les jours restants sont rendus.
  const ditAnnule = (s: VueSalon | null) => (moment !== "avant" && moment !== "jour" ? "salons.fait.ecarte" : s && s.statut === "suivi" ? "salons.fait.reste" : "salons.fait.annule");
  const pasAller = <button type="button" className={BOUTON} disabled={occupe} onClick={() => agir("/annuler", undefined, ditAnnule)}>{t(moment === "avant" || moment === "jour" ? "salons.plus" : "salons.pas")}</button>;
  const choix = <section className={PAVE}><ChoixJours salon={salon} occupe={occupe} onChoisir={(j) => { agir("/jours", { jours: j }, moment === "a_dater" ? undefined : "salons.fait.jour"); }} onFermer={moment === "a_dater" ? undefined : () => setChanger(false)} /></section>;
  const notes = (
    <section className={PAVE}>
      <Notes cle={`${salon.id}_generales`} titre={t("salons.notes.generales")} aide={t("salons.notes.aide")} valeur={salon.notes} photos={salon.photos}
        onNotes={(n, de) => discret.mutateAsync({ methode: "PATCH", chemin: "/notes", corps: { notes: n, de }, muet: true }).then((r) => r.salon?.notes)} onPhotos={(photos) => discret.mutateAsync({ methode: "PATCH", chemin: "/notes", corps: { photos }, muet: true })} />
    </section>
  );

  const annule = moment === "annule" || moment === "ecarte";
  const marques = <Rencontres salon={salon} geste={geste} discret={discret} coches={coches} />;
  const nouveaux = salon.signal ? joursAEnvoyer(salon.jours, salon.signal.jours, aujourdhui) : [];

  return (
    <div className="mx-auto max-w-[820px]">
      <Link href="/" className={`${LIEN} mb-2 gap-1.5`}><ArrowLeft className="h-4 w-4" aria-hidden />{t("salons.retour")}</Link>
      <header className="mb-6">
        <h1 className={TITRE_PAGE}>{salon.nom}</h1>
        <p className={GRIS}>{[majuscule(salon.jours.length ? jours : dates), salon.lieu].filter(Boolean).join(" · ")}</p>
        {(moment === "a_dater" || moment === "a_valider") && salon.campagnes[0] && <p className="mt-2">{t("salons.vu", { campagne: salon.campagnes[0].nom, phrase: salon.campagnes[0].extrait })}</p>}
      </header>

      <div className="space-y-5">
        {alertes.map((a) => <p key={a} role="alert" className={`${PAVE} text-destructive`}>{a}</p>)}

        {salon.signal && (moment === "avant" || moment === "jour") && !changer && (
          <section className={PAVE}>
            <p>{t("salons.signal.texte", { campagne: salon.signal.campagne, nouveau: phraseJours(salon.signal.jours, langue), actuel: jours })}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {nouveaux.some((j) => j >= aujourdhui) && <button type="button" className={BOUTON_FORT} disabled={occupe} onClick={() => agir("/jours", { jours: nouveaux }, "salons.fait.jour")}>{t("salons.signal.changer", { jour: phraseJours(nouveaux, langue) })}</button>}
              <button type="button" className={BOUTON} disabled={occupe} onClick={() => agir("/jours", { jours: salon.jours })}>{t("salons.signal.garder", { jour: jours })}</button>
            </div>
          </section>
        )}

        {moment === "a_dater" || changer ? choix : null}

        {moment === "a_valider" && !changer && (salon.suite
          ? <SuiteAValider suite={salon.suite} nom={salon.nom} occupe={occupe} onValider={(gardees) => agir("/valider", { gardees }, "salons.fait.valide")} />
          : <section className={PAVE} role={suiteDemandee && !salon.enTrain ? "alert" : "status"}>
              <p>{t(suiteDemandee && !salon.enTrain ? "salons.suite.ratee" : "salons.suite.enCours")}</p>
              {suiteDemandee && !salon.enTrain && <button type="button" className={`${BOUTON} mt-3`} disabled={occupe} onClick={() => lancer(setSuiteDemandee)}>{t("salons.suite.encore")}</button>}
            </section>)}

        {(moment === "avant" || moment === "a_valider" || annule) && !changer && <ApresChangement salon={salon} />}
        {moment === "avant" && !changer && <><Posts salon={salon} roles={["annonce", "jour", "apres"]} /><EnPlace salon={salon} /></>}

        {(moment === "jour" || moment === "apres") && !changer && (
          <>
            {moment === "apres" && <FiniNotes salon={salon} geste={geste} lance={lance} onLancer={() => lancer(setLance)} />}
            {marques}
            {notes}
            <Posts salon={salon} roles={moment === "jour" ? ["jour", "apres"] : ["apres", "jour"]} />
          </>
        )}

        {annule && salon.changement?.enCours && (
          <section className={PAVE} role="alert">
            <p>{t("salons.annule.enCours")}</p>
            <button type="button" className={`${BOUTON_FORT} mt-3`} disabled={occupe} onClick={() => agir("/annuler", undefined, "salons.fait.annule")}>{occupe ? t("salons.enCours") : t("salons.annule.terminer")}</button>
          </section>
        )}
        {annule && !salon.changement?.enCours && (
          <section className={PAVE}>
            <p>{t(moment === "annule" ? "salons.annule.texte" : "salons.annule.ecarte")}</p>
            {salon.tacheRestante && <p className="mt-2">{t("salons.annule.tache", { titre: salon.tacheRestante.titre, jour: phraseJours([salon.tacheRestante.jour], langue) })}</p>}
            {salon.fin >= aujourdhui && <button type="button" className={`${BOUTON} mt-3`} disabled={occupe} onClick={() => agir("/revenir", undefined, "salons.fait.revenu")}>{t("salons.annule.revenir")}</button>}
          </section>
        )}

        {annule && <Posts salon={salon} roles={["annonce", "jour", "apres"]} titre="salons.annule.posts" />}
        {/* Ce qu'elle avait noté avant d'annuler reste à elle. */}
        {annule && coches.rencontres.some((r) => r.vue) && marques}
        {annule && (salon.notes.trim() !== "" || salon.photos.length > 0) && notes}

        {!changer && (moment === "a_dater" || moment === "a_valider" || moment === "avant" || moment === "jour") && (
          <div className="flex flex-wrap gap-3">
            {moment !== "a_dater" && <button type="button" className={BOUTON} disabled={occupe} onClick={() => setChanger(true)}>{t("salons.changer")}</button>}
            {pasAller}
          </div>
        )}
        {moment === "apres" && <p className={`text-[15px] ${GRIS}`}>{t("salons.apres.note", { jour: jourLong(i18n.language, aujourdhui, [...salon.jours].sort().at(-1)!) })}</p>}
      </div>
    </div>
  );
}

export default function SalonPage({ id, onSearchClick }: { id: number; onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const { data, isPending, isError, isFetching, error, refetch } = useSalon(id);
  const absent = !data && !isPending && /^404/.test(String((error as Error | null)?.message ?? "404"));
  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <main className="relative min-w-0 flex-1 overflow-y-auto px-4 pb-24 pt-5 text-[16px] leading-normal sm:px-10 sm:pt-8">
        {data ? <FicheSalon key={id} salon={data} onRelire={() => void refetch()} /> : (
          <div className="mx-auto max-w-[820px]">
            {isPending ? <div role="status" className={`${CARTE} h-[240px] animate-pulse bg-muted/50 motion-reduce:animate-none`}><span className="sr-only">{t("common.loading")}</span></div> : (
              <div role="alert" className={PAVE}>
                <p className="mb-3">{t(absent ? "salons.absent" : "salons.echec")}</p>
                {!absent && isError ? <button type="button" className={BOUTON_FORT} disabled={isFetching} onClick={() => void refetch()}>{t("salons.reessayer")}</button> : <Link href="/" className={BOUTON_FORT}>{t("salons.retour")}</Link>}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
