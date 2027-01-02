import Guide from "./Guide";
import { guideMetadata } from "../../lib/montreal-guide.mjs";

export const metadata = guideMetadata("fr");

export default function MontrealPage() {
  return <Guide lang="fr" />;
}
