import Guide from "../../montreal/Guide";
import { guideMetadata } from "../../../lib/montreal-guide.mjs";

export const metadata = guideMetadata("es");

export default function MontrealPage() {
  return <Guide lang="es" />;
}
