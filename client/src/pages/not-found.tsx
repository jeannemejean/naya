// Adresse inconnue : la dire simplement, et ramener à la journée.
import { Link } from "wouter";
import { Compass } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <Card className="mx-4 w-full max-w-md">
        <CardContent className="pt-6">
          <div className="flex items-center gap-2">
            <Compass className="h-6 w-6 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
            <h1 className="text-2xl text-foreground">{t("notFound.title")}</h1>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{t("notFound.description")}</p>
          <Button asChild className="mt-5 min-h-[44px]"><Link href="/">{t("notFound.retour")}</Link></Button>
        </CardContent>
      </Card>
    </div>
  );
}
