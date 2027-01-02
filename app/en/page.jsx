import Home from "../Home";
import { homeMetadata } from "../../lib/home.mjs";

export const metadata = homeMetadata("en");

export default function HomePage() {
  return <Home lang="en" />;
}
