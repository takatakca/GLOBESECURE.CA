import Home from "./Home";
import { homeMetadata } from "../lib/home.mjs";

export const metadata = homeMetadata("fr");

export default function HomePage() {
  return <Home lang="fr" />;
}
