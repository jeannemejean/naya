// La page publique : elle présente Naya et recueille des adresses. Aucun compte ne s'y ouvre ;
// l'entrée est à part (/entrer), sans lien depuis ici.
import { useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { Trans, useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { APPARENCE_DEFAUT, paysageDuJour } from "@shared/saisons";
import { lireProvenance } from "@shared/liste-attente";
import "./landing.css";

/** Lue une fois à l'arrivée : passer par la politique de confidentialité ne la perd pas. */
const PROVENANCE = lireProvenance(new URLSearchParams(globalThis.location?.search).get("de"));

/** Le fond commun à la page publique et à l'entrée : le paysage du jour, le même pour tous. */
export function FondPaysage({ className = "", children }: { className?: string; children: ReactNode }) {
  const paysage = paysageDuJour(APPARENCE_DEFAUT, new Date(), "Europe/Paris");
  return (
    <div className={`landing ${className}`.trim()} data-paysage={paysage}
      style={{ "--img": `url(/saisons/aquarelle/${paysage}.webp)` } as CSSProperties}>
      {children}
    </div>
  );
}

export function LogoNaya() {
  const { t } = useTranslation();
  return (
    <div className="lp-logo">
      <img className="lp-t" src="/naya-mark-elephant.png" alt="" />
      <img className="lp-m" src="/naya-mot.png" alt={t("navigation.nomApp")} />
    </div>
  );
}

/** L'adresse seule en haut de page ; en bas, aussi ce que la personne construit. */
function FormulaireListe({ id, complet = false }: { id: string; complet?: boolean }) {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState("");
  const [description, setDescription] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  const envoi = useMutation({
    mutationFn: () => apiRequest("POST", "/api/waitlist", {
      email: email.trim(), description: description.trim() || undefined, language: i18n.language, de: PROVENANCE,
    }).then((r) => r.json()),
    onSuccess: (r: { success?: boolean; error?: string }) => {
      if (!r.success) setErreur(t(r.error === "already_registered" ? "landing.waitlistDuplicate" : "landing.waitlistError"));
    },
    onError: () => setErreur(t("landing.waitlistError")),
  });

  if (envoi.data?.success) {
    return <div className="lp-ok" role="status">{t("landing.waitlistConfirm")}<p>{t("landing.waitlistConfirmSub")}</p></div>;
  }

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    setErreur(null);
    envoi.mutate();
  };
  const champ = (
    <input id={`${id}-email`} type="email" autoComplete="email" required maxLength={254} value={email}
      onChange={(e) => setEmail(e.target.value)} placeholder={t("landing.waitlistEmailPlaceholder")} />
  );
  const bouton = (
    <button type="submit" className="lp-b" disabled={envoi.isPending}>
      {t(envoi.isPending ? "landing.waitlistCtaLoading" : "landing.waitlistCta")}
    </button>
  );
  return (
    <form onSubmit={envoyer}>
      <label htmlFor={`${id}-email`}>{t("landing.waitlistEmailLabel")}</label>
      {complet ? (
        <>
          {champ}
          <label htmlFor={`${id}-projet`}>
            {t("landing.waitlistDescLabel")} <span className="lp-facultatif">({t("landing.waitlistFacultatif")})</span>
          </label>
          <input id={`${id}-projet`} type="text" maxLength={1000} value={description}
            onChange={(e) => setDescription(e.target.value)} placeholder={t("landing.waitlistDescPlaceholder")} />
          {bouton}
        </>
      ) : <div className="lp-ligne">{champ}{bouton}</div>}
      {erreur && <p className="lp-erreur" role="alert">{erreur}</p>}
      <p className="lp-petit">{t("landing.waitlistFormFooter")}</p>
    </form>
  );
}

/** Un titre dont quelques mots sont accentués : <em>…</em> dans la traduction. */
const Titre = ({ cle }: { cle: string }) => <Trans i18nKey={cle} components={{ em: <em /> }} />;

export default function Landing() {
  const { t, i18n } = useTranslation();
  const [beta, ...places] = t("landing.heroMeta").split(" · ");

  return (
    <FondPaysage>
      <div className="lp-hero">
        <div className="lp-peint" aria-hidden="true" />
        <header>
          <div className="lp-l">
            <LogoNaya />
            <nav>
              <span className="lp-petit">{beta}<span className="lp-suite"> · {places.join(" · ")}</span></span>
              <button type="button" onClick={() => i18n.changeLanguage(i18n.language === "fr" ? "en" : "fr")}
                aria-label={t("landing.autreLangue")}>
                {t("landing.autreLangueCourt")}
              </button>
            </nav>
          </div>
        </header>
        <div className="lp-l">
          <h1><Titre cle="landing.heroH1" /></h1>
          <p className="lp-g">{t("landing.heroSub")}</p>
          <div className="lp-vite"><FormulaireListe id="haut" /></div>
        </div>
      </div>

      <main>
        <section>
          <div className="lp-l lp-deux">
            <div>
              <p className="lp-rub">{t("landing.constatLabel")}</p>
              <p className="lp-constat">{t("landing.constatText1")} <b>{t("landing.constatStat")}</b> {t("landing.constatText2")}</p>
              <p>{t("landing.constatText3")}</p>
            </div>
            <ul className="lp-outils lp-carte">
              {[1, 2, 3, 4].map((n) => {
                const texte = t(`landing.constatTool${n}`);
                const fin = texte.indexOf(". ") + 1; // la première phrase en gras, la suite en dessous
                return <li key={n}><b>{texte.slice(0, fin)}</b><span>{texte.slice(fin + 1)}</span></li>;
              })}
            </ul>
          </div>
        </section>

        <section>
          <div className="lp-l">
            <p className="lp-rub">{t("landing.mechaniqueLabel")}</p>
            <h2><Titre cle="landing.mechaniqueH2" /></h2>
            <p className="lp-chapo">{t("landing.mechaniqueSub")}</p>

            <div className="lp-camp lp-carte">
              <p className="lp-petit">{t("landing.mockupObjectiveLabel")}</p>
              <h3>{t("landing.mockupObjective")}</h3>
              <p className="lp-petit">{t("landing.mockupContext")}</p>
              <div className="lp-frise">
                {[1, 2, 3].map((n) => (
                  <div key={n} className={`lp-f${n}`}>
                    <span>{t(`landing.mockupP${n}Label`)}</span>
                    <b>{t(`landing.mockupP${n}Title`)}</b>
                    <span>{t(`landing.mockupP${n}Meta`)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lp-cas">
              <div className="lp-carte">
                <h3>{t("landing.case1Title")}</h3>
                <p>{t("landing.case1Desc")}</p>
                <div className="lp-demo">
                  <p className="lp-haut">{t("landing.case1Input")}</p>
                  <ul>{[1, 2, 3, 4].map((n) => <li key={n}>{t(`landing.case1Step${n}`)}<span>{t(`landing.case1W${n}`)}</span></li>)}</ul>
                </div>
              </div>
              <div className="lp-carte">
                <h3>{t("landing.case2Title")}</h3>
                <p>{t("landing.case2Desc")}</p>
                <div className="lp-demo">
                  <dl>
                    {[1, 2, 3].map((n) => (
                      <div key={n}>
                        <dt>{t(`landing.case2L${n}`)}</dt>
                        <dd>{t(`landing.case2V${n}`)}<small>{t(`landing.case2Sub${n}`)}</small></dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
              <div className="lp-carte">
                <h3>{t("landing.case3Title")}</h3>
                <p>{t("landing.case3Desc")}</p>
                <div className="lp-demo">
                  <div className="lp-bulle lp-moi">{t("landing.case3Q")}</div>
                  <div className="lp-bulle lp-naya"><b>{t("landing.case3Tag")}</b>{t("landing.case3A")}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="lp-l lp-deux">
            <div className="lp-pos">
              <p className="lp-rub">{t("landing.positionLabel")}</p>
              <h2><Titre cle="landing.positionH2" /></h2>
              <p>{t("landing.positionText1")}</p>
              <p>{t("landing.positionText2")}</p>
              <p className="lp-fort">{t("landing.positionText3")}</p>
            </div>
            <div className="lp-tab lp-carte">
              <table>
                <thead><tr><th scope="col">{t("landing.compBefore")}</th><th scope="col">{t("landing.compAfter")}</th></tr></thead>
                <tbody>
                  {[1, 2, 3, 4].map((n) => <tr key={n}><td>{t(`landing.comp${n}Before`)}</td><td>{t(`landing.comp${n}After`)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section>
          <div className="lp-l">
            <div className="lp-places lp-carte">
              <div>
                <h2><Titre cle="landing.waitlistH2" /></h2>
                <p className="lp-promesse">{t("landing.waitlistDesc")}</p>
                <ul>{[2, 3, 4].map((n) => <li key={n}>{t(`landing.perk${n}`)}</li>)}</ul>
              </div>
              <FormulaireListe id="bas" complet />
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="lp-sol" aria-hidden="true" />
        <div className="lp-l">
          <span>{t("landing.footerTagline")}</span>
          <Link href="/privacy">{t("landing.confidentialite")}</Link>
          <Link href="/mentions-legales">{t("landing.mentionsLegales")}</Link>
        </div>
      </footer>
    </FondPaysage>
  );
}
