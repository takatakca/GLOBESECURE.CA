import { pageMetadata, ServiceIndex } from "../../services/Catalog";

export const metadata = pageMetadata("es");

export default function Services() {
  return <ServiceIndex lang="es" />;
}
