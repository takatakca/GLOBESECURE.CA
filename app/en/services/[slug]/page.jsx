import { catalog } from "../../../../lib/service-catalog.mjs";
import { pageMetadata, ServiceDetail } from "../../../services/Catalog";

export const dynamicParams = false;

export function generateStaticParams() {
  return catalog("en").map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  return pageMetadata("en", (await params).slug);
}

export default async function Service({ params }) {
  return <ServiceDetail lang="en" slug={(await params).slug} />;
}
