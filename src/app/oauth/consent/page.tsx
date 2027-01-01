"use client";
/* Where Supabase sends you when an AI app asks to connect. Nothing is granted until you press Allow. */
import { useCallback, useEffect, useState } from "react";
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import LoginPage from "@/components/LoginPage";
import { supabase } from "@/lib/supabase";

type View = { at: "loading" } | { at: "login" } | { at: "error"; text: string } | { at: "ask"; details: OAuthAuthorizationDetails } | { at: "leaving" };

function leaveTo(url: string): boolean {
  let protocol = "";
  try { protocol = new URL(url).protocol; } catch { return false; }
  if (["javascript:", "data:", "blob:", "file:", "vbscript:"].includes(protocol)) return false;
  window.location.assign(url);
  return true;
}
const hostOf = (uri: string) => { try { const u = new URL(uri); return u.host || u.protocol; } catch { return uri; } };

export default function ConsentPage() {
  const [view, setView] = useState<View>({ at: "loading" });
  const [busy, setBusy] = useState(false);

  const open = useCallback(async () => {
    const id = new URLSearchParams(window.location.search).get("authorization_id");
    if (!supabase || !id) return setView({ at: "error", text: "This link is incomplete. Start again from the app you want to connect." });
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return setView({ at: "login" });
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (error || !data) return setView({ at: "error", text: `${error?.message || "This request isn't valid."} Start again from the app you want to connect.` });
    if ("authorization_id" in data) return setView({ at: "ask", details: data });
    setView(leaveTo(data.redirect_url) ? { at: "leaving" } : { at: "error", text: "That app asked to be opened in an unsafe way, so this was stopped." });
  }, []);

  useEffect(() => { void Promise.resolve().then(open); }, [open]);

  const decide = async (allow: boolean) => {
    if (view.at !== "ask" || !supabase) return;
    setBusy(true);
    const { oauth } = supabase.auth;
    const id = view.details.authorization_id;
    const { data, error } = await (allow ? oauth.approveAuthorization(id, { skipBrowserRedirect: true }) : oauth.denyAuthorization(id, { skipBrowserRedirect: true }));
    setBusy(false);
    if (error || !data) setView({ at: "error", text: error?.message || "That didn't work. Start again from the app." });
    else setView(leaveTo(data.redirect_url) ? { at: "leaving" } : { at: "error", text: "That app asked to be opened in an unsafe way, so this was stopped." });
  };

  if (view.at === "login") return <LoginPage onLogin={() => { setView({ at: "loading" }); void open(); }} notice="Sign in to connect an app to your Command Center." />;

  const btn: React.CSSProperties = { flex: 1, padding: "12px 0", borderRadius: 12, fontSize: 14, fontWeight: 600, border: "1px solid #1C1917", cursor: "pointer", opacity: busy ? 0.6 : 1 };
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: "#FAFAF9", color: "#1C1917" }}>
      <div style={{ width: "100%", maxWidth: 420, background: "#fff", borderRadius: 16, padding: "32px 28px", border: "1px solid #F0EEEC", boxShadow: "0 8px 30px rgba(28,25,23,0.07)" }}>
        {view.at === "loading" && <p style={{ color: "#78716C", fontSize: 14 }}>Loading…</p>}
        {view.at === "leaving" && <p style={{ color: "#78716C", fontSize: 14 }}>Done. Taking you back to the app…</p>}
        {view.at === "error" && <p role="alert" style={{ color: "#B91C1C", fontSize: 14, lineHeight: 1.6 }}>{view.text}</p>}
        {view.at === "ask" && (
          <>
            <h1 style={{ fontFamily: "'Fraunces', serif", fontSize: 22, fontWeight: 600, marginBottom: 12 }}>Connect {view.details.client.name || "this app"}?</h1>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: "#57534E", marginBottom: 16 }}>It will be able to read, add, change and delete everything in your Command Center until you disconnect it.</p>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: "#78716C", marginBottom: 16, overflowWrap: "anywhere" }}>Sends you back to <strong style={{ color: "#1C1917" }}>{hostOf(view.details.redirect_uri)}</strong><br />Signed in as {view.details.user.email}</p>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: "#78716C", marginBottom: 24 }}>Only allow this if you just started connecting an app yourself.</p>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" disabled={busy} onClick={() => decide(false)} style={{ ...btn, background: "#fff", color: "#1C1917", borderColor: "#E7E5E4" }}>Cancel</button>
              <button type="button" disabled={busy} onClick={() => decide(true)} style={{ ...btn, background: "#1C1917", color: "#fff" }}>Allow</button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
