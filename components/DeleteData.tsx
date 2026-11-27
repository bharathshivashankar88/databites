"use client";
import { useState } from "react";
import { store } from "@/lib/local";
import { browserClient } from "@/lib/supabase";
import { TrashIcon } from "./art";

export function DeleteData() {
  const [state, setState] = useState<"idle" | "confirm" | "working" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function run() {
    setState("working");
    try {
      const sb = browserClient();
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (data.session) {
          const { error } = await sb.rpc("delete_my_data");
          if (error) throw error;
          await sb.auth.signOut({ scope: "local" });
        }
      }
      store.clearAll();
      setState("done");
    } catch (e: any) {
      setMsg(e?.message ?? "Something went wrong");
      setState("error");
    }
  }

  if (state === "done") return <p role="status"><b>Done.</b> Your player, scores and challenges are deleted, and this browser has forgotten you.</p>;
  if (state === "confirm" || state === "working")
    return (
      <div className="row">
        <button className="btn" style={{ background: "var(--orange)", color: "var(--ink)", fontStyle: "normal", fontSize: 18 }} onClick={run} disabled={state === "working"}>
          {state === "working" ? "Deleting…" : "Yes, delete everything"}
        </button>
        <button className="btn outline" onClick={() => setState("idle")}>Keep it</button>
      </div>
    );
  return (
    <>
      <button className="btn danger" onClick={() => setState("confirm")}><TrashIcon width={26} height={26} /> Delete my data</button>
      {state === "error" && <p role="alert" style={{ color: "var(--orange-d)", fontWeight: 700 }}>Couldn’t delete: {msg}. Please try again.</p>}
    </>
  );
}
