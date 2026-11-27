import Link from "next/link";
import { Brand, Shell } from "@/components/Shell";

export default function NotFound() {
  return (
    <Shell>
      <div className="top"><Brand /></div>
      <h1>That bite has <span>gone</span>.</h1>
      <p className="small">The link may be old, or the topic isn’t live yet.</p>
      <Link className="btn" href="/">Pick a topic</Link>
    </Shell>
  );
}
