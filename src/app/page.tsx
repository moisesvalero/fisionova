import { JsonLd } from "@/components/seo/json-ld";
import { ReceptionistExperience } from "@/components/receptionist/receptionist-experience";
import { env } from "@/lib/env";
import {
  createSoftwareApplicationJsonLd,
  createWebsiteJsonLd,
} from "@/lib/seo";

export default function Home() {
  return (
    <main className="bg-background text-foreground min-h-screen">
      <JsonLd data={createWebsiteJsonLd()} />
      <JsonLd data={createSoftwareApplicationJsonLd()} />
      <ReceptionistExperience demo={env.PUBLIC_BOOKING_MODE === "demo"} />
    </main>
  );
}
