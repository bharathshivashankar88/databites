import Link from "next/link";
import { Header } from "@/components/Header";
import { Shell } from "@/components/Shell";
import { Atom, Swoosh } from "@/components/art";
import { Crumbs } from "@/components/Crumbs";

export default function NotFound() {
  return (
    <Shell>
      <Header />
      <Crumbs />
      <div className="titleBlock">
        <div style={{ flex: 1 }}><h1>Lost in space</h1><Swoosh /></div>
        <Atom className="atom" />
      </div>
      <p style={{ fontSize: 17 }}>That link may be old, or the topic isn’t live yet.</p>
      <Link className="btn mint" href="/">Pick a topic</Link>
    </Shell>
  );
}
