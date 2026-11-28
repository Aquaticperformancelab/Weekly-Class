{
const WC = window.WC;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DAYN = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const OBS_SETS = ["Thoracic + Core", "Bahu & Lats", "Pinggul", "Ankle"];
const DEF_TEMPLATE = [
  { dow: 0, jam: "17.00–19.00", fokus: "Mobility, Underwater & Kick Endurance" },
  { dow: 1, jam: "17.00–19.00", fokus: "Pacing & Threshold" },
  { dow: 2, jam: "17.00–19.00", fokus: "IM & Stroke Correction" },
  { dow: 3, jam: "17.00–19.00", fokus: "Sprint & Power · Dryland + Swim" },
  { dow: 5, jam: "05.00–07.00", fokus: "Race Skills · Start, Turn & Finish" }];
const MOB_LAND = "# Set 1 · Thoracic + Core\nOpen book 6×/sisi\nDead bug streamline 6×/sisi\n2 x 25m Kick on Back Fly @1:30\n\n# Set 2 · Bahu & Lats\n2 ronde\nWall slide streamline 8×\nProne streamline lift-off 5×\n2 x 25m Hammerhead Drills @1:30\n\n# Set 3 · Pinggul\n2 ronde\nHalf-kneeling hip flexor reach 30 dtk/sisi\nSingle-leg glute bridge 8×/sisi\n2 x 30 detik Vertical Kick Fly\n\n# Set 4 · Ankle\n2 ronde\nKneeling ankle sit 15 dtk\nSingle-leg calf raise 10×/sisi\n4 x 25m MAX Underwater @1:30";

// ---------- dates ----------
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const monday = s => { const d = parse(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return iso(d); };
const today = () => iso(new Date());
const dowOf = s => (parse(s).getDay() + 6) % 7;
const short = s => { const d = parse(s); return d.getDate() + " " + MON[d.getMonth()]; };
const fmtM = n => Math.round(n || 0).toLocaleString("id-ID");
const mins = s => Math.round((s || 0) / 60);
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- state ----------
const S = {
  db: null, dl: null, peserta: [], sesi: [], cfg: { kuota: 8, template: DEF_TEMPLATE, est: JSON.parse(JSON.stringify(WC.EST_DEFAULT)) },
  loaded: { p: false, s: false, c: false }, view: "minggu", week: null, draft: null, dirty: false, saving: false, ro: false
};
const est = () => S.cfg.est || WC.EST_DEFAULT;
const pById = id => S.peserta.find(p => p.id === id);
const pName = id => pById(id)?.nick || "?";
const kuotaOf = s => +s.kuota || +S.cfg.kuota || 8;
const isMob = s => /mobility/i.test(s.fokus || "");

let tt; function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 2800); }
function note(h, err) { $("#note").innerHTML = h ? `<div class="notice${err ? " err" : ""}">${h}</div>` : ""; }
const dlg = $("#dlg");
function dlgOpen(html) { $("#dlgBody").innerHTML = html; try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); } }
function dlgClose() { try { dlg.close(); } catch (e) { dlg.removeAttribute("open"); } }
function confirmBox(title, msg, okLabel, danger) {
  return new Promise(res => {
    dlgOpen(`<h3>${esc(title)}</h3><p style="margin:0;color:var(--ink2)">${msg}</p><div class="acts"><button class="btn" id="cNo">Batal</button><button class="btn ${danger ? "danger" : "pri"}" id="cOk">${esc(okLabel)}</button></div>`);
    $("#cNo").onclick = () => { dlgClose(); res(false); }; $("#cOk").onclick = () => { dlgClose(); res(true); };
  });
}
function errMsg(e) {
  const c = e && e.code;
  if (c === "invalid_argument") return "Tidak punya izin menyimpan di halaman ini.";
  if (c === "quota_exceeded") return "Penyimpanan penuh. Hapus sesi lama dulu.";
  if (c === "resource_exhausted") return "Terlalu banyak perubahan sekaligus, coba lagi sebentar.";
  return "Gagal menyimpan" + (e && e.message ? ": " + e.message : "");
}

// ---------- tabs ----------
document.querySelectorAll(".tab").forEach(b => b.onclick = () => go(b.dataset.v));
async function go(v) {
  if (S.view === "sesi" && S.dirty && v !== "sesi") {
    if (!(await confirmBox("Perubahan belum disimpan", "Program sesi ini punya perubahan yang belum disimpan. Tinggalkan tanpa menyimpan?", "Tinggalkan", true))) return;
    S.dirty = false;
  }
  S.view = v;
  document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-selected", b.dataset.v === v || (v === "sesi" && b.dataset.v === "minggu")));
  ["minggu", "sesi", "peserta", "rekap", "atur"].forEach(x => $("#v-" + x).hidden = x !== v);
  render(); window.scrollTo(0, 0);
}
function render() {
  if (S.view === "minggu") renderWeek();
  else if (S.view === "sesi") renderEditor();
  else if (S.view === "peserta") renderPeserta();
  else if (S.view === "rekap") renderRekap();
  else if (S.view === "atur") renderAtur();
}

// ---------- templates ----------
function sectionsFor(fokus) {
  const f = (fokus || "").toLowerCase();
  const W = (name, text = "") => ({ id: uid(), name, kind: "swim", text, min: 0 });
  const L = (name, text = "") => ({ id: uid(), name, kind: "land", text, min: 0 });
  if (/mobility/.test(f)) return [W("Warm Up"), { id: uid(), name: "Mobility + Underwater (sirkuit)", kind: "mix", text: MOB_LAND, min: 0 }, W("Main Set · Kick Endurance"), W("Cool Down")];
  if (/sprint|power|dryland/.test(f)) return [L("Dryland power"), W("Warm Up"), W("Main Set · Sprint"), W("Cool Down")];
  if (/race|start|turn/.test(f)) return [W("Warm Up"), W("Start"), W("Turn"), W("Finish"), W("Cool Down")];
  if (/im|stroke/.test(f)) return [W("Warm Up"), W("Drill / Stroke Correction"), W("Main Set · IM"), W("Cool Down")];
  if (/pacing|threshold/.test(f)) return [W("Warm Up"), W("Pre-set"), W("Main Set · Threshold"), W("Cool Down")];
  return [W("Warm Up"), W("Main Set"), W("Cool Down")];
}
const sessEst = s => WC.estimateProgram(s.program || { sections: [] }, est());

// ---------- WEEK ----------
function renderWeek() {
  const box = $("#v-minggu");
  if (!S.week) S.week = monday(today());
  const ws = S.week, we = addDays(ws, 6);
  const list = S.sesi.filter(s => s.date >= ws && s.date <= we).sort((a, b) => a.date.localeCompare(b.date) || (a.jam || "").localeCompare(b.jam || ""));
  let vol = 0, dur = 0, slots = 0, filled = 0;
  list.forEach(s => { const e = sessEst(s); vol += e.meters; dur += e.total; slots += kuotaOf(s); filled += (s.attendees || []).length; });
  const prevHas = S.sesi.some(s => s.date >= addDays(ws, -7) && s.date < ws);
  box.innerHTML = `
  <div class="bar">
    <button class="btn" id="wPrev" aria-label="Minggu sebelumnya">‹ Minggu lalu</button>
    <button class="btn" id="wNow">Minggu ini</button>
    <button class="btn" id="wNext" aria-label="Minggu berikutnya">Minggu depan ›</button>
    <span class="grow"></span>
    ${list.length ? `<button class="btn pri" id="wPdf">Unduh PDF minggu ini</button>` : ""}
  </div>
  <div class="weekhead"><h2>Minggu ${short(ws)} – ${short(we)}</h2><span class="range">${parse(we).getFullYear()} · ${list.length} sesi</span></div>
  <div class="kpis">
    <div class="kpi"><div class="v num">${fmtM(vol)} m</div><div class="l">Volume renang seminggu</div></div>
    <div class="kpi"><div class="v num">${(dur / 3600).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jam</div><div class="l">Estimasi durasi program</div></div>
    <div class="kpi"><div class="v num">${filled}/${slots || 0}</div><div class="l">Slot peserta terisi</div></div>
    <div class="kpi"><div class="v num">${list.filter(s => (s.program?.sections || []).some(x => (x.text || "").trim())).length}/${list.length}</div><div class="l">Program sudah ditulis</div></div>
  </div>
  ${!list.length && (S.loaded.s) ? `<div class="notice">Minggu ini belum ada sesi. <button class="btn sm pri" id="wGen">Buat jadwal dari template</button> ${prevHas ? `<button class="btn sm" id="wCopy">Salin semua sesi minggu lalu</button>` : ""}</div>` : ""}
  ${!S.loaded.s ? `<div class="notice">Memuat sesi…</div>` : ""}
  <div class="board" id="board"></div>`;
  const board = $("#board"); const td = today();
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i); const col = document.createElement("div"); col.className = "day" + (d === td ? " today" : "");
    col.innerHTML = `<div class="dh"><b>${DAYN[i]}</b><span class="num">${short(d)}</span></div><div class="dbody"></div>`;
    const body = col.querySelector(".dbody");
    const ds = list.filter(s => s.date === d);
    if (!ds.length) body.insertAdjacentHTML("beforeend", `<div class="rest">Libur</div>`);
    ds.forEach(s => {
      const e = sessEst(s); const n = (s.attendees || []).length, k = kuotaOf(s);
      const b = document.createElement("button"); b.className = "card"; b.type = "button";
      b.innerHTML = `<span class="jam num">${esc(s.jam || "")}</span><span class="t">${esc(s.program?.title || s.fokus || "Sesi")}</span>
        ${s.program?.title && s.fokus ? `<span class="m">${esc(s.fokus)}</span>` : ""}
        <span class="m">${e.meters ? `<span><b class="num">${fmtM(e.meters)}</b> m</span>` : ""}${e.total ? `<span><b class="num">${mins(e.total)}</b> mnt</span>` : `<span>program kosong</span>`}<span><b class="num">${n}/${k}</b> peserta</span></span>
        <span class="cap${n >= k ? " full" : ""}"><i style="width:${Math.min(100, n / k * 100)}%"></i></span>`;
      b.onclick = () => openSesi(s.id); body.appendChild(b);
    });
    if (!S.ro) { const a = document.createElement("button"); a.className = "add"; a.type = "button"; a.textContent = "+ Sesi"; a.onclick = () => newSesi(d); body.appendChild(a); }
    board.appendChild(col);
  }
  $("#wPrev").onclick = () => { S.weekSet = true; S.week = addDays(S.week, -7); renderWeek(); };
  $("#wNext").onclick = () => { S.weekSet = true; S.week = addDays(S.week, 7); renderWeek(); };
  $("#wNow").onclick = () => { S.weekSet = true; S.week = monday(today()); renderWeek(); };
  if ($("#wPdf")) $("#wPdf").onclick = () => pdfDialog(list, `Program Weekly Class ${ws}.pdf`);
  if ($("#wGen")) $("#wGen").onclick = genWeek;
  if ($("#wCopy")) $("#wCopy").onclick = copyPrevWeek;
}
async function genWeek() {
  if (!S.db) return;
  const ws = S.week; let n = 0;
  try {
    for (const t of (S.cfg.template || DEF_TEMPLATE)) {
      const date = addDays(ws, +t.dow);
      await S.db.collection("sesi").doc().set({ date, jam: t.jam, fokus: t.fokus, kuota: 0, attendees: [], obs: {}, program: { title: "", notes: "", sections: sectionsFor(t.fokus) }, createdAt: Date.now(), updatedAt: Date.now() });
      n++;
    }
    toast(n + " sesi dibuat");
  } catch (e) { toast(errMsg(e)); }
}
async function copyPrevWeek() {
  const ws = S.week; const src = S.sesi.filter(s => s.date >= addDays(ws, -7) && s.date < ws);
  if (!(await confirmBox("Salin minggu lalu", `${src.length} sesi (jadwal dan program) akan disalin ke minggu ini. Peserta dan catatan observasi tidak ikut disalin.`, "Salin"))) return;
  try {
    for (const s of src) await S.db.collection("sesi").doc().set({ date: addDays(s.date, 7), jam: s.jam, fokus: s.fokus, kuota: s.kuota || 0, attendees: [], obs: {}, program: JSON.parse(JSON.stringify(s.program || { sections: [] })), createdAt: Date.now(), updatedAt: Date.now() });
    toast(src.length + " sesi disalin");
  } catch (e) { toast(errMsg(e)); }
}
function newSesi(date) {
  const t = (S.cfg.template || DEF_TEMPLATE).find(x => +x.dow === dowOf(date));
  S.draft = { id: null, date, jam: t?.jam || "17.00–19.00", fokus: t?.fokus || "", kuota: 0, attendees: [], obs: {}, program: { title: "", notes: "", sections: sectionsFor(t?.fokus || "") } };
  S.dirty = true; go("sesi");
}
function openSesi(id) {
  const s = S.sesi.find(x => x.id === id); if (!s) return;
  S.draft = JSON.parse(JSON.stringify({ attendees: [], obs: {}, program: { title: "", notes: "", sections: [] }, ...s }));
  S.draft.program.sections = (S.draft.program.sections || []).map(x => ({ id: x.id || uid(), min: 0, ...x }));
  S.dirty = false; go("sesi");
}

// ---------- EDITOR ----------
function renderEditor() {
  const box = $("#v-sesi"); const d = S.draft;
  if (!d) { go("minggu"); return; }
  const k = kuotaOf(d);
  box.innerHTML = `
  <div class="bar">
    <button class="btn" id="eBack">‹ Kembali ke minggu</button>
    <span class="grow"></span><span class="dirty" id="eDirty"></span>
    ${d.id ? `<button class="btn" id="eNext">Salin ke minggu depan</button><button class="btn danger" id="eDel">Hapus sesi</button>` : ""}
    <button class="btn" id="ePdf">Unduh PDF</button>
    <button class="btn pri" id="eSave">Simpan</button>
  </div>
  <div class="panel">
    <div class="fields">
      <label class="f">Tanggal<input type="date" id="eDate" value="${esc(d.date)}"></label>
      <label class="f">Jam<input type="text" id="eJam" value="${esc(d.jam || "")}" placeholder="17.00–19.00"></label>
      <label class="f" style="grid-column:span 2">Fokus latihan<input type="text" id="eFokus" value="${esc(d.fokus || "")}"></label>
      <label class="f">Kuota<input type="number" id="eKuota" min="1" max="40" value="${k}"></label>
    </div>
    <label class="f">Judul program<input type="text" id="eTitle" value="${esc(d.program.title || "")}" placeholder="mis. Underwater 15 m + kick endurance" maxlength="90"></label>
  </div>
  <div class="ed">
    <div class="view" style="gap:12px">
      <div class="bar"><h3 style="font-size:22px;text-transform:uppercase" class="grow">Program</h3>
        <button class="btn sm" id="eAddW">+ Set air</button><button class="btn sm" id="eAddL">+ Set darat</button><button class="btn sm" id="eAddX">+ Set campuran</button><button class="btn sm" id="eTpl">Isi kerangka fokus</button></div>
      <details class="help"><summary>Cara menulis supaya volume & durasi terhitung</summary><ul>
        <li><b>Renang:</b> <code>8×100 @1:40</code>, <code>4×50 kick @1:10</code>, <code>3×(4×50 @1:00) r:1:00</code>, <code>400 mix</code> (tanpa interval dihitung dari pace dasar), <code>6×15 m underwater r:30</code>. Kata <code>kick</code>, <code>drill</code>, <code>pull</code>, <code>underwater</code>, <code>max/fast</code> mengubah pace dan dihitung terpisah.</li>
        <li><b>Campuran:</b> darat dan air dalam satu set/sirkuit. Baris berjarak (<code>2 x 25m kick @1:30</code>) dihitung sebagai renang; baris dengan kata <code>kick</code>, <code>vertical</code>, <code>underwater</code>, <code>drill</code> dihitung sebagai waktu di air.</li><li><b>Darat:</b> <code>Open book 6×/sisi</code>, <code>Plank 3×30 dtk</code>, <code>Box jump 4×5</code>, <code>Tabata 8×20/10</code>.</li>
        <li><b>Ronde:</b> baris <code>2 ronde</code> lalu gerakannya, akhiri dengan baris kosong.</li>
        <li><b>Catatan/cue:</b> awali dengan <code>#</code>, tidak dihitung. Isi <b>menit manual</b> kalau set tidak bisa dihitung otomatis.</li></ul></details>
      <div id="secs" class="view" style="gap:10px"></div>
      <label class="f">Catatan pelatih (ikut tercetak)<textarea id="eNotes" rows="3" style="font-family:var(--fb)">${esc(d.program.notes || "")}</textarea></label>
    </div>
    <div class="side" id="side"></div>
  </div>
  <div class="panel" id="pPanel"></div>
  <div class="panel" id="oPanel"></div>`;
  $("#eBack").onclick = () => go("minggu");
  $("#eSave").onclick = saveDraft;
  $("#ePdf").onclick = () => pdfDialog([d], `Program ${d.date} ${(d.fokus || "").split(/[,·]/)[0].trim()}.pdf`);
  if ($("#eDel")) $("#eDel").onclick = delDraft;
  if ($("#eNext")) $("#eNext").onclick = copyNextWeek;
  const bind = (id, fn) => { $(id).oninput = e => { fn(e.target.value); markDirty(); }; };
  bind("#eDate", v => { if (v) d.date = v; });
  bind("#eJam", v => { d.jam = v; renderSide(); });
  bind("#eFokus", v => { d.fokus = v; renderObs(); });
  bind("#eKuota", v => { d.kuota = +v || 0; renderPeople(); });
  bind("#eTitle", v => d.program.title = v);
  bind("#eNotes", v => d.program.notes = v);
  $("#eAddW").onclick = () => { d.program.sections.push({ id: uid(), name: "Set renang", kind: "swim", text: "", min: 0 }); markDirty(); renderSecs(); };
  $("#eAddL").onclick = () => { d.program.sections.push({ id: uid(), name: "Set darat", kind: "land", text: "", min: 0 }); markDirty(); renderSecs(); };
  $("#eAddX").onclick = () => { d.program.sections.push({ id: uid(), name: "Sirkuit darat + air", kind: "mix", text: "", min: 0 }); markDirty(); renderSecs(); };
  $("#eTpl").onclick = async () => {
    const has = d.program.sections.some(x => (x.text || "").trim());
    if (has && !(await confirmBox("Ganti kerangka program", "Set yang sudah kamu tulis akan diganti dengan kerangka sesuai fokus sesi.", "Ganti", true))) return;
    d.program.sections = sectionsFor(d.fokus); markDirty(); renderSecs();
  };
  markDirty(S.dirty);
  renderSecs(); renderPeople(); renderObs();
}
function markDirty(v = true) { S.dirty = v; const el = $("#eDirty"); if (el) el.textContent = v ? "● Belum disimpan" : ""; }
function renderSecs() {
  const box = $("#secs"); const P = S.draft.program; box.innerHTML = "";
  if (!P.sections.length) box.innerHTML = `<div class="notice">Belum ada set. Tambah set air/darat atau pakai kerangka fokus.</div>`;
  P.sections.forEach((sec, i) => {
    const el = document.createElement("div"); el.className = "sec" + (sec.kind === "land" ? " land" : sec.kind === "mix" ? " mix" : "");
    el.innerHTML = `<div class="top">
        <span class="kchip${sec.kind === "land" ? " land" : sec.kind === "mix" ? " mix" : ""}">${i + 1} · ${sec.kind === "land" ? "Darat" : sec.kind === "mix" ? "Campuran" : "Air"}</span>
        <input type="text" class="nm" value="${esc(sec.name || "")}" aria-label="Nama set" maxlength="60">
        <div class="seg" role="group" aria-label="Jenis set"><button type="button" data-k="swim" aria-pressed="${sec.kind === "swim"}">Air</button><button type="button" data-k="land" aria-pressed="${sec.kind === "land"}">Darat</button><button type="button" data-k="mix" aria-pressed="${sec.kind === "mix"}">Campuran</button></div>
        <button type="button" class="btn sm" data-mv="-1" aria-label="Naikkan" ${i === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="btn sm" data-mv="1" aria-label="Turunkan" ${i === P.sections.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" class="btn sm danger" data-del aria-label="Hapus set">×</button></div>
      <textarea rows="${Math.max(3, Math.min(14, (sec.text || "").split("\n").length + 1))}" placeholder="${sec.kind === "land" ? "Open book 6×/sisi&#10;Plank 3×30 dtk" : sec.kind === "mix" ? "2 ronde&#10;Wall slide 8×&#10;2 x 25m kick @1:30" : "4×50 drill @1:10&#10;8×100 @1:40"}">${esc(sec.text || "")}</textarea>
      <div class="bar"><div class="calc" data-calc></div><span class="grow"></span><label class="mini">Menit manual<input type="number" min="0" max="180" value="${sec.min || ""}" placeholder="auto"></label></div>`;
    el.querySelector(".nm").oninput = e => { sec.name = e.target.value; markDirty(); renderSide(); };
    const ta = el.querySelector("textarea");
    ta.oninput = e => { sec.text = e.target.value; markDirty(); calcSec(el, sec); renderSide(); };
    el.querySelector(".mini input").oninput = e => { sec.min = +e.target.value || 0; markDirty(); calcSec(el, sec); renderSide(); };
    el.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { sec.kind = b.dataset.k; markDirty(); renderSecs(); });
    el.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => { const j = i + +b.dataset.mv; [P.sections[i], P.sections[j]] = [P.sections[j], P.sections[i]]; markDirty(); renderSecs(); });
    el.querySelector("[data-del]").onclick = async () => {
      if ((sec.text || "").trim() && !(await confirmBox("Hapus set", `Set “${esc(sec.name || "")}” beserta isinya akan dihapus dari program.`, "Hapus", true))) return;
      P.sections.splice(i, 1); markDirty(); renderSecs();
    };
    box.appendChild(el); calcSec(el, sec);
  });
  renderSide();
}
function calcSec(el, sec) {
  const e = WC.estimateSection(sec, est());
  const missing = e.lines.filter(l => !l.how && !l.note && !l.round).length;
  el.querySelector("[data-calc]").innerHTML = `${sec.kind !== "land" ? `<span><b class="num">${fmtM(e.meters)}</b> m</span>` : ""}${sec.kind === "mix" ? `<span>darat <b class="num">${mins(e.land)}</b>′ · air <b class="num">${mins(e.water)}</b>′</span>` : ""}<span><b class="num">${e.total ? WC.fmtD(e.total) : "–"}</b>${e.manual ? " (manual)" : ""}</span>${missing ? `<span style="color:var(--warn)">${missing} baris tidak terhitung</span>` : ""}`;
}
function renderSide() {
  const d = S.draft; const e = WC.estimateProgram(d.program, est()); const avail = WC.slotMinutes(d.jam);
  const tm = mins(e.total);
  const fit = avail ? (tm > avail ? `<span class="fit over">${tm - avail} mnt melebihi slot ${avail} mnt</span>` : `<span class="fit ok">Sisa ${avail - tm} mnt dari slot ${avail} mnt</span>`) : "";
  const tot = Math.max(1, e.total);
  const COL = ["#3FD0F2", "#7FA6FF", "#5AD6B1", "#F2B65A", "#C4A2FF", "#FF9A72", "#9DB0D6", "#4FD18B"];
  const segs = e.secs.map(({ s, e: x }, i) => ({ n: s.name || "Set " + (i + 1), w: x.total / tot * 100, c: COL[i % COL.length], t: x.total }));
  const rows = e.secs.map(({ s, e: x }, i) => `<tr class="sh"><td>${i + 1}. ${esc(s.name || "")}</td><td class="r num">${x.meters ? fmtM(x.meters) + " m" : ""}</td><td class="r num">${x.total ? WC.fmtD(x.total) : "–"}</td></tr>` +
    x.lines.map(l => `<tr class="${l.note ? "note" : l.how ? "" : "miss"}"><td>${s.kind === "mix" && !l.note && !l.round ? `<span class="kchip${l.dom === "water" ? "" : " land"}" style="font-size:10px;margin-right:6px">${l.dom === "water" ? "Air" : "Darat"}</span>` : ""}${esc(l.text)}${l.how && !l.note ? `<div style="font-size:12px;color:var(--ink2)">${esc(l.how)}</div>` : ""}</td><td class="r num">${l.meters ? fmtM(l.meters) : ""}</td><td class="r num">${l.sec ? WC.fmtD(l.sec) : l.note ? "" : "–"}</td></tr>`).join("")).join("");
  $("#side").innerHTML = `<div class="meter">
      <div class="big"><div><div class="v num">${fmtM(e.meters)}<span style="font-size:.5em"> m</span></div><div class="l">Volume renang</div></div>
      <div><div class="v num">${tm}<span style="font-size:.5em"> mnt</span></div><div class="l">Estimasi durasi · darat ${mins(e.land)} / air ${mins(e.water)}</div></div></div>
      ${fit}
      <div class="stack">${segs.map(g => `<i style="width:${g.w}%;background:${g.c}" title="${esc(g.n)}"></i>`).join("")}</div>
      <div class="legend">${segs.map(g => `<span style="--c:${g.c}">${esc(g.n)} · ${mins(g.t)}′</span>`).join("")}</div>
      <div class="tags"><div><b class="num">${fmtM(e.byTag.swim)}</b>swim</div><div><b class="num">${fmtM(e.byTag.kick)}</b>kick</div><div><b class="num">${fmtM(e.byTag.drill + e.byTag.pull)}</b>drill/pull</div><div><b class="num">${fmtM(e.byTag.uw)}</b>underwater</div></div>
    </div>
    <details class="panel" style="gap:8px"><summary class="lbl" style="cursor:pointer;min-height:32px;display:flex;align-items:center">Rincian perhitungan per baris</summary>
      <div class="scroll"><table><thead><tr><th>Baris</th><th class="r">m</th><th class="r">Durasi</th></tr></thead><tbody>${rows || `<tr><td colspan="3" class="empty">Belum ada isi.</td></tr>`}</tbody></table></div></details>`;
}
function renderPeople() {
  const d = S.draft; const k = kuotaOf(d); const box = $("#pPanel");
  const avail = S.peserta.filter(p => !(d.attendees || []).includes(p.id)).sort((a, b) => a.nick.localeCompare(b.nick));
  box.innerHTML = `<div class="bar"><h3 class="grow">Peserta sesi</h3><span class="pill ${d.attendees.length >= k ? "warn" : "ok"}">${d.attendees.length}/${k} terisi</span></div>
    <div class="chips">${d.attendees.map(id => `<span class="chip">${esc(pName(id))}<button type="button" data-rm="${esc(id)}" aria-label="Keluarkan ${esc(pName(id))}">×</button></span>`).join("") || `<span class="empty">Belum ada peserta.</span>`}</div>
    <div class="bar"><select id="pAdd" aria-label="Pilih peserta"><option value="">Tambah peserta…</option>${avail.map(p => `<option value="${esc(p.id)}">${esc(p.nick)} · ${esc(p.full || "")}</option>`).join("")}</select>
    ${d.attendees.length >= k ? `<span class="empty">Kuota penuh.</span>` : ""}</div>`;
  box.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { d.attendees = d.attendees.filter(x => x !== b.dataset.rm); markDirty(); renderPeople(); renderObs(); });
  $("#pAdd").onchange = e => {
    const v = e.target.value; if (!v) return;
    if (d.attendees.length >= k) { toast("Kuota sesi sudah penuh"); e.target.value = ""; return; }
    d.attendees.push(v); markDirty(); renderPeople(); renderObs();
  };
}
function renderObs() {
  const d = S.draft; const box = $("#oPanel"); const mob = isMob(d);
  d.obs = d.obs || {};
  if (!d.attendees.length) { box.innerHTML = `<h3>Observasi</h3><span class="empty">Tambahkan peserta untuk mencatat observasi.</span>`; return; }
  const opt = v => ["", "OK", "L", "K"].map(o => `<option value="${o}"${v === o ? " selected" : ""}>${o || "–"}</option>`).join("");
  box.innerHTML = `<h3>Observasi</h3>
    <p class="empty" style="margin:0">${mob ? "Tandai tiap set: <b>OK</b> aman, <b>L</b> kurang lentur, <b>K</b> kurang kontrol/kekuatan. Polanya terkumpul di tab Peserta." : "Catatan singkat per peserta untuk sesi ini."}</p>
    <div class="obs">${mob ? `<span class="h">Peserta</span>${OBS_SETS.map((n, i) => `<span class="h">Set ${i + 1} · ${n}</span>`).join("")}<span class="h">Catatan</span>` : ""}
    ${d.attendees.map(id => { const o = d.obs[id] || { s: ["", "", "", ""], note: "" };
      return `<span class="nm"><b>${esc(pName(id))}</b></span>${mob ? o.s.map((v, i) => `<select data-o="${esc(id)}" data-i="${i}" class="${esc(v)}" aria-label="Set ${i + 1} ${esc(pName(id))}">${opt(v)}</select>`).join("") : ""}
      <input type="text" data-n="${esc(id)}" value="${esc(o.note || "")}" placeholder="catatan" style="${mob ? "" : "grid-column:2/-1"}">`; }).join("")}</div>`;
  if (!mob) box.querySelector(".obs").style.gridTemplateColumns = "7em minmax(0,1fr)";
  box.querySelectorAll("[data-o]").forEach(sl => sl.onchange = () => { const id = sl.dataset.o; const o = d.obs[id] = d.obs[id] || { s: ["", "", "", ""], note: "" }; o.s[+sl.dataset.i] = sl.value; sl.className = sl.value; markDirty(); });
  box.querySelectorAll("[data-n]").forEach(inp => inp.oninput = () => { const id = inp.dataset.n; const o = d.obs[id] = d.obs[id] || { s: ["", "", "", ""], note: "" }; o.note = inp.value; markDirty(); });
}
function cleanDraft(d) {
  const obs = {}; (d.attendees || []).forEach(id => { if (d.obs && d.obs[id]) obs[id] = d.obs[id]; });
  return { date: d.date, jam: d.jam || "", fokus: d.fokus || "", kuota: +d.kuota || 0, attendees: d.attendees || [], obs,
    program: { title: d.program.title || "", notes: d.program.notes || "", sections: d.program.sections.map(x => ({ id: x.id, name: x.name || "", kind: x.kind, text: x.text || "", min: +x.min || 0 })) },
    createdAt: d.createdAt || Date.now(), updatedAt: Date.now() };
}
async function saveDraft() {
  if (!S.db || S.saving) return; const d = S.draft;
  if (!d.date) { toast("Isi tanggal dulu"); return; }
  S.saving = true; $("#eSave").disabled = true;
  try {
    const body = cleanDraft(d);
    if (d.id) await S.db.doc("sesi/" + d.id).set(body);
    else { const ref = S.db.collection("sesi").doc(); await ref.set(body); d.id = ref.id; d.createdAt = body.createdAt; }
    markDirty(false); toast("Program tersimpan"); S.week = monday(d.date); renderEditor();
  } catch (e) { toast(errMsg(e)); if (e && e.code === "invalid_argument") setRO(); }
  finally { S.saving = false; const b = $("#eSave"); if (b) b.disabled = S.ro; }
}
async function delDraft() {
  const d = S.draft;
  if (!(await confirmBox("Hapus sesi", `Sesi ${esc(DAYN[dowOf(d.date)])} ${short(d.date)} beserta program, daftar peserta, dan observasinya akan dihapus permanen.`, "Hapus permanen", true))) return;
  try { await S.db.doc("sesi/" + d.id).delete(); S.dirty = false; toast("Sesi dihapus"); go("minggu"); } catch (e) { toast(errMsg(e)); }
}
async function copyNextWeek() {
  const d = S.draft; const nd = addDays(d.date, 7);
  const ex = S.sesi.find(s => s.date === nd && s.jam === d.jam);
  if (ex && !(await confirmBox("Sesi sudah ada", `Sudah ada sesi ${short(nd)} ${esc(d.jam)}. Programnya akan ditimpa dengan program ini (peserta tetap).`, "Timpa", true))) return;
  try {
    const prog = cleanDraft(d).program;
    if (ex) await S.db.doc("sesi/" + ex.id).update({ program: prog, updatedAt: Date.now() });
    else await S.db.collection("sesi").doc().set({ date: nd, jam: d.jam, fokus: d.fokus, kuota: +d.kuota || 0, attendees: [], obs: {}, program: prog, createdAt: Date.now(), updatedAt: Date.now() });
    toast("Program disalin ke " + short(nd));
  } catch (e) { toast(errMsg(e)); }
}

// ---------- PDF ----------
function pdfDialog(list, filename) {
  if (!S.dl) { toast("Unduhan tidak tersedia di tampilan ini"); return; }
  dlgOpen(`<h3>Unduh PDF</h3><p style="margin:0;color:var(--ink2)">${list.length} sesi, satu halaman per sesi, ukuran A4.${S.view === "sesi" && S.dirty ? " Perubahan yang belum disimpan ikut tercetak." : ""}</p>
    <label class="f" style="flex-direction:row;align-items:center;gap:8px;font-size:15px;color:var(--ink)"><input type="checkbox" id="pdRoster" checked style="width:20px;height:20px"> Sertakan daftar peserta + kolom hadir</label>
    <div class="acts"><button class="btn" id="pdC">Batal</button><button class="btn pri" id="pdGo">Unduh PDF</button></div>`);
  $("#pdC").onclick = dlgClose;
  $("#pdGo").onclick = async () => {
    const withRoster = $("#pdRoster").checked;
    const J = window.jspdf && window.jspdf.jsPDF;
    if (!J) { toast("Pembuat PDF belum termuat, coba lagi sebentar"); return; }
    $("#pdGo").disabled = true;
    try {
      const peserta = {}; S.peserta.forEach(p => peserta[p.id] = p);
      const doc = WC.buildPdf(J, list.slice().sort((a, b) => a.date.localeCompare(b.date)), { cfg: est(), peserta, withRoster });
      const blob = doc.output("blob");
      await S.dl.save({ filename: filename.replace(/[\\/:*?"<>|]/g, "-"), data: blob });
      dlgClose(); toast("PDF tersimpan");
    } catch (e) {
      $("#pdGo").disabled = false;
      toast(e && e.code === "declined" ? "Unduhan dibatalkan" : "PDF gagal dibuat" + (e && e.message ? ": " + e.message : ""));
    }
  };
}

// ---------- PESERTA ----------
function pattern(pid) {
  const cnt = OBS_SETS.map(() => ({ L: 0, K: 0, n: 0 }));
  S.sesi.forEach(s => { const o = s.obs && s.obs[pid]; if (!o || !isMob(s)) return; (o.s || []).forEach((v, i) => { if (!v || !cnt[i]) return; cnt[i].n++; if (v === "L" || v === "K") cnt[i][v]++; }); });
  return cnt;
}
function renderPeserta() {
  const box = $("#v-peserta");
  const list = S.peserta.slice().sort((a, b) => a.nick.localeCompare(b.nick));
  const sessCount = id => S.sesi.filter(s => (s.attendees || []).includes(id)).length;
  box.innerHTML = `<div class="bar"><h2 style="font-size:30px;text-transform:uppercase" class="grow">Peserta</h2>${S.ro ? "" : `<button class="btn pri" id="pNew">+ Peserta baru</button>`}</div>
  <div class="panel"><div class="scroll"><table class="stk"><thead><tr><th>Panggilan</th><th>Nama lengkap</th><th class="r">Usia</th><th class="r">PB 50 Free</th><th class="r">PB 100 Free</th><th class="r">Sesi</th><th>Pola observasi (L/K)</th><th></th></tr></thead><tbody>
  ${list.map(p => { const pt = pattern(p.id); const flags = pt.map((c, i) => c.L + c.K ? `<span>Set ${i + 1}: <b>${c.L ? c.L + "L" : ""}${c.L && c.K ? " " : ""}${c.K ? c.K + "K" : ""}</b>/${c.n}</span>` : "").filter(Boolean).join(" · ");
    return `<tr><td><b>${esc(p.nick)}</b></td><td>${esc(p.full || "")}</td><td class="r num">${esc(p.age ?? "")}</td><td class="r num">${esc(p.pb50 || "–")}</td><td class="r num">${esc(p.pb100 || "–")}</td><td class="r num">${sessCount(p.id)}</td><td class="pattern">${flags || "–"}</td><td class="r">${S.ro ? "" : `<button class="btn sm" data-ed="${esc(p.id)}">Edit</button>`}</td></tr>`; }).join("") || `<tr><td colspan="8" class="empty">${S.loaded.p ? "Belum ada peserta." : "Memuat…"}</td></tr>`}
  </tbody></table></div>
  <p class="empty" style="margin:0">Pola observasi dihitung dari sesi Mobility: berapa kali anak ditandai L (kurang lentur) atau K (kurang kontrol) di tiap set, dari total sesi yang diamati.</p></div>`;
  if ($("#pNew")) $("#pNew").onclick = () => editPeserta(null);
  box.querySelectorAll("[data-ed]").forEach(b => b.onclick = () => editPeserta(pById(b.dataset.ed)));
}
function editPeserta(p) {
  const isNew = !p; p = p || { nick: "", full: "", age: "", pb50: "", pb100: "" };
  dlgOpen(`<h3>${isNew ? "Peserta baru" : "Edit peserta"}</h3>
    <div class="fields"><label class="f">Nama panggilan<input type="text" id="xN" value="${esc(p.nick)}" maxlength="30"></label><label class="f">Usia<input type="number" id="xA" value="${esc(p.age ?? "")}" min="4" max="60"></label></div>
    <label class="f">Nama lengkap<input type="text" id="xF" value="${esc(p.full || "")}" maxlength="90"></label>
    <div class="fields"><label class="f">PB 50 Free<input type="text" id="x5" value="${esc(p.pb50 || "")}" placeholder="26.41" inputmode="decimal"></label><label class="f">PB 100 Free<input type="text" id="x1" value="${esc(p.pb100 || "")}" placeholder="57.97" inputmode="decimal"></label></div>
    <div class="acts">${isNew ? "" : `<button class="btn danger" id="xD" style="margin-right:auto">Hapus</button>`}<button class="btn" id="xC">Batal</button><button class="btn pri" id="xS">Simpan</button></div>`);
  $("#xC").onclick = dlgClose;
  $("#xS").onclick = async () => {
    const nick = $("#xN").value.trim().toUpperCase(); if (!nick) { toast("Isi nama panggilan"); return; }
    if (S.peserta.some(x => x.nick.toUpperCase() === nick && x.id !== p.id)) { toast("Nama panggilan sudah dipakai, bedakan misalnya “DIKA A”"); return; }
    const body = { nick, full: $("#xF").value.trim().toUpperCase(), age: +$("#xA").value || null, pb50: $("#x5").value.trim(), pb100: $("#x1").value.trim(), updatedAt: Date.now() };
    try { if (isNew) await S.db.collection("peserta").doc().set({ ...body, createdAt: Date.now() }); else await S.db.doc("peserta/" + p.id).set({ ...body, createdAt: p.createdAt || Date.now() }); dlgClose(); toast("Peserta tersimpan"); } catch (e) { toast(errMsg(e)); }
  };
  if (!isNew) $("#xD").onclick = async () => {
    const n = S.sesi.filter(s => (s.attendees || []).includes(p.id)).length;
    if (!(await confirmBox("Hapus peserta", `${esc(p.nick)} akan dihapus dari daftar peserta${n ? ` dan dari ${n} sesi yang diikutinya` : ""}.`, "Hapus", true))) return;
    try {
      for (const s of S.sesi.filter(s => (s.attendees || []).includes(p.id))) { const obs = { ...(s.obs || {}) }; delete obs[p.id]; await S.db.doc("sesi/" + s.id).update({ attendees: s.attendees.filter(x => x !== p.id), obs, updatedAt: Date.now() }); }
      await S.db.doc("peserta/" + p.id).delete(); toast("Peserta dihapus");
    } catch (e) { toast(errMsg(e)); }
  };
}

// ---------- REKAP ----------
function renderRekap() {
  const box = $("#v-rekap");
  const list = S.sesi.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.jam || "").localeCompare(b.jam || ""));
  let tv = 0, td = 0, tf = 0, tk = 0;
  const rows = list.map((s, i) => { const e = sessEst(s); const n = (s.attendees || []).length, k = kuotaOf(s); tv += e.meters; td += e.total; tf += n; tk += k;
    const st = n >= k ? `<span class="pill warn">Penuh</span>` : n ? `<span class="pill ok">Tersedia</span>` : `<span class="pill mute">Kosong</span>`;
    return `<tr><td class="num">S${i + 1}</td><td class="num">${DAYN[dowOf(s.date)]}, ${short(s.date)}</td><td class="num">${esc(s.jam || "")}</td><td>${esc(s.fokus || "")}</td><td class="r num">${n}/${k}</td><td>${st}</td><td class="r num">${e.meters ? fmtM(e.meters) + " m" : "–"}</td><td class="r num">${e.total ? mins(e.total) + " mnt" : "–"}</td><td>${(s.attendees || []).map(pName).map(esc).join(", ")}</td><td><button class="btn sm" data-op="${esc(s.id)}">Buka</button></td></tr>`; }).join("");
  box.innerHTML = `<h2 style="font-size:30px;text-transform:uppercase">Rekap sesi</h2>
  <div class="kpis"><div class="kpi"><div class="v num">${list.length}</div><div class="l">Sesi</div></div><div class="kpi"><div class="v num">${tf}/${tk}</div><div class="l">Slot terisi</div></div><div class="kpi"><div class="v num">${fmtM(tv)} m</div><div class="l">Volume total</div></div><div class="kpi"><div class="v num">${(td / 3600).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jam</div><div class="l">Durasi program total</div></div></div>
  <div class="panel"><div class="scroll"><table class="stk"><thead><tr><th>Sesi</th><th>Tanggal</th><th>Jam</th><th>Fokus</th><th class="r">Terisi</th><th>Status</th><th class="r">Volume</th><th class="r">Durasi</th><th>Peserta</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="10" class="empty">${S.loaded.s ? "Belum ada sesi." : "Memuat…"}</td></tr>`}</tbody></table></div></div>`;
  box.querySelectorAll("[data-op]").forEach(b => b.onclick = () => openSesi(b.dataset.op));
}

// ---------- ATUR ----------
function renderAtur() {
  const box = $("#v-atur"); const c = S.cfg; const e = est();
  const tpl = (c.template || DEF_TEMPLATE).slice().sort((a, b) => a.dow - b.dow);
  box.innerHTML = `<h2 style="font-size:30px;text-transform:uppercase">Pengaturan</h2>
  <div class="panel"><h3>Kuota & template jadwal</h3>
    <label class="f" style="max-width:200px">Kuota default per sesi<input type="number" id="aK" min="1" max="40" value="${+c.kuota || 8}"></label>
    <div class="lbl">Template mingguan (dipakai tombol “Buat jadwal dari template”)</div>
    <div id="aT" class="view" style="gap:8px">${tpl.map(t => tplRow(t)).join("")}</div>
    <div class="bar"><button class="btn sm" id="aTAdd">+ Hari</button></div></div>
  <div class="panel"><h3>Dasar estimasi durasi</h3>
    <p class="empty" style="margin:0">Dipakai untuk set tanpa interval. Untuk grup usia campuran, pakai pace rata-rata grup.</p>
    <div class="fields">
      <label class="f">Pace dasar /100 m<input type="text" id="sP" value="${WC.fmtClock(e.easyPace)}"></label>
      <label class="f">Istirahat antar repetisi (dtk)<input type="number" id="sR" min="0" value="${e.swimRest}"></label>
      <label class="f">Istirahat repetisi sprint (dtk)<input type="number" id="sS" min="0" value="${e.sprintRest}"></label>
      <label class="f">Transisi antar set air (dtk)<input type="number" id="sT" min="0" value="${e.swimTrans}"></label>
      <label class="f">Transisi antar gerakan darat (dtk)<input type="number" id="gT" min="0" value="${e.transition}"></label>
    </div>
    <div class="scroll"><table><thead><tr><th>Jenis gerakan darat</th><th class="r">Dtk / repetisi</th><th class="r">Istirahat antar set (dtk)</th></tr></thead><tbody>
    ${Object.entries(e.cats).map(([k, x]) => `<tr><td>${esc(x.label)}</td><td class="r"><input type="number" step="0.5" min="0" id="c-${k}-s" value="${x.spr}" style="width:90px"></td><td class="r"><input type="number" min="0" id="c-${k}-r" value="${x.rest}" style="width:90px"></td></tr>`).join("")}
    </tbody></table></div></div>
  <div class="bar"><button class="btn" id="aReset">Kembalikan estimasi bawaan</button><span class="grow"></span><button class="btn pri" id="aSave">Simpan pengaturan</button></div>`;
  $("#aTAdd").onclick = () => $("#aT").insertAdjacentHTML("beforeend", tplRow({ dow: 4, jam: "17.00–19.00", fokus: "" }));
  box.addEventListener("click", ev => { const r = ev.target.closest("[data-tdel]"); if (r) r.closest(".tpl").remove(); });
  $("#aReset").onclick = () => { S.cfg.est = JSON.parse(JSON.stringify(WC.EST_DEFAULT)); renderAtur(); toast("Bawaan dipulihkan, tekan Simpan untuk menyimpan"); };
  $("#aSave").onclick = async () => {
    const pace = WC.parseT($("#sP").value); if (!pace) { toast("Format pace mis. 1:45"); return; }
    const cats = {}; Object.keys(e.cats).forEach(k => cats[k] = { label: e.cats[k].label, spr: +$(`#c-${k}-s`).value || 0, rest: +$(`#c-${k}-r`).value || 0 });
    const template = [...document.querySelectorAll(".tpl")].map(r => ({ dow: +r.querySelector("select").value, jam: r.querySelector(".tj").value.trim(), fokus: r.querySelector(".tf").value.trim() })).filter(t => t.fokus || t.jam);
    const body = { kuota: +$("#aK").value || 8, template, est: { easyPace: pace, swimRest: +$("#sR").value || 0, sprintRest: +$("#sS").value || 0, swimTrans: +$("#sT").value || 0, transition: +$("#gT").value || 0, cats }, updatedAt: Date.now() };
    try { await S.db.doc("config/main").set(body); toast("Pengaturan tersimpan"); } catch (err) { toast(errMsg(err)); }
  };
}
const tplRow = t => `<div class="tpl bar"><select aria-label="Hari">${DAYN.map((n, i) => `<option value="${i}"${+t.dow === i ? " selected" : ""}>${n}</option>`).join("")}</select><input type="text" class="tj" value="${esc(t.jam)}" placeholder="17.00–19.00" style="width:140px"><input type="text" class="tf grow" value="${esc(t.fokus)}" placeholder="Fokus latihan"><button type="button" class="btn sm danger" data-tdel aria-label="Hapus hari">×</button></div>`;

function setRO() {
  S.ro = true; note("Halaman ini hanya bisa dibaca dengan akses kamu. Perubahan tidak akan tersimpan.");
}

// ---------- boot ----------
renderWeek();
(async () => {
  let db, dl, be = null;
  if (window.WC_BACKEND) {
    be = await window.WC_BACKEND();
    if (!be) return;
    db = be.db; dl = be.dl;
  } else {
    [db, dl] = await Promise.all([window.claude?.use?.("db") ?? null, window.claude?.use?.("downloads") ?? null].map(p => Promise.resolve(p).catch(() => null)));
  }
  S.dl = dl;
  if (!db) { $("#sync").textContent = "Offline"; note("Penyimpanan data tidak tersedia di tampilan ini. Buka artifact ini di claude.ai dalam keadaan masuk (login).", true); return; }
  S.db = db;
  if (be) { if (!be.isCoach) { S.ro = true; note(`Akun <b>${esc(be.email)}</b> belum terdaftar sebagai coach, jadi data tidak bisa dibuka. Jalankan perintah di README (Langkah 4) untuk email ini, lalu muat ulang halaman.`, true); return; } }
  else { try { const u = await window.claude.use("user"); if (u && u.can) { const w = await u.can("data.write"); if (w === false) setRO(); } } catch (e) { } }
  const timer = setTimeout(() => { if (!S.loaded.s) note("Data belum bisa dijangkau. Periksa koneksi; halaman akan memperbarui sendiri.", true); }, 10000);
  const done = () => { if (S.loaded.s && S.loaded.p) { clearTimeout(timer); note(""); if (!window.WC_BACKEND) $("#sync").textContent = "Tersimpan otomatis di cloud"; } };
  const onErr = e => { clearTimeout(timer); note("Data tidak bisa dimuat (" + esc(e && e.code) + ").", true); };
  db.collection("peserta").onSnapshot(q => { S.peserta = q.docs.map(d => ({ id: d.id, ...d.data() })); S.loaded.p = true; done(); if (S.view !== "sesi") render(); else { renderPeople(); renderObs(); } }, onErr);
  db.collection("sesi").onSnapshot(q => { S.sesi = q.docs.map(d => ({ id: d.id, ...d.data() })); if (!S.weekSet) { S.weekSet = true; const cur = monday(today()); if (!S.sesi.some(x => x.date >= cur && x.date <= addDays(cur, 6))) { const up = S.sesi.map(x => x.date).filter(x => x > cur).sort()[0]; if (up) S.week = monday(up); } } S.loaded.s = true; done(); if (S.view !== "sesi") render(); }, onErr);
  db.doc("config/main").onSnapshot(d => { if (d.exists) S.cfg = { ...S.cfg, ...d.data() }; S.loaded.c = true; if (S.view !== "sesi") render(); else renderSide(); }, onErr);
})();
}
