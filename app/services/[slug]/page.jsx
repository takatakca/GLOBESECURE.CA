import { catalog } from "../../../lib/service-catalog.mjs";
import { pageMetadata, ServiceDetail } from "../Catalog";

export const dynamicParams = false;

export function generateStaticParams() {
  return catalog("fr").map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  return pageMetadata("fr", (await params).slug);
}

export default async function Service({ params }) {
  return <ServiceDetail lang="fr" slug={(await params).slug} />;
}
