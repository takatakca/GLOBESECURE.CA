import { catalog } from "../../../../lib/service-catalog.mjs";
import { pageMetadata, ServiceDetail } from "../../../services/Catalog";

export const dynamicParams = false;

export function generateStaticParams() {
  return catalog("es").map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  return pageMetadata("es", (await params).slug);
}

export default async function Service({ params }) {
  return <ServiceDetail lang="es" slug={(await params).slug} />;
}
