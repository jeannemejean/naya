// Une séquence s'est finie sans réponse : la suite à valider, puis, le jour venu, le message à envoyer soi-même.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock, Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import type { Lead } from '@shared/schema';
import type { Brouillon, SuiteSequence, VueTacheSuite } from '@shared/suites';
import { jourLisible, prenom } from '../reponses-logique';
import { CadreSuite, ValiderAvecDate } from './CarteSuites';
import { cleErreurSuite, raisonDuRefus } from './suites-logique';
import { useBrouillonSuite, useSuiteEnvoyee, useValiderSuites } from './useSuites';

export function CarteSuite({ lead, suite }: { lead: Lead; suite: SuiteSequence }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const valider = useValiderSuites();
  const [erreur, setErreur] = useState<string | null>(null);
  const choisir = (type: SuiteSequence['type'], date?: string) => {
    setErreur(null);
    valider.mutate([{ leadId: lead.id, type, ...(date ? { date } : {}) }], {
      onSuccess: (b) => {
        const raison = raisonDuRefus(b);
        if (raison) return setErreur(cleErreurSuite(raison));
        toast({ title: type === 'clore' ? t('suites.sequence.close') : t('suites.sequence.notee', { date: jourLisible(b.faites[0].date, i18n.language) }) });
      },
      onError: () => setErreur(cleErreurSuite('echec')),
    });
  };
  const bouton = (type: 'reposer' | 'clore') => (
    <Button size="sm" variant="ghost" disabled={valider.isPending} onClick={() => choisir(type)}>{t(`suites.sequence.choix.${type}`)}</Button>
  );
  const date = suite.type === 'clore' ? null : suite.date;
  return (
    <CadreSuite titre={t('suites.sequence.titre', { prenom: prenom(lead.name) })} erreur={erreur}>
      <p className="text-sm text-foreground">
        {t(`suites.sequence.${suite.type}`, { date: jourLisible(date, i18n.language), canal: suite.type === 'clore' ? '' : t(`suites.canal.${suite.canal}`) })}
      </p>
      {suite.type === 'clore' ? (
        <Button size="sm" disabled={valider.isPending} onClick={() => choisir('clore')}>{t('suites.sequence.choix.clore')}</Button>
      ) : (
        <ValiderAvecDate key={suite.date} date={suite.date} occupe={valider.isPending} onValider={(d) => choisir(suite.type, d)}
          autres={<>{suite.type === 'autre_canal' && bouton('reposer')}{bouton('clore')}</>} />
      )}
    </CadreSuite>
  );
}

/** Une suite validée. Avant son jour : la date. Le jour venu : le message, à relire et à envoyer soi-même. */
export function CarteTacheSuite({ lead, tache }: { lead: Lead; tache: VueTacheSuite }) {
  const { t, i18n } = useTranslation();
  const canal = t(`suites.canal.${tache.canal}`);
  const demander = useBrouillonSuite();
  const brouillon = tache.brouillon ?? (demander.data?.ok ? demander.data.brouillon : null);
  // Le message s'écrit à l'ouverture, une fois ; ensuite il est gardé avec la tâche.
  const demande = useRef<number | null>(null);
  useEffect(() => {
    if (!tache.prete || tache.brouillon || demande.current === tache.id) return;
    demande.current = tache.id;
    demander.mutate(tache.id);
  }, [tache.id, tache.prete, tache.brouillon]);

  if (!tache.prete) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CalendarClock className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
        {t('suites.tache.prevue', { date: jourLisible(tache.date, i18n.language), canal })}
      </p>
    );
  }
  const raison = demander.isError ? 'echec' : demander.data?.ok === false ? demander.data.raison : null;
  return (
    <CadreSuite titre={t('suites.tache.titre', { prenom: prenom(lead.name), canal })}>
      {brouillon ? <MessageAEnvoyer lead={lead} tache={tache} depart={brouillon} /> : raison ? (
        <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
          {t(cleErreurSuite(raison))}
          {raison !== 'desinscrit' && <button type="button" className="underline" onClick={() => demander.mutate(tache.id)}>{t('suites.reessayer')}</button>}
        </p>
      ) : (
        <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />{t('suites.tache.redaction')}</p>
      )}
    </CadreSuite>
  );
}

function MessageAEnvoyer({ lead, tache, depart }: { lead: Lead; tache: VueTacheSuite; depart: Brouillon }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const envoyee = useSuiteEnvoyee();
  const [sujet, setSujet] = useState(depart.sujet ?? '');
  const [texte, setTexte] = useState(depart.texte);
  const email = tache.canal === 'email';
  const profil = tache.canal === 'linkedin' ? lead.linkedinUrl : tache.canal === 'instagram' ? (lead as any).instagramUrl : null;
  const lien = email && lead.email
    ? `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`
    : /^https?:\/\//i.test(profil ?? '') ? profil : null;
  const copier = () => navigator.clipboard.writeText(texte)
    .then(() => toast({ title: t('suites.tache.copie') }), () => toast({ title: t('suites.erreurs.echec'), variant: 'destructive' }));
  const noter = () => envoyee.mutate({ tacheId: tache.id, message: { sujet: email ? sujet.trim() || null : null, texte } }, {
    onSuccess: () => toast({ title: t('suites.tache.envoyeeOk') }),
  });
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t('suites.tache.note')}</p>
      {email && <Input value={sujet} onChange={(e) => setSujet(e.target.value)} aria-label={t('suites.tache.sujet')} className="bg-white" />}
      <Textarea rows={6} className="bg-white" value={texte} onChange={(e) => setTexte(e.target.value)} aria-label={t('suites.tache.message')} />
      {envoyee.isError && <p role="alert" className="text-xs text-destructive">{t('suites.erreurs.echec')}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" variant="outline" className="bg-white" onClick={copier}><Copy className="h-3.5 w-3.5 mr-1" />{t('suites.tache.copier')}</Button>
        {lien && (
          <Button size="sm" variant="outline" className="bg-white" asChild>
            <a href={lien} {...(email ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
              <ExternalLink className="h-3.5 w-3.5 mr-1" />{t(email ? 'suites.tache.ouvrirMail' : 'suites.tache.ouvrirProfil')}
            </a>
          </Button>
        )}
        <Button size="sm" disabled={envoyee.isPending || !texte.trim()} onClick={noter}><Check className="h-3.5 w-3.5 mr-1" />{t('suites.tache.envoyee')}</Button>
      </div>
    </div>
  );
}
