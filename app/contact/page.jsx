import RequestPage from "../soumission/RequestPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contacter GlobeSecure", description: "Coordonnées du siège social de GlobeSecure à Montréal et demande de soumission." };

export default function ContactPage() {
  return <RequestPage contact />;
}
