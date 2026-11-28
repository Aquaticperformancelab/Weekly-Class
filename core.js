/* Weekly Class core: program estimator (volume + duration) and PDF builder.
   Pure functions, no DOM. Exposed as globalThis.WC. */
(function (G) {
  "use strict";
  const EST_DEFAULT = {
    easyPace: 105, swimRest: 10, sprintRest: 45, swimTrans: 20, transition: 20,
    cats: {
      strength: { label: "Kekuatan", spr: 4, rest: 90 },
      unilateral: { label: "Unilateral", spr: 3, rest: 45 },
      power: { label: "Power / plyo", spr: 2, rest: 60 },
      core: { label: "Core", spr: 3, rest: 20 },
      mobility: { label: "Mobility / stretch", spr: 3, rest: 10 },
      other: { label: "Lainnya", spr: 3, rest: 30 }
    }
  };
  const CAT_KW = {
    core: /plank|dead ?bug|hollow|pallof|bird ?dog|crunch|sit[- ]?up|russian|v[- ]?up|bridge|superman|flutter|leg raise|\babs?\b|core|lift[- ]?off|y[- ]?raise/,
    power: /jump|box|slam|throw|bound|hop|plyo|med ?ball|skater|burpee/,
    unilateral: /lunge|split|step[- ]?up|single|pistol|bulgarian|cossack|calf raise/,
    strength: /squat|deadlift|\brdl\b|bench|press|row|pull[- ]?up|chin[- ]?up|clean|snatch|hip thrust|dip/,
    mobility: /stretch|mobility|rotation|open book|thread|cat[- ]?cow|dislocate|90\/90|ankle|wall slide|pull[- ]?apart|foam|roll|couch|thoracic|hip opener|cars|kneeling|hip flexor/
  };
  const TIME_RE = "(\\d+\\s*:\\s*\\d{1,2}|:\\d{2}|\\d+\\s*['’]\\s*\\d{1,2}|\\d+(?:[.,]\\d+)?\\s*(?:s\\b|dtk|detik|\"|mnt|menit|min\\b|m\\b|')?)";

  function parseT(t) {
    if (t == null) return null;
    t = String(t).trim().toLowerCase().replace(",", ".");
    let m;
    if ((m = t.match(/^(\d+)\s*[:'’]\s*(\d{1,2})$/))) return +m[1] * 60 + +m[2];
    if ((m = t.match(/^:(\d{2})$/))) return +m[1];
    if ((m = t.match(/^(\d+(?:\.\d+)?)\s*(mnt|menit|min|m|')$/))) return +m[1] * 60;
    if ((m = t.match(/^(\d+(?:\.\d+)?)\s*(s|dtk|detik|")$/))) return +m[1];
    if ((m = t.match(/^(\d+(?:\.\d+)?)$/))) return +m[1] < 10 ? +m[1] * 60 : +m[1];
    return null;
  }
  const fmtClock = s => { s = Math.round(s); const m = Math.floor(s / 60), r = s % 60; return m + ":" + String(r).padStart(2, "0"); };
  const fmtD = s => {
    s = Math.round(s);
    if (!s) return "–";
    if (s < 60) return s + " dtk";
    const m = Math.round(s / 60);
    if (m < 60) return m + " mnt";
    return Math.floor(m / 60) + " j " + (m % 60 ? (m % 60) + " mnt" : "");
  };
  function restOf(txt) {
    const m = txt.match(new RegExp("(?:\\br\\s*[:.]?|rest|istirahat|ist\\.?)\\s*" + TIME_RE, "i"));
    return m ? parseT(m[1]) : null;
  }

  const WATER_KW = /underwater|\buw\b|kick|drill|swim|renang|vertical|\bfly\b|butterfly|free(style)?\b|backstroke|breast|\bim\b|push[- ]?off|glide|hammerhead|scull|dolphin|tread|kolam/i;
  const SWIM_DIST = /\d{2,4}\s*(m|meter)\b|\d+\s*[x×]\s*\d{2,4}(?!\d)(?!\s*(s\b|dtk|detik|mnt|menit|sec|"|'))/i;
  function swimTag(low) {
    if (/underwater|\buw\b/.test(low)) return "uw";
    if (/kick|kaki|\bkk\b/.test(low)) return "kick";
    if (/drill/.test(low)) return "drill";
    if (/pull/.test(low)) return "pull";
    return "swim";
  }

  function estSwimSeg(seg, cfg) {
    const low = seg.toLowerCase();
    let rounds = 1, inner = seg, outer = "", m;
    if ((m = seg.match(/(\d+)\s*[x×]\s*\(([^)]*)\)(.*)$/i))) { rounds = +m[1]; inner = m[2]; outer = m[3]; }
    let reps = 1, dist = null;
    if ((m = inner.match(/(\d+)\s*[x×]\s*(\d{2,4})(?!\d)\s*(?:m\b|meter\b)?(?!\s*(?:s\b|dtk|detik|mnt|menit|sec))/i)) && +m[2] >= 10) { reps = +m[1]; dist = +m[2]; }
    else {
      const nums = [...inner.replace(/@\s*[\d:'’"]+/g, "").replace(/\b(?:r|rest|istirahat)\s*[:.]?\s*[\d:'’"]+/gi, "")
        .matchAll(/(?<![\d:.\-])(\d{2,4})(?![\d:])\s*(m\b|meter)?/g)]
        .map(x => +x[1]).filter(n => n >= 25 && n % 25 === 0 || false);
      if (nums.length) dist = nums[0];
    }
    if (!dist) return null;
    const iv = (m = inner.match(new RegExp("@\\s*" + TIME_RE, "i"))) ? parseT(m[1]) : null;
    const rr = restOf(inner); const roundRest = restOf(outer) || 0;
    const tag = swimTag(low);
    let mult = tag === "kick" ? 1.3 : tag === "drill" ? 1.15 : tag === "pull" ? 1.05 : 1;
    const sprint = /max|sprint|dive|race|all ?out|fast/.test(low);
    if (sprint && tag === "swim") mult = .8;
    if (/underwater|\buw\b|streamline|glide/.test(low)) mult = Math.max(mult, 1.4);
    let per, how;
    if (iv) { per = iv; how = `${reps}×${dist} @${fmtClock(iv)}`; }
    else {
      const swim = dist / 100 * cfg.easyPace * mult;
      const rest = rr != null ? rr : (reps > 1 ? (sprint ? cfg.sprintRest : cfg.swimRest) : 0);
      per = swim + rest;
      how = `${reps > 1 ? reps + "×" : ""}${dist} m · pace ${fmtClock(cfg.easyPace * mult)}/100${rest ? " + ist " + rest + " dtk" : ""}`;
    }
    const total = rounds * reps * per + (rounds - 1) * roundRest + (cfg.swimTrans || 0);
    return {
      sec: total, meters: rounds * reps * dist, tag,
      how: (rounds > 1 ? `${rounds} ronde × (${how})` : how) + (roundRest && rounds > 1 ? ` + ist ronde ${fmtClock(roundRest)}` : "")
    };
  }

  function catOf(line) {
    const l = line.toLowerCase();
    for (const k of ["core", "power", "unilateral", "strength", "mobility"]) if (CAT_KW[k].test(l)) return k;
    return "other";
  }
  function estLandLine(line, cfg) {
    const low = line.toLowerCase(); let m;
    const cat = catOf(line); const c = cfg.cats[cat]; const rest = restOf(line) ?? c.rest;
    const side = /\/\s*(kaki|sisi|side|leg|tangan|arm|lengan)/.test(low) ? 2 : 1;
    if ((m = low.match(/(\d+)\s*[x×]\s*\(?\s*(\d+(?::\d{2})?)\s*(?:s|dtk|detik|")?\s*(?:on|kerja|work)?\s*\/\s*(\d+(?::\d{2})?)\s*(?:s|dtk|detik|")?\s*(?:off|rest|istirahat)?\s*\)?/)) && !/\/\s*(kaki|sisi|side|leg)/.test(low)) {
      const n = +m[1], w = parseT(m[2].includes(":") ? m[2] : m[2] + "s"), r = parseT(m[3].includes(":") ? m[3] : m[3] + "s");
      return { sec: n * (w + r) + cfg.transition, how: `${n}×(${w} dtk kerja + ${r} dtk ist)`, cat };
    }
    if ((m = low.match(new RegExp("(\\d+)\\s*[x×][^@]*@\\s*" + TIME_RE)))) {
      const n = +m[1], iv = parseT(m[2]);
      if (iv) return { sec: n * iv + cfg.transition, how: `${n}× interval ${fmtClock(iv)}`, cat };
    }
    if ((m = low.match(/(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(s\b|dtk|detik|"|mnt|menit|min\b|m\b|')/))) {
      const n = +m[1]; const w = parseT(m[2] + m[3]) * side;
      return { sec: n * w + (n - 1) * rest + cfg.transition, how: `${n}×${w} dtk + ${n - 1}× ist ${rest} dtk`, cat };
    }
    if ((m = low.match(/(\d+)\s*[x×]\s*(\d+|max)\b/))) {
      const n = +m[1], reps = (m[2] === "max" ? 8 : +m[2]) * side; const w = reps * c.spr;
      return { sec: n * w + (n - 1) * rest + cfg.transition, how: `${n} set × ${reps} rep × ${c.spr} dtk + ${n - 1}× ist ${rest} dtk`, cat };
    }
    if ((m = low.match(/(\d+)\s*[x×](?!\s*\d)/))) {
      const reps = +m[1] * side;
      return { sec: reps * c.spr + cfg.transition, how: `${reps} rep × ${c.spr} dtk`, cat };
    }
    if ((m = low.match(/(\d+(?:[.,]\d+)?)\s*(s\b|dtk|detik|mnt|menit)/))) {
      const w = parseT(m[1] + m[2]) * side;
      return { sec: w + cfg.transition, how: `${w} dtk`, cat };
    }
    return null;
  }

  /* Estimate one section: {kind:"swim"|"land", text, min?} */
  function estimateSection(sec, cfg) {
    cfg = cfg || EST_DEFAULT;
    const out = { total: 0, meters: 0, land: 0, water: 0, byTag: { swim: 0, kick: 0, drill: 0, pull: 0, uw: 0 }, lines: [], manual: false };
    let mult = 1, multRest = 0, multLines = [], inBlock = false, multHdr = null;
    const flush = () => {
      if (inBlock && mult > 1 && multLines.length) {
        const sub = multLines.reduce((a, l) => a + l.sec, 0);
        const subM = multLines.reduce((a, l) => a + (l.meters || 0), 0);
        const extra = sub * (mult - 1) + (mult - 1) * multRest;
        out.total += extra; out.meters += subM * (mult - 1);
        multLines.forEach(l => { out[l.dom] += l.sec * (mult - 1); });
        out[multLines.some(l => l.dom === "land") ? "land" : "water"] += (mult - 1) * multRest;
        multLines.forEach(l => { if (l.tag) out.byTag[l.tag] += (l.meters || 0) * (mult - 1); });
        if (multHdr) { multHdr.sec = extra; multHdr.meters = subM * (mult - 1); multHdr.how = `${mult} ronde: +${mult - 1}× (${fmtD(sub)})${multRest ? ` + ${mult - 1}× ist ${fmtClock(multRest)}` : ""}`; }
      }
      mult = 1; multRest = 0; multLines = []; inBlock = false; multHdr = null;
    };
    for (const raw of String(sec.text || "").split(/\n/)) {
      const line = raw.trim();
      if (!line) { flush(); continue; }
      if (/^(#|\/\/|catatan[:\s]|note[:\s]|cue[:\s])/i.test(line)) { out.lines.push({ text: line.replace(/^(#|\/\/)\s*/, ""), sec: 0, how: null, note: true }); continue; }
      let m;
      if ((m = line.match(/^(\d+)\s*(?:ronde|rounds?|sirkuit|circuit|putaran|[x×]\s*:?$|[x×]\s*(?:sirkuit|ronde))\b/i)) && !/\d+\s*[x×]\s*\d/.test(line)) {
        flush(); mult = +m[1]; multRest = restOf(line) || 0; inBlock = true;
        multHdr = { text: line, sec: 0, how: "penanda ronde", round: true, meters: 0 };
        out.lines.push(multHdr); continue;
      }
      const swimLine = sec.kind === "swim" || (sec.kind === "mix" && SWIM_DIST.test(line) && !/\d\s*[x×]\s*\d+\s*(dtk|detik|s\b|mnt|menit)/i.test(line));
      if (swimLine) {
        const segs = line.split(/\s\+\s|;/); let any = false;
        for (const sg of segs) {
          const r = estSwimSeg(sg, cfg);
          if (r) {
            any = true; out.total += r.sec; out.meters += r.meters; out.byTag[r.tag] += r.meters; out.water += r.sec;
            const L = { text: segs.length > 1 ? sg.trim() : line, sec: r.sec, how: r.how, meters: r.meters, tag: r.tag, dom: "water" };
            out.lines.push(L); if (inBlock) multLines.push(L);
          }
        }
        if (!any) out.lines.push({ text: line, sec: 0, how: null, dom: "water" });
      } else {
        const dom = sec.kind === "land" ? "land" : (sec.kind === "mix" && WATER_KW.test(line) ? "water" : "land");
        const r = estLandLine(line, cfg);
        if (r) { out.total += r.sec; out[dom] += r.sec; const L = { text: line, sec: r.sec, how: r.how, cat: r.cat, dom }; out.lines.push(L); if (inBlock) multLines.push(L); }
        else out.lines.push({ text: line, sec: 0, how: null, dom });
      }
    }
    flush();
    out.auto = out.total;
    if (+sec.min > 0) {
      const t = +sec.min * 60, a = out.land + out.water;
      if (sec.kind === "swim") { out.water = t; out.land = 0; } else if (sec.kind === "land") { out.land = t; out.water = 0; }
      else if (a) { out.land = t * out.land / a; out.water = t - out.land; } else { out.water = t; }
      out.total = t; out.manual = true;
    }
    return out;
  }

  function estimateProgram(prog, cfg) {
    const secs = (prog && prog.sections || []).map(s => ({ s, e: estimateSection(s, cfg) }));
    const tot = { total: 0, meters: 0, byTag: { swim: 0, kick: 0, drill: 0, pull: 0, uw: 0 }, land: 0, water: 0 };
    secs.forEach(({ s, e }) => {
      tot.total += e.total; tot.meters += e.meters;
      for (const k in e.byTag) tot.byTag[k] += e.byTag[k];
      tot.water += e.water; tot.land += e.land;
    });
    return { secs, ...tot };
  }

  /* "17.00–19.00" -> minutes available */
  function slotMinutes(jam) {
    const m = String(jam || "").match(/(\d{1,2})[.:](\d{2})\s*[–\-—]\s*(\d{1,2})[.:](\d{2})/);
    if (!m) return 0;
    let a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    if (b < a) b += 1440;
    return b - a;
  }

  /* ---------- PDF ---------- */
  const PDF_MAP = { "≈": "~", "′": "'", "’": "'", "‘": "'", "“": '"', "”": '"', "—": "-", "→": "->", "↳": ">", "✓": "v", "…": "...", "±": "+/-" };
  function pdfText(s) {
    return String(s == null ? "" : s).replace(/[^\x00-\xFF–—‘’“”•…]/g, ch => PDF_MAP[ch] != null ? PDF_MAP[ch] : "?")
      .replace(/[—]/g, "-").replace(/[…]/g, "...");
  }
  const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  function longDate(iso) { const [y, mo, d] = iso.split("-").map(Number); const dt = new Date(y, mo - 1, d); return `${HARI[dt.getDay()]}, ${d} ${BULAN[mo - 1]} ${y}`; }
  const fmtM = n => Math.round(n).toLocaleString("id-ID");

  /* sessions: [{date,jam,fokus,program:{title,notes,sections}}], opts: {cfg, peserta:{id:{nick,full}}, withRoster, autoTable} */
  function buildPdf(jsPDF, sessions, opts) {
    const cfg = opts.cfg || EST_DEFAULT;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const AT = (d, o) => (typeof d.autoTable === "function" ? d.autoTable(o) : opts.autoTable(d, o));
    const W = 210, M = 14;
    const NAVY = [11, 31, 77], CYAN = [19, 169, 207], INK = [10, 24, 56], MUT = [90, 104, 130], LINE = [211, 220, 234];
    sessions.forEach((s, si) => {
      if (si) doc.addPage();
      const P = s.program || { sections: [] };
      const est = estimateProgram(P, cfg);
      // header band
      doc.setFillColor(...NAVY); doc.rect(0, 0, W, 30, "F");
      doc.setFillColor(...CYAN); doc.rect(0, 30, W, 1.6, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9);
      doc.text("DEVILRAYS AQUATICS  ·  WEEKLY CLASS", M, 10);
      doc.setFontSize(17);
      doc.text(pdfText(P.title || s.fokus || "Program Latihan"), M, 19, { maxWidth: W - 2 * M - 40 });
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
      doc.text(pdfText(`${longDate(s.date)}  ·  ${s.jam || ""}  ·  ${s.fokus || ""}`), M, 26, { maxWidth: W - 2 * M });
      // summary row
      let y = 39;
      const avail = slotMinutes(s.jam);
      const stats = [
        ["Volume renang", est.meters ? fmtM(est.meters) + " m" : "–"],
        ["Estimasi durasi", est.total ? Math.round(est.total / 60) + " mnt" : "–"],
        ["Darat / air", `${Math.round(est.land / 60)} / ${Math.round(est.water / 60)} mnt`],
        ["Kick · drill · UW", `${fmtM(est.byTag.kick)} · ${fmtM(est.byTag.drill)} · ${fmtM(est.byTag.uw)} m`]
      ];
      if (avail) stats[1][1] += ` / ${avail}`;
      const cw = (W - 2 * M) / stats.length;
      stats.forEach(([l, v], i) => {
        const x = M + i * cw;
        doc.setTextColor(...MUT); doc.setFontSize(7.5); doc.setFont("helvetica", "bold");
        doc.text(pdfText(l.toUpperCase()), x, y);
        doc.setTextColor(...INK); doc.setFontSize(12.5);
        doc.text(pdfText(v), x, y + 6.2, { maxWidth: cw - 3 });
      });
      y += 12;
      doc.setDrawColor(...LINE); doc.setLineWidth(.3); doc.line(M, y, W - M, y);
      y += 3;
      // sections table
      const body = [];
      est.secs.forEach(({ s: sec, e }, i) => {
        const head = `${i + 1}. ${sec.name || (sec.kind === "swim" ? "Set renang" : "Set darat")}`;
        const kind = sec.kind === "swim" ? "AIR" : sec.kind === "mix" ? "DARAT + AIR" : "DARAT";
        body.push([{ content: pdfText(head + "   [" + kind + "]"), styles: { fontStyle: "bold", fillColor: [232, 238, 247], textColor: INK } },
          { content: e.meters ? fmtM(e.meters) + " m" : "", styles: { fontStyle: "bold", fillColor: [232, 238, 247], halign: "right" } },
          { content: e.total ? fmtD(e.total) + (e.manual ? "*" : "") : "", styles: { fontStyle: "bold", fillColor: [232, 238, 247], halign: "right" } }]);
        e.lines.forEach(L => {
          if (L.note) { body.push([{ content: pdfText("   " + L.text), colSpan: 3, styles: { fontStyle: "italic", textColor: MUT } }]); return; }
          body.push([pdfText("   " + L.text + (sec.kind === "mix" && L.how && !L.round ? (L.dom === "water" ? "  (air)" : "  (darat)") : "")),
            { content: L.meters ? fmtM(L.meters) + " m" : "", styles: { halign: "right", textColor: MUT } },
            { content: L.sec ? fmtD(L.sec) : "", styles: { halign: "right", textColor: MUT } }]);
        });
      });
      if (!body.length) body.push([{ content: "Program belum ditulis.", colSpan: 3, styles: { textColor: MUT } }]);
      AT(doc, {
        startY: y, margin: { left: M, right: M },
        head: [["Set / latihan", "Volume", "Durasi"]],
        body,
        foot: [[{ content: "TOTAL", styles: { halign: "left" } }, { content: est.meters ? fmtM(est.meters) + " m" : "–", styles: { halign: "right" } }, { content: est.total ? fmtD(est.total) : "–", styles: { halign: "right" } }]],
        theme: "plain",
        styles: { font: "helvetica", fontSize: 9.5, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: .1 } },
        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold", fontSize: 8.5 },
        footStyles: { fillColor: NAVY, textColor: 255, fontStyle: "bold" },
        columnStyles: { 0: { cellWidth: "auto" }, 1: { cellWidth: 24 }, 2: { cellWidth: 26 } },
        showFoot: "lastPage"
      });
      y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : y) + 6;
      if (est.secs.some(x => x.e.manual)) {
        doc.setFontSize(7.5); doc.setTextColor(...MUT); doc.text("* durasi diisi manual oleh pelatih", M, y); y += 5;
      }
      if (P.notes) {
        if (y > 260) { doc.addPage(); y = 18; }
        doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...INK); doc.text("CATATAN PELATIH", M, y); y += 5;
        doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
        const lines = doc.splitTextToSize(pdfText(P.notes), W - 2 * M);
        doc.text(lines, M, y); y += lines.length * 4.6 + 4;
      }
      if (opts.withRoster && (s.attendees || []).length) {
        if (y > 245) { doc.addPage(); y = 18; }
        const rows = s.attendees.map((pid, i) => { const p = (opts.peserta || {})[pid] || {}; return [String(i + 1), pdfText(p.nick || "?"), pdfText(p.full || ""), "", ""]; });
        AT(doc, {
          startY: y, margin: { left: M, right: M },
          head: [["#", "Panggilan", "Nama lengkap", "Hadir", "Catatan"]], body: rows, theme: "grid",
          styles: { fontSize: 9, textColor: INK, lineColor: LINE, cellPadding: 1.8 },
          headStyles: { fillColor: [232, 238, 247], textColor: INK, fontStyle: "bold" },
          columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 28 }, 3: { cellWidth: 16 }, 4: { cellWidth: 55 } }
        });
      }
    });
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...MUT);
      doc.text("Devilrays Aquatics · Chasing Legacy", M, 290);
      doc.text(`Hal ${i}/${n}`, W - M, 290, { align: "right" });
    }
    return doc;
  }

  G.WC = { EST_DEFAULT, parseT, fmtClock, fmtD, estimateSection, estimateProgram, slotMinutes, buildPdf, longDate, pdfText };
  if (typeof module !== "undefined") module.exports = G.WC;
})(typeof globalThis !== "undefined" ? globalThis : this);
