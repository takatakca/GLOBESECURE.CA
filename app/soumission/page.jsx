import RequestPage from "./RequestPage";
import { suggestedService } from "../../lib/quote-services.mjs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Demander une soumission", description: "Décrivez vos besoins en sécurité privée à GlobeSecure." };

export default async function QuotePage({ searchParams }) {
  const service = suggestedService((await searchParams)?.service);
  return <RequestPage service={service} />;
}
