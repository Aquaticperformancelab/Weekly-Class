/* Devilrays Weekly Class — Supabase backend for the GitHub Pages version.
   Gives app.js the same small db/downloads interface it uses inside Claude. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const cfg = Object.assign({}, window.WC_CONFIG || {});
  // Rapikan URL: terima juga ".../rest/v1/", garis miring di akhir, atau alamat dashboard Supabase
  (function () {
    let u = String(cfg.supabaseUrl || "").trim();
    let m = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
    if (m) u = "https://" + m[1] + ".supabase.co";
    m = u.match(/^(?:https?:\/\/)?([a-z0-9-]+\.supabase\.(?:co|in))/i);
    if (m) u = "https://" + m[1];
    cfg.supabaseUrl = u;
    cfg.supabaseKey = String(cfg.supabaseKey || "").trim();
  })();
  const POLL_MS = 30000;

  function fail(msg) {
    const box = $("#login");
    box.hidden = false; document.querySelector("main").hidden = true;
    box.querySelector(".lg-form").hidden = true;
    const m = box.querySelector(".lg-msg"); m.textContent = msg; m.className = "lg-msg err";
  }

  window.WC_BACKEND = async function () {
    if (!cfg.supabaseUrl || /XXXX/.test(cfg.supabaseUrl) || !cfg.supabaseKey || /XXXX/.test(cfg.supabaseKey)) { fail("File config.js belum diisi. Isi supabaseUrl dan supabaseKey (lihat README, Langkah 3)."); return null; }
    if (/^sb_secret_|service_role/.test(cfg.supabaseKey)) { fail("config.js berisi SECRET key. Hapus segera dan ganti dengan Publishable key (sb_publishable_…)."); return null; }
    if (!window.supabase || !window.supabase.createClient) { fail("Library Supabase gagal dimuat. Periksa koneksi internet lalu muat ulang."); return null; }
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

    // ---------- login ----------
    let { data: { session } } = await sb.auth.getSession();
    if (!session) session = await loginScreen(sb);
    const email = session.user.email || "";
    const out = $("#sync");
    out.innerHTML = "";
    const who = document.createElement("span"); who.textContent = email + " · "; out.appendChild(who);
    const so = document.createElement("button"); so.type = "button"; so.className = "lg-out"; so.textContent = "Keluar";
    so.onclick = async () => { await sb.auth.signOut(); location.reload(); };
    out.appendChild(so);

    const { data: isCoach, error: ce } = await sb.rpc("wc_is_coach");
    if (ce) { fail(/invalid path/i.test(ce.message) ? "Alamat Supabase di config.js tidak dikenali (" + cfg.supabaseUrl + "). Isinya harus seperti https://abcdefgh.supabase.co" : /function|schema cache|wc_is_coach/i.test(ce.message) ? "Database belum disiapkan: jalankan supabase/1-schema.sql di project yang sama dengan config.js (README, Langkah 2)." : "Gagal menghubungi database: " + ce.message); return null; }

    // ---------- db shim ----------
    const cache = new Map();        // coll -> Map(id -> data)
    const collSubs = new Map();     // coll -> Set(fn)
    const docSubs = new Map();      // path -> Set(fn)
    const toErr = e => ({ code: e && (e.code === "42501" || /row-level security/i.test(e.message || "")) ? "invalid_argument" : "unavailable", message: e && e.message || "Gagal" });
    const split = p => { const i = p.lastIndexOf("/"); return [p.slice(0, i), p.slice(i + 1)]; };
    const coll = c => { if (!cache.has(c)) cache.set(c, new Map()); return cache.get(c); };
    function notify(c) {
      const m = coll(c);
      const docs = [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([id, d]) => ({ id, exists: true, data: () => d }));
      (collSubs.get(c) || new Set()).forEach(fn => fn({ docs, size: docs.length, empty: !docs.length }));
      for (const [path, set] of docSubs) {
        const [pc, id] = split(path); if (pc !== c) continue;
        const d = m.get(id); set.forEach(fn => fn({ id, exists: d !== undefined, data: () => d }));
      }
    }
    async function load(c) {
      const { data, error } = await sb.from("wc_docs").select("doc_id,data").eq("coll", c);
      if (error) throw toErr(error);
      const m = new Map(); data.forEach(r => m.set(r.doc_id, r.data)); cache.set(c, m); notify(c);
    }
    const watched = new Set();
    function watch(c, onErr) {
      if (watched.has(c)) { notify(c); return; }
      watched.add(c); load(c).catch(onErr);
    }
    const refreshAll = () => { watched.forEach(c => load(c).catch(() => { })); };
    setInterval(() => { if (document.visibilityState === "visible") refreshAll(); }, POLL_MS);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshAll(); });

    function docRef(path) {
      const [c, id] = split(path);
      return {
        id, path,
        async set(data) {
          const { error } = await sb.from("wc_docs").upsert({ path, coll: c, doc_id: id, data, updated_at: new Date().toISOString() });
          if (error) throw toErr(error);
          coll(c).set(id, data); notify(c);
        },
        async update(part) {
          let cur = coll(c).get(id);
          if (cur === undefined) {
            const { data, error } = await sb.from("wc_docs").select("data").eq("path", path).maybeSingle();
            if (error) throw toErr(error);
            if (!data) throw { code: "invalid_argument", message: "Dokumen tidak ada" };
            cur = data.data;
          }
          await this.set({ ...cur, ...part });
        },
        async delete() {
          const { error } = await sb.from("wc_docs").delete().eq("path", path);
          if (error) throw toErr(error);
          coll(c).delete(id); notify(c);
        },
        onSnapshot(next, err) {
          if (!docSubs.has(path)) docSubs.set(path, new Set());
          docSubs.get(path).add(next); watch(c, err || (() => { }));
          return () => docSubs.get(path).delete(next);
        }
      };
    }
    const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const db = {
      doc: docRef,
      collection(c) {
        return {
          path: c,
          doc: id => docRef(c + "/" + (id || newId())),
          async add(data) { const r = docRef(c + "/" + newId()); await r.set(data); return r; },
          onSnapshot(next, err) {
            if (!collSubs.has(c)) collSubs.set(c, new Set());
            collSubs.get(c).add(next); watch(c, err || (() => { }));
            return () => collSubs.get(c).delete(next);
          }
        };
      }
    };

    // ---------- downloads shim ----------
    const dl = {
      async save({ filename, data }) {
        const blob = data instanceof Blob ? data : new Blob([data]);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        return { status: "saved" };
      }
    };
    return { db, dl, isCoach: !!isCoach, email };
  };

  function loginScreen(sb) {
    return new Promise(resolve => {
      const box = $("#login"); const main = document.querySelector("main");
      box.hidden = false; main.hidden = true;
      const msg = box.querySelector(".lg-msg");
      const say = (t, err) => { msg.textContent = t; msg.className = "lg-msg" + (err ? " err" : ""); };
      let mode = "in";
      const sw = $("#lgSwitch"), go = $("#lgGo"), title = $("#lgTitle");
      const setMode = m => { mode = m; title.textContent = m === "in" ? "Masuk" : "Daftar akun baru"; go.textContent = m === "in" ? "Masuk" : "Daftar"; sw.textContent = m === "in" ? "Belum punya akun? Daftar" : "Sudah punya akun? Masuk"; say(""); };
      sw.onclick = () => setMode(mode === "in" ? "up" : "in");
      box.querySelector("form").onsubmit = async e => {
        e.preventDefault();
        const email = $("#lgEmail").value.trim(), password = $("#lgPass").value;
        if (!email || password.length < 6) { say("Isi email dan password (minimal 6 karakter).", true); return; }
        go.disabled = true; say(mode === "in" ? "Masuk…" : "Mendaftar…");
        const r = mode === "in" ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
        go.disabled = false;
        if (r.error) { say(/invalid login/i.test(r.error.message) ? "Email atau password salah." : r.error.message, true); return; }
        if (!r.data.session) { say("Akun dibuat, tapi Supabase meminta konfirmasi email. Matikan 'Confirm email' (README, Langkah 4) atau klik link di email, lalu masuk.", true); setMode("in"); return; }
        box.hidden = true; main.hidden = false; resolve(r.data.session);
      };
    });
  }
})();
