import { pageMetadata, ServiceIndex } from "../../services/Catalog";

export const metadata = pageMetadata("en");

export default function Services() {
  return <ServiceIndex lang="en" />;
}
