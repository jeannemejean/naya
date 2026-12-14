import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useTitrePage } from "@/hooks/useTitrePage";

// Page légale (fr / en). Le paragraphe d'opposition TDM / IA
// reprend mot pour mot le commentaire de robots.txt ; l'en-tête tdm-policy pointe ici.
const CONTACT = "naya.ai.app@gmail.com";
const MARQUE = "NAYA";
const lien = "text-naya-olive border-b border-naya-olive-18 hover:border-naya-olive transition-colors";

export default function MentionsLegales() {
  const { t } = useTranslation();
  const m = (k: string) => t(`mentionsLegalesPage.${k}`);
  useTitrePage(m("titrePage"));
  return (
    <div className="min-h-screen naya-paper text-naya-olive">
      <header
        className="px-6 sm:px-10 py-7 flex items-center justify-between border-b border-naya-olive-10 sticky top-0 z-20"
        style={{ background: "rgba(247,244,236,0.92)", backdropFilter: "blur(8px)" }}
      >
        <Link href="/" className="flex items-center gap-3 cursor-pointer">
          <img src="/naya-mark-elephant.png" alt={MARQUE} className="w-16 h-16 object-contain" />
          <span className="wordmark text-sm">{MARQUE}</span>
        </Link>
        <Link href="/" className="font-mono text-[11px] text-naya-olive-35 hover:text-naya-olive transition-colors cursor-pointer">
          {m("retour")}
        </Link>
      </header>

      <main className="max-w-2xl mx-auto px-6 sm:px-10 py-16 sm:py-24">
        <p className="font-mono text-[11px] text-naya-olive-35 mb-8">{m("surtitre")}</p>
        <h1
          className="font-display text-naya-olive leading-[1.1] mb-4"
          style={{ fontSize: "clamp(1.6rem, 3.5vw, 2.6rem)", letterSpacing: "0.02em" }}
        >
          {m("titre")}
        </h1>
        <p className="font-mono text-[11px] text-naya-olive-35 tracking-[0.02em] mb-14">{m("miseAJour")}</p>

        <div className="space-y-10 text-[15px] leading-[1.75] text-naya-olive-70">
          <section>
            <h2 className="font-display text-[13px] text-naya-olive mb-4">{m("editeurTitre")}</h2>
            <p>
              {m("editeur")}{" "}
              <a href="mailto:naya.ai.app@gmail.com" className={lien}>{CONTACT}</a>
            </p>
          </section>

          <section>
            <h2 className="font-display text-[13px] text-naya-olive mb-4">{m("hebergementTitre")}</h2>
            <p>{m("hebergement")}</p>
          </section>

          <section>
            <h2 className="font-display text-[13px] text-naya-olive mb-4">{m("tdmTitre")}</h2>
            <p className="mb-4">
              {m("tdm")}
            </p>
            <p>
              {m("licences")}{" "}
              <a href="mailto:naya.ai.app@gmail.com" className={lien}>{CONTACT}</a>
            </p>
          </section>

          <section>
            <h2 className="font-display text-[13px] text-naya-olive mb-4">{m("voirAussi")}</h2>
            <p>
              <Link href="/terms" className={lien}>{m("conditions")}</Link>
              {" · "}
              <Link href="/privacy" className={lien}>{m("confidentialite")}</Link>
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-naya-olive-10 px-6 sm:px-10 py-7 flex items-center justify-between gap-4 flex-wrap max-w-2xl mx-auto">
        <span className="wordmark text-[10px] text-naya-olive-35">{`${MARQUE} · 2026`}</span>
        <Link href="/terms" className="font-mono text-[11px] text-naya-olive-35 hover:text-naya-olive transition-colors cursor-pointer tracking-[0.02em]">
          {m("conditionsSuite")}
        </Link>
      </footer>
    </div>
  );
}
