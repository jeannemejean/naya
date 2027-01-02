// La fiche d'une personne, dans un volet à droite : voir fil/FichePersonne.tsx.
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import type { Lead } from '@shared/schema';
import { GRIS } from '@/components/strategies/formes';
import FichePersonne from './fil/FichePersonne';
import { qui } from './fil/Groupe';

export default function LeadDetail({ lead, open, onOpenChange }: { lead: Lead | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined} className="w-full overflow-y-auto rounded-none px-5 pb-10 pt-7 text-[16px] leading-normal sm:max-w-[560px] sm:rounded-l-bloc sm:px-8">
        {lead && (
          <>
            <SheetTitle className="pr-8 font-accueil text-[28px] font-normal leading-tight text-foreground">{lead.name}</SheetTitle>
            <p className={`mb-4 ${GRIS}`}>{qui({ poste: lead.role, entreprise: lead.company })}</p>
            <FichePersonne key={lead.id} lead={lead} onFermer={() => onOpenChange(false)} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
