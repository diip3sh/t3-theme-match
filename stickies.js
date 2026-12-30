/* Sticky notes on the new thread screen, after baton's pinboard: dithered paper, a pushpin, and a swing when carried.
   They are the general notes from notes.js, with a place, a size, a tint and a lean. */
(() => {
  "use strict";
  const N = window.__t3Notes;
  if (!N || N.wall) return;
  const C = 2, PAD = 32, LEAN = 0.35, CRUMPLE = 1.45, UNDOS = 100, PLAIN = 6, THEME = 7;
  const MIN_W = 130, MIN_H = 64, MOST = 640;
  const TINTS = [["Yellow", 45, 90, 55], ["Pink", 330, 70, 62], ["Blue", 211, 92, 62], ["Green", 142, 55, 50], ["Teal", 175, 55, 48], ["Purple", 280, 55, 62], ["Plain"], ["Theme"]];
  /** The room round the words. */
  const EDGE = 14, HEAD = 32;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const BLACK = [0, 0, 0], WHITE = [255, 255, 255];

  let wall, dust, drop, toast, probe, menu = null;
  let on = false, page = null, avoid = [], items = [], tone = null, toneKey = "", raf = 0, last = 0, toastTimer = 0;
  let hold = null, press = null, edit = null, typed = false, seen = [];
  const views = new Map(), undos = [], redos = [], leaving = [];

  /* ---------- colour ---------- */
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const css = (c, a = 1) => `rgb(${c.join(" ")} / ${a})`;
  function hsl(h, s, l) {
    s /= 100; l /= 100;
    const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  function rgb(name) {
    probe.style.color = `var(${name})`;
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = "#808080";
    pen.fillStyle = getComputedStyle(probe).color;
    pen.fillRect(0, 0, 1, 1);
    return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }
  /** The theme's own colours; true when they changed. */
  function readTones() {
    const [bg, float, text, action] = ["--background", "--popover", "--foreground", "--action"].map(rgb);
    const key = [bg, float, text, action].join();
    if (key === toneKey) return false;
    toneKey = key;
    const dark = bg[0] * 0.3 + bg[1] * 0.6 + bg[2] * 0.1 < 128;
    tone = { dark, text, float, action };
    return true;
  }
  const light = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  /** `c`, moved towards the theme's text until it can be made out on `under`. */
  function clearly(c, under, least) { for (let t = 0; t <= 1; t += 0.1) { const d = mix(c, tone.text, t); if (contrast(d, under) >= least) return d; } return tone.text; }
  const hue = (i) => (i === THEME || !TINTS[i] ? tone.action : i === PLAIN ? mix(tone.float, tone.text, 0.5) : hsl(...TINTS[i].slice(1)));
  const ink = (i) => clearly(hue(i), tone.float, 3);

  /* ---------- printing: a 2pt cell at a time, in 1-bit dither ---------- */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const grain = (x, y, level) => level > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const PIN = ["..aaa..", ".abbaa.", ".abaaa.", ".aaaac.", "..acc..", "...d...", "...d..."];
  function print(canvas, w, h, tint, lift, pin, done) {
    const cw = Math.ceil((w + 2 * PAD) / C), ch = Math.ceil((h + 2 * PAD) / C);
    canvas.width = cw; canvas.height = ch;
    canvas.style.width = cw * C + "px"; canvas.style.height = ch * C + "px";
    const g = canvas.getContext("2d"), img = g.createImageData(cw, ch), px = img.data;
    const fill = (x0, y0, x1, y1, c, a = 1, level = null) => {
      const n = (v, m) => clamp(Math.round((v + PAD) / C), 0, m);
      for (let y = n(y0, ch); y < n(y1, ch); y++) for (let x = n(x0, cw); x < n(x1, cw); x++) {
        if (level && !grain(x, y, level((x + 0.5) * C - PAD, (y + 0.5) * C - PAD))) continue;
        const i = (y * cw + x) * 4, under = px[i + 3] / 255, out = a + under * (1 - a);
        for (let k = 0; k < 3; k++) px[i + k] = (c[k] * a + px[i + k] * under * (1 - a)) / out;
        px[i + 3] = out * 255;
      }
    };
    const block = (inset, c, steps) => { for (let i = 0; i <= steps; i++) { const dx = (steps - i) * C + inset, dy = i * C + inset; fill(dx, dy, w - dx, h - dy, c); } };
    const paper = tone.float, cell = (v) => Math.round(v / C) * C;
    const sx = cell(4 + 6 * lift), sy = cell(6 + 10 * lift);
    fill(sx - C, sy - 2 * C, w + sx + C, h + sy + 2 * C, BLACK, tone.dark ? 0.5 : 0.16, (x, y) => (0.8 - 0.3 * lift) * (1 - Math.max(y - h, x - w, 0) / (15 + 13 * lift)));
    block(0, mix(paper, tone.text, tone.dark ? 0.18 : 0.15), 2);
    block(C, paper, 1);
    // the strip fills from the left as things are ticked; with nothing to tick it is whole
    const full = done == null ? w : C + (w - 2 * C) * done;
    fill(2 * C, C, w - 2 * C, 22, tint, 1, (x, y) => (x < full ? 0.95 - y / 30 : 0.14));
    if (pin) {
      const ox = cell(w / 2 - 7), oy = C - 8, paint = { a: [pin, 1], b: [mix(pin, WHITE, 0.55), 1], c: [mix(pin, BLACK, 0.35), 1], d: [BLACK, 0.5] };
      PIN.forEach((row, y) => [...row].forEach((b, x) => { if (paint[b]) fill(ox + x * C, oy + y * C, ox + (x + 1) * C, oy + (y + 1) * C, ...paint[b]); }));
    }
    g.putImageData(img, 0, 0);
  }

  /* ---------- places ---------- */
  const room = ({ w, h }, a) => { const s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a)); return [w * c + h * s, w * s + h * c]; };
  const hits = (r, o) => r.x + 0.1 < o.x + o.w && r.x + r.w - 0.1 > o.x && r.y + 0.1 < o.y + o.h && r.y + r.h - 0.1 > o.y;
  /** The spot nearest to (cx, cy) that is on the page and clear of the message box; null when there is none. */
  function clear(cx, cy, [w, h]) {
    const p = { x: page.x + 4, y: page.y + 4, w: page.w - 8, h: page.h - 8 };
    const into = (x, y) => ({ x: clamp(x, p.x, p.x + p.w - w), y: clamp(y, p.y, p.y + p.h - h), w, h });
    const free = (r) => !avoid.some((a) => hits(r, a));
    const start = into(cx - w / 2, cy - h / 2);
    if (free(start)) return { x: start.x + w / 2, y: start.y + h / 2 };
    const beside = (r) => avoid.filter((a) => hits(r, a)).flatMap((a) => [into(a.x - w, r.y), into(a.x + a.w, r.y), into(r.x, a.y - h), into(r.x, a.y + a.h)]);
    const first = beside(start), spots = [...first, ...first.flatMap(beside)].filter(free);
    const far = (r) => (r.x - start.x) ** 2 + (r.y - start.y) ** 2;
    const best = spots.sort((a, b) => far(a) - far(b))[0];
    return best ? { x: best.x + w / 2, y: best.y + h / 2 } : null;
  }
  const share = (n, x, y) => { n.x = (x - page.x) / page.w; n.y = (y - page.y) / page.h; };
  const place = (n) => [page.x + n.x * page.w, page.y + n.y * page.h];
  function space(size) {
    const taken = [...views.values()].filter((v) => v.body).map((v) => ({ x: v.body.x - v.size.w / 2 - 10, y: v.body.y - v.size.h / 2 - 10, w: v.size.w + 20, h: v.size.h + 20 }));
    for (let y = page.y + 44; y <= page.y + page.h - 44 - size.h; y += 24) for (let x = page.x + 36; x <= page.x + page.w - 36 - size.w; x += 24) {
      const r = { x, y, w: size.w, h: size.h };
      if (![...avoid, ...taken].some((o) => hits(r, o))) return [x + size.w / 2, y + size.h / 2];
    }
    return [page.x + 36 + size.w / 2, page.y + 44 + size.h / 2];
  }

  /* ---------- how it moves ---------- */
  const still = (x, y, angle) => ({ x, y, angle, lean: 0, spin: 0, px: 0, py: 0, lift: 0 });
  function step(b, dt, x, y, angle, px, py, held) {
    const DT = 1 / 240, near = (k) => 1 - Math.exp(-DT * k);
    for (let n = Math.round(dt / DT); n > 0; n--) {
      const was = b.x, go = near(held ? 28 : 16);
      b.x += (x - b.x) * go; b.y += (y - b.y) * go;
      // it trails behind the hand, and swings back
      const trail = held ? clamp(((b.x - was) / DT) * 0.0004, -0.17, 0.17) : 0;
      b.spin += ((trail - b.lean) * 190 - b.spin * 9) * DT;
      b.lean += b.spin * DT;
      b.angle += (angle - b.angle) * near(22);
      b.lift += ((held ? 1 : 0) - b.lift) * near(20);
      const grip = near(held ? 40 : 12);
      b.px += (px - b.px) * grip; b.py += (py - b.py) * grip;
    }
    if (Math.hypot(b.x - x, b.y - y) < 0.2 && Math.abs(b.angle - angle) < 0.002 && Math.abs(b.lean) < 0.002 && Math.abs(b.spin) < 0.02 && b.lift < 0.02) {
      Object.assign(b, still(x, y, angle));
      return false;
    }
    return true;
  }

  /* ---------- what is written on it: lines to tick are Markdown tasks, the rest is text ---------- */
  const TASK = /^\s*[-*+] \[([ xX])\] ?(.*)$/;
  function parse(text) {
    if (!text) return [{ box: true, done: false, text: "" }];
    const rows = [];
    for (const line of text.split("\n")) {
      const m = line.match(TASK), last = rows[rows.length - 1];
      if (m) rows.push({ box: true, done: m[1] !== " ", text: m[2] });
      else if (last && !last.box) last.text += "\n" + line;
      else rows.push({ box: false, text: line });
    }
    return rows;
  }
  /** Every line of it as something to tick. */
  const boxed = (text) => text.split("\n").filter((l) => l.trim()).map((l) => (TASK.test(l) ? l : `- [ ] ${l.trim().replace(/^[-*+•]\s+/, "")}`)).join("\n");
  const format = (rows) => rows.map((r) => (r.box ? `- [${r.done ? "x" : " "}] ${r.text}` : r.text)).join("\n");
  const tasks = (rows) => rows.filter((r) => r.box && r.text.trim());
  const portion = (rows) => { const all = tasks(rows); return all.length ? all.filter((r) => r.done).length / all.length : null; };

  /* ---------- one sticky ---------- */
  const SIDES = ["n", "s", "e", "w", "ne", "nw", "sw", "se"];
  function make(note) {
    const v = { note, rows: parse(note.text), size: { w: 210, h: MIN_H }, body: null, printed: "" };
    v.el = document.createElement("div");
    v.el.className = "t3w-note";
    v.el.tabIndex = 0;
    v.el.setAttribute("role", "group");
    v.el.dataset.sticky = note.id;
    v.el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="t3w-meta"><span></span><button type="button" class="t3w-toss">Crumple it</button></div><div class="t3w-body"><div class="t3w-rows"></div></div><button type="button" class="t3w-x" tabindex="-1" aria-label="Delete note" title="Delete (⌘Z undoes)"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6"/></svg></button>'
      + SIDES.map((d) => `<i class="t3w-size" data-side="${d}"></i>`).join("");
    [v.canvas, v.meta, v.page, v.x] = v.el.children;
    v.list = v.page.firstChild;
    v.x.addEventListener("click", (e) => { e.stopPropagation(); remove(note.id); });
    v.meta.lastChild.addEventListener("click", () => remove(note.id));
    v.page.addEventListener("scroll", () => more(v), { passive: true });
    wall.append(v.el);
    views.set(note.id, v);
    return v;
  }
  const more = (v) => v.page.classList.toggle("t3w-more", v.page.scrollTop + v.page.clientHeight < v.page.scrollHeight - 2);
  function measure(v) {
    const n = v.note, top = HEAD, bottom = EDGE;
    const w = Math.ceil((n.w ? clamp(n.w, MIN_W, MOST) : 210) / C) * C;
    v.el.style.width = w + "px";
    Object.assign(v.page.style, { left: EDGE + "px", right: EDGE - 6 + "px", top: top - 3 + "px", bottom: bottom - 3 + "px" });
    // a height you gave it stays; what doesn't fit then scrolls
    const h = n.h ? clamp(n.h, MIN_H, MOST) : clamp(v.list.offsetHeight - 6 + top + bottom, MIN_H, 480);
    v.size = { w, h: Math.ceil(h / C) * C };
    v.el.style.height = v.size.h + "px";
    more(v);
  }
  /** Its rows on the page again, after they changed other than by typing. */
  function build(v, editing) {
    v.list.replaceChildren(...v.rows.map((r, i) => {
      const row = document.createElement("div");
      row.className = "t3w-item" + (r.box ? " t3w-task" : "") + (r.done ? " t3w-ticked" : "");
      if (r.box) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "t3w-box";
        b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", String(!!r.done)); b.setAttribute("aria-label", r.text || "To do");
        b.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M10 2h2v4h-2v2h-2v2H4V8H2V6h2v2h2V6h2V4h2z"/></svg>';
        b.addEventListener("click", () => toggle(v, i));
        row.append(b);
      }
      const t = document.createElement("textarea");
      t.className = "t3w-line"; t.rows = 1; t.value = r.text; t.readOnly = !editing; t.tabIndex = editing ? 0 : -1;
      t.placeholder = r.box ? "To do" : "Write something";
      t.setAttribute("aria-label", r.box ? "To do" : "Note text");
      t.addEventListener("input", () => { r.text = t.value; typing(v); });
      row.append(t);
      return row;
    }));
    count(v);
  }
  function count(v) {
    const all = tasks(v.rows), n = all.filter((r) => r.done).length, done = !!all.length && n === all.length;
    v.meta.hidden = !all.length;
    v.meta.firstChild.textContent = done ? "All done" : `${n} of ${all.length}`;
    v.meta.lastChild.hidden = !done || !!v.note.locked || edit?.id === v.note.id;
  }
  function paint(v) {
    const t = hue(v.note.tint), paper = tone.float, dye = ink(v.note.tint), st = v.el.style;
    st.color = css(tone.text);
    st.setProperty("--ink", css(dye));
    st.setProperty("--on-ink", css(contrast(BLACK, dye) > contrast(WHITE, dye) ? BLACK : WHITE));
    st.setProperty("--sheet", css(paper));
    st.setProperty("--rim", css(clearly(mix(paper, tone.text, 0.35), paper, 3)));
    st.setProperty("--soft", css(clearly(mix(paper, tone.text, 0.5), paper, 4.6)));
  }
  function fill(v) {
    const n = v.note;
    v.rows = parse(n.text);
    build(v, false);
    v.el.classList.toggle("t3w-locked", !!n.locked);
    v.el.setAttribute("aria-label", `Sticky note: ${v.rows.map((r) => r.text).join(", ") || "empty"}${n.locked ? ", locked" : ""}`);
    paint(v);
    measure(v);
  }
  /** Ticks a line, or takes the tick away. */
  function toggle(v, i) {
    v.rows[i].done = !v.rows[i].done;
    if (edit?.id === v.note.id) { const at = v.list.contains(document.activeElement) ? [...v.list.querySelectorAll("textarea")].indexOf(document.activeElement) : -1; build(v, true); if (at >= 0) goTo(v, at); typing(v); return; }
    patch(v.note.id, { text: format(v.rows) });
    v.list.children[i]?.querySelector("button")?.focus({ preventScroll: true });
  }
  function draw(v) {
    const b = v.body, { w, h } = v.size, lift = Math.round(b.lift * 2) / 2, n = v.note, t = hue(n.tint), done = portion(v.rows);
    const key = [w, h, n.tint, lift, !!n.locked, toneKey, done].join();
    if (key !== v.printed) { v.printed = key; print(v.canvas, w, h, t, lift, lift ? null : n.locked ? [144, 144, 144] : clearly(t, tone.float, 2), done); }
    const dpr = devicePixelRatio || 1, snap = (x) => Math.round(x * dpr) / dpr;
    const x = snap(b.x - w / 2) + w / 2, y = snap(b.y - h / 2) + h / 2;
    v.el.style.transform = `translate(${x}px,${y}px)` + (b.lean ? ` translate(${b.px}px,${b.py}px) rotate(${b.lean}rad) translate(${-b.px}px,${-b.py}px)` : "") + (b.angle ? ` rotate(${b.angle}rad)` : "") + ` translate(${-w / 2}px,${-h / 2}px)`;
  }

  /* ---------- saved notes to stickies ---------- */
  const isSticky = (n) => n.chat === null;
  const z = (n) => n.z || 0;
  function sync() {
    if (!on || hold) return;
    items = N.load().filter(isSticky).sort((a, b) => z(a) - z(b) || a.at - b.at);
    const ids = new Set(items.map((n) => n.id));
    for (const [id, v] of views) if (!ids.has(id)) { if (edit?.id === id) edit = null; v.el.remove(); views.delete(id); }
    const fresh = [];
    items.forEach((n, i) => {
      const v = views.get(n.id) || make(n);
      v.note = n;
      if (n.tint == null) { n.tint = THEME; fresh.push(n); }
      v.el.style.zIndex = i + 1;
      if (edit?.id !== n.id) fill(v);
      if (n.x == null) { share(n, ...space(v.size)); if (!fresh.includes(n)) fresh.push(n); const [x, y] = place(n); v.body = { ...still(x, y - 14, 0), lift: 1 }; }
    });
    // notes from before they had a place get one, once
    if (fresh.length) N.change((all) => all.map((o) => { const f = fresh.find((n) => n.id === o.id); return f ? { ...o, x: f.x, y: f.y, tint: f.tint } : o; }), true);
    wake();
  }

  /* ---------- changes, and taking them back ---------- */
  const pickOut = (ids) => { const all = N.load(); return ids.map((id) => [id, all.find((n) => n.id === id) || null]); };
  function record(before) {
    const after = pickOut(before.map((b) => b[0]));
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    undos.push([before, after]);
    if (undos.length > UNDOS) undos.shift();
    redos.length = 0;
    typed = false;
  }
  function change(ids, fn) {
    const before = pickOut(ids);
    if (!N.change(fn)) return false;
    record(before);
    return true;
  }
  const patch = (id, props) => change([id], (all) => all.map((n) => (n.id === id ? { ...n, ...props } : n)));
  const save = (note, before) => { if (N.change((all) => (all.some((n) => n.id === note.id) ? all.map((n) => (n.id === note.id ? { ...n, ...note } : n)) : [{ ...note }, ...all]))) record(before); };
  function back(undo) {
    const [from, to] = undo ? [undos, redos] : [redos, undos], one = from.pop();
    if (!one) return;
    finish();
    toast.hidden = true;
    to.push(one);
    const put = new Map(one[undo ? 0 : 1]);
    N.change((all) => [...all.filter((n) => !put.has(n.id)), ...[...put.values()].filter(Boolean)].sort((a, b) => b.at - a.at));
    typed = false;
  }
  const top = () => Math.max(0, ...items.map(z)) + 1;
  /** Without a place it finds a free one; false when there is no room for it. */
  function add(x, y) {
    if (x == null) {
      const v = edit?.fresh && views.get(edit.id);
      // the empty one already waiting will do
      if (v && !v.rows.some((r) => r.text.trim())) { goTo(v, 0); return true; }
      layout();
      const size = { w: 210, h: MIN_H };
      if (!on || !clear(...space(size), [size.w, size.h])) return false;
    }
    finish();
    const note = { id: crypto.randomUUID(), chat: null, title: "", text: "", at: Date.now(), tint: THEME, z: top() };
    if (x != null) share(note, x, y);
    if (!N.change((all) => [note, ...all])) return true; // it has said why
    const v = views.get(note.id);
    if (!v) return true;
    v.body = { ...still(...place(v.note), 0), lift: 1 };
    v.body.y -= 14;
    write(note.id, true);
    return true;
  }
  function remove(id, quiet) {
    const v = views.get(id);
    if (!v || (v.note.locked && !quiet)) return;
    if (edit?.id === id) edit = null;
    crumple(v);
    change([id], (all) => all.filter((n) => n.id !== id));
  }
  function crumple(v) {
    if (!v?.body || calm.matches || v.el.hidden) return;
    leaving.push({ x: v.body.x - v.size.w / 2, y: v.body.y - v.size.h / 2, w: v.size.w, h: v.size.h, tint: hue(v.note.tint), at: performance.now() });
    wake();
  }

  /* ---------- typing on it ---------- */
  function goTo(v, i, at) {
    const t = v.list.children[i]?.querySelector("textarea");
    if (!t) return;
    t.focus({ preventScroll: true });
    const n = at ?? t.value.length;
    t.setSelectionRange(n, n);
    t.scrollIntoView({ block: "nearest" });
  }
  /** `row`: the line to go on at, past the last for a new one. */
  function write(id, fresh, row = Infinity) {
    const v = views.get(id);
    if (!v) return;
    if (edit?.id !== id) {
      finish();
      edit = { id, fresh, before: fresh ? [[id, null]] : pickOut([id]) };
      v.el.classList.add("t3w-editing");
    }
    if (row >= v.rows.length && v.rows[v.rows.length - 1].box && v.rows[v.rows.length - 1].text) v.rows.push({ box: true, done: false, text: "" });
    build(v, true);
    typing(v);
    goTo(v, Math.min(row, v.rows.length - 1));
  }
  /** After any change while it's open: it grows down and to the right, not from its middle. */
  function typing(v) {
    const was = v.size, [x, y] = place(v.note);
    v.note.text = format(v.rows);
    count(v);
    measure(v);
    const dx = (v.size.w - was.w) / 2, dy = (v.size.h - was.h) / 2;
    if (dx || dy) { share(v.note, x + dx, y + dy); if (v.body) { v.body.x += dx; v.body.y += dy; } }
    if (edit) { clearTimeout(edit.timer); edit.timer = setTimeout(keep, 500); }
    wake();
  }
  /** Enter, Backspace and the arrows go from line to line. True when it was one of those. */
  function lineKey(e, v) {
    const all = [...v.list.querySelectorAll("textarea")], t = e.target, i = all.indexOf(t), r = v.rows[i];
    if (!r) return false;
    const start = t.selectionStart, one = start === t.selectionEnd, redo = (n, at) => { build(v, true); typing(v); goTo(v, n, at); };
    if (e.key === "Enter" && r.box) {
      if (!r.text.trim()) { finish(); v.el.focus({ preventScroll: true }); return true; }
      v.rows.splice(i, 1, { ...r, text: r.text.slice(0, start) }, { box: true, done: false, text: r.text.slice(t.selectionEnd) });
      redo(i + 1, 0);
      return true;
    }
    if (e.key === "Backspace" && one && start === 0 && (i || r.box)) {
      const over = v.rows[i - 1];
      if (!r.text && v.rows.length === 1) return true; // an empty sticky keeps its box
      if (r.box && (r.text || !over)) {
        // first the box goes, then the line
        Object.assign(r, { box: false, done: false });
        const joined = over && !over.box ? over.text.length + 1 : 0;
        v.rows = parse(format(v.rows) || "\n").map((o) => (o.text === "\n" ? { ...o, text: "" } : o));
        redo(joined ? i - 1 : i, joined);
      } else {
        const at = over.text.length;
        over.text += r.text;
        v.rows.splice(i, 1);
        redo(i - 1, at);
      }
      return true;
    }
    const line = t.clientHeight < 34;
    if (e.key === "ArrowUp" && i > 0 && (line || start === 0)) { goTo(v, i - 1); return true; }
    if (e.key === "ArrowDown" && i < all.length - 1 && (line || start === t.value.length)) { goTo(v, i + 1); return true; }
    return false;
  }
  function paste(e) {
    const v = edit && views.get(edit.id), i = v ? [...v.list.querySelectorAll("textarea")].indexOf(e.target) : -1, r = v?.rows[i];
    const text = e.clipboardData?.getData("text/plain") || "";
    if (!r?.box || !text.includes("\n")) return;
    e.preventDefault(); e.stopPropagation();
    // a pasted list is a line each
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => { const m = l.match(TASK); return { box: true, done: !!m && m[1] !== " ", text: m ? m[2] : l.trim().replace(/^([-*+•]|\d+[.)])\s+/, "") }; });
    lines[0].text = r.text.slice(0, e.target.selectionStart) + lines[0].text;
    lines[lines.length - 1].text += r.text.slice(e.target.selectionEnd);
    v.rows.splice(i, 1, ...lines);
    build(v, true); typing(v); goTo(v, i + lines.length - 1);
  }
  /** Saves what is typed so far. */
  function keep() {
    if (!edit) return false;
    const n = views.get(edit.id)?.note;
    return !!n && N.change((all) => all.map((o) => (o.id === n.id ? { ...o, text: n.text, x: n.x, y: n.y } : o)), true);
  }
  function finish() {
    if (!edit) return;
    const e = edit, v = views.get(e.id);
    clearTimeout(e.timer);
    if (v) {
      const rows = v.rows.filter((r) => !r.box || r.text.trim()), text = format(rows).trimEnd();
      v.note.text = text;
      const saved = keep();
      edit = null;
      v.el.classList.remove("t3w-editing");
      const was = v.size, [x, y] = place(v.note);
      fill(v);
      if (v.size.h !== was.h) { share(v.note, x, y + (v.size.h - was.h) / 2); if (v.body) v.body.y += (v.size.h - was.h) / 2; N.change((all) => all.map((n) => (n.id === e.id ? { ...n, x: v.note.x, y: v.note.y } : n)), true); }
      if (!text.trim()) {
        // a new one left empty just goes; one that was emptied can come back
        if (!e.fresh) crumple(v);
        N.change((all) => all.filter((n) => n.id !== e.id));
      }
      if (saved && (text.trim() || !e.fresh)) record(e.before);
      N.refresh();
    } else edit = null;
    wake();
  }

  /* ---------- carrying ---------- */
  function down(e) {
    const el = e.target.closest?.(".t3w-note");
    if (!el || e.button !== 0 || e.target.closest("button, textarea:not([readonly])")) return;
    e.preventDefault();
    const v = views.get(el.dataset.sticky);
    if (!v) return;
    if (edit && edit.id !== v.note.id) finish();
    if (edit && e.target.closest(".t3w-size")) finish();
    press = { v, x: e.clientX, y: e.clientY, alt: e.altKey, size: e.target.dataset.side || "", pointer: e.pointerId };
    wall.dataset.mouse = "";
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.focus({ preventScroll: true });
  }
  function move(e) {
    if (press && !hold && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4 && !press.v.note.locked) {
      finish();
      let v = press.v;
      const { x, y } = v.body, copied = press.alt && !press.size;
      let before = pickOut([v.note.id]);
      if (copied) {
        // ⌥ drags a copy off it
        const twin = { ...v.note, id: crypto.randomUUID(), at: Date.now() };
        before = [[twin.id, null]];
        items.push(twin);
        const from = v;
        v = make(twin);
        fill(v);
        v.body = { ...from.body };
      }
      v.note.z = top();
      v.el.style.zIndex = 9999;
      v.el.classList.add("t3w-held");
      hold = { v, side: press.size, high: !!v.note.h, how: press.size ? "size" : "move", gx: press.x - x, gy: press.y - y, fx: press.x, fy: press.y, to: { x, y }, was: { ...v.size }, copied, turning: null, before, start: { ...v.note }, target: null };
      last = performance.now();
    }
    if (hold) { hold.x = e.clientX; hold.y = e.clientY; hold.alt = e.altKey; aim(); wake(); }
  }
  function up(e) {
    if (hold) { hold.x = e.clientX; hold.y = e.clientY; hold.alt = e.altKey; carry(); letGo(); }
    else if (press && !press.size && e.type === "pointerup") {
      const rows = [...press.v.list.children], at = rows.findIndex((row) => e.clientY <= row.getBoundingClientRect().bottom + 2);
      write(press.v.note.id, false, at < 0 ? Infinity : at);
    }
    press = null;
  }
  function carry() {
    const h = hold, v = h.v, n = v.note, b = v.body;
    const lean = (a) => (Math.abs(a) < 0.04 ? 0 : clamp(a, -LEAN, LEAN));
    h.copied = h.copied && h.alt;
    if (h.how === "size") {
      const a = n.angle || 0, cos = Math.cos(a), sin = Math.sin(a), dx = h.x - h.fx, dy = h.y - h.fy;
      const sx = h.side.includes("e") ? 1 : h.side.includes("w") ? -1 : 0, sy = h.side.includes("s") ? 1 : h.side.includes("n") ? -1 : 0;
      if (sx) n.w = clamp(h.was.w + (dx * cos + dy * sin) * sx, MIN_W, MOST);
      if (sy) n.h = clamp(h.was.h + (dy * cos - dx * sin) * sy, MIN_H, MOST);
      measure(v);
      // the side across from the one you hold stays put
      const mx = ((v.size.w - h.was.w) / 2) * (sx || 1), my = ((v.size.h - h.was.h) / 2) * (sy || 1);
      share(n, h.to.x + mx * cos - my * sin, h.to.y + mx * sin + my * cos);
    } else if (h.alt && !h.copied) {
      // it turns where it has got to
      h.to = { x: b.x, y: b.y };
      h.turning ||= [h.x, n.angle || 0];
      n.angle = lean(h.turning[1] + (h.x - h.turning[0]) * 0.006);
    } else {
      if (h.turning) { h.turning = null; h.gx = h.x - b.x; h.gy = h.y - b.y; }
      h.to = clear(h.x - h.gx, h.y - h.gy, room(v.size, n.angle || 0)) || h.to;
    }
  }
  /** What the pointer is over that would take it: the message box, or a chat in the sidebar. */
  function aim() {
    const h = hold;
    let found = null;
    if (h.how === "move" && !(h.alt && !h.copied) && h.v.note.text) {
      const under = document.elementsFromPoint(h.x, h.y).find((el) => !wall.contains(el) && el !== drop);
      const box = under?.closest("[data-chat-composer-form]"), row = under?.closest("[data-thread-item]");
      if (box) found = { el: box.querySelector("[data-slot='composer-shell']") || box, label: "Add to message" };
      else if (row) {
        const name = row.querySelector("[data-sidebar-row]")?.getAttribute("aria-label")?.replace(/, [^,]*$/, "") || "this chat";
        found = { el: row, label: "Move to this chat", chat: row.dataset.threadItem.replace(":", "/"), name };
      }
    }
    h.target = found;
    drop.hidden = !found;
    if (found) {
      const r = found.el.getBoundingClientRect();
      Object.assign(drop.style, { left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px" });
      drop.firstChild.textContent = found.label;
    }
  }
  async function letGo() {
    const h = hold, v = h.v, n = v.note;
    hold = null;
    drop.hidden = true;
    v.el.classList.remove("t3w-held");
    if (h.target && !h.target.chat) {
      // the message gets its words, and it goes back to its place
      const { text } = n;
      sync();
      const ok = await N.insert(text);
      typed = true;
      if (!ok) tell((await N.copy(text)) ? "Couldn't add it here, so it's copied. Paste it with ⌘V." : "Couldn't add this note to the message.");
      return;
    }
    if (h.target) {
      const { x, y, z: _, ...rest } = h.start;
      save({ ...rest, chat: h.target.chat, title: h.target.name }, h.before);
      tell(`Moved to “${h.target.name}”. ⌘Z undoes.`);
      return;
    }
    if (h.how === "move") share(n, h.to.x, h.to.y);
    save(n, h.before);
    wake();
  }
  function drag(e) {
    // letting go is a click too; the app must not read it as one on what lies under
    if (hold && e.key === "Escape") { const v = hold.v; hold = press = null; drop.hidden = true; v.el.classList.remove("t3w-held"); sync(); return true; }
    if (hold && e.key === "Alt") { hold.alt = e.type === "keydown"; aim(); wake(); return true; }
    return false;
  }

  /* ---------- a frame ---------- */
  function wake() { if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0;
    if (!on) return;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    const moved = layout();
    if (!on) return;
    if (hold) carry();
    let moving = !!hold;
    for (const n of items) {
      const v = views.get(n.id);
      if (!v) continue;
      const held = hold?.v === v, carried = held && hold.how === "move", turned = edit?.id === n.id ? 0 : n.angle || 0;
      const to = carried ? hold.to : clear(...place(n), room(v.size, n.angle || 0));
      v.el.hidden = !to;
      if (!to) continue;
      if (!v.body || (held && !carried) || ((moved || calm.matches) && !carried)) v.body = still(to.x, to.y, turned);
      else if (calm.matches) Object.assign(v.body, still(to.x, to.y, turned), { lift: 1 });
      else moving = step(v.body, dt, to.x, to.y, turned, carried ? hold.gx : 0, carried ? hold.gy : 0, carried) || moving;
      draw(v);
    }
    if (leaving.length) moving = true;
    puffs(now);
    if (moving) raf = requestAnimationFrame(frame);
  }

  /* ---------- going: it folds up into a ball, which hops and goes up in a puff ---------- */
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453; return v - Math.floor(v); };
  function puffs(now) {
    while (leaving.length && now - leaving[0].at >= CRUMPLE * 1000) leaving.shift();
    dust.hidden = !leaving.length;
    if (!leaving.length) return;
    const dpr = devicePixelRatio || 1, W = Math.round(page.w * dpr), H = Math.round(page.h * dpr);
    if (dust.width !== W || dust.height !== H) { dust.width = W; dust.height = H; }
    Object.assign(dust.style, { left: page.x + "px", top: page.y + "px", width: page.w + "px", height: page.h + "px" });
    const g = dust.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.setTransform(dpr, 0, 0, dpr, -page.x * dpr, -page.y * dpr);
    for (const l of leaving) crumpled(g, l, Math.max(0, (now - l.at) / 1000));
  }
  function crumpled(g, l, u) {
    const paper = tone.float, fold = 0.55, burst = 0.78, cell = (v) => Math.round(v / C) * C;
    const hop = Math.sin(clamp((u - fold + 0.08) / (burst - fold + 0.08), 0, 1) * Math.PI * 0.6) * 18;
    const cx = l.x + l.w / 2, cy = l.y + l.h - 20 - hop;
    const dot = (x, y, s, c, a = 1) => { g.fillStyle = css(c, a); g.fillRect(cell(x), cell(y), s, s); };
    if (u < burst) {
      const S = 4, nx = Math.floor(l.w / S), ny = Math.floor(l.h / S);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const gx = ((i + 0.5) / nx) * 2 - 1, gy = ((j + 0.5) / ny) * 2 - 1, late = 0.25 * chance(i / 6 | 0, (j / 6 | 0) + 40);
        let f = clamp((u / fold - late) / (1 - late), 0, 1);
        f = f * f * (3 - 2 * f);
        const fx = l.x + i * S, fy = l.y + j * S, bend = 44 * Math.sin(f * Math.PI);
        const bx = cx + gx * Math.sqrt(1 - gy * gy / 2) * 19, by = cy + gy * Math.sqrt(1 - gx * gx / 2) * 19;
        const x = fx + (bx - fx) * f + (chance(i / 5 | 0, j / 5 | 0) - 0.5) * bend, y = fy + (by - fy) * f + (chance(i / 5 | 0, (j / 5 | 0) + 90) - 0.5) * bend;
        // what was written on it, roughly
        const px = i * S, py = j * S, line = (py - 28) % 20;
        let c = py < 20 && grain(i, j, 0.8 - py / 22) ? mix(paper, l.tint, 0.6)
          : py >= 28 && py < l.h - 16 && line >= 4 && line < 10 && px >= 16 && px < l.w - 40 ? mix(paper, tone.text, 0.4) : mix(paper, tone.text, 0.08 * f);
        const light = (chance((i / 4 | 0) + 7, j / 4 | 0) - 0.5) * 0.7 * f - (gx * 0.25 + gy * 0.4) * f;
        dot(x, y, S, light > 0 ? mix(c, WHITE, light) : mix(c, BLACK, -light));
      }
      return;
    }
    const f = clamp((u - burst) / (CRUMPLE - burst), 0, 1), out = 1 - (1 - f) ** 3;
    const lobes = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + 0.3, d = out * (28 + 18 * chance(i, 3)); return [cx + Math.cos(a) * 1.25 * d, cy + Math.sin(a) * d - 12 * f, 13 + 15 * out * (0.6 + chance(i, 5))]; });
    const puff = (x, y) => lobes.reduce((m, [ox, oy, r]) => Math.max(m, 1 - ((x - ox) ** 2 + (y - oy) ** 2) / (r * r)), 0);
    const smoke = mix(paper, tone.text, 0.45), glow = mix(l.tint, WHITE, 0.25);
    for (let y = cell(cy - 80); y < cy + 80; y += C) for (let x = cell(cx - 100); x < cx + 100; x += C) {
      const a = puff(x, y), b = puff(x, y + 8);
      if (a && grain(x / C, y / C, Math.min(a, 0.75) * 1.3 * (1 - f) ** 0.8)) dot(x, y, C, smoke);
      if (b > 0.35 && grain(x / C, y / C, (b - 0.35) * Math.max(0, 1 - f * 1.5))) dot(x, y, C, glow);
    }
    for (let i = 0; i < 14; i++) {
      // bits of it fly off and fall
      const a = -Math.PI * (0.08 + 0.84 * chance(i, 11)), s = u - burst, v = (90 + 120 * chance(i, 13)) * s;
      const x = cx + Math.cos(a) * v, y = cy + Math.sin(a) * v + 260 * s * s;
      if (f < 0.6 + 0.4 * chance(i, 17) && y < Math.max(l.y + l.h, cy + 40)) dot(x, y, i % 3 ? C : 4, i % 2 ? mix(paper, tone.text, 0.7) : l.tint);
    }
  }

  /* ---------- menus ---------- */
  function shut(focus) { if (!menu) return; const m = menu; menu = null; m.el.remove(); if (focus) m.from?.focus?.({ preventScroll: true }); }
  function openMenu(x, y, rows, from, tint, pick) {
    shut();
    const el = document.createElement("div");
    el.className = "t3w-menu";
    el.setAttribute("role", "menu");
    if (tint != null) {
      const line = document.createElement("div");
      line.className = "t3w-tints";
      [THEME, 0, 1, 2, 3, 4, 5, PLAIN].forEach((i) => {
        const [name] = TINTS[i];
        const b = document.createElement("button");
        b.type = "button"; b.title = i === THEME ? "Your theme's color" : name;
        b.setAttribute("role", "menuitemradio"); b.setAttribute("aria-checked", String(i === tint)); b.setAttribute("aria-label", name);
        b.style.setProperty("--t", css(clearly(hue(i), tone.float, 1.6)));
        b.onclick = () => { shut(true); pick(i); };
        line.append(b);
      });
      el.append(line);
    }
    for (const [label, run, hint, cls] of rows) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "t3w-row " + (cls || "");
      b.setAttribute("role", "menuitem");
      b.append(label);
      if (hint) { const s = document.createElement("span"); s.textContent = hint; b.append(s); }
      b.onclick = () => { shut(true); run(); };
      el.append(b);
    }
    document.body.append(el);
    el.style.left = clamp(x, 8, innerWidth - el.offsetWidth - 8) + "px";
    el.style.top = clamp(y, 8, innerHeight - el.offsetHeight - 8) + "px";
    menu = { el, from };
    el.querySelector(".t3w-row").focus({ preventScroll: true });
  }
  function noteMenu(v, x, y) {
    const n = v.note, id = n.id;
    const rows = [];
    if (n.text) rows.push(["Add to message", async () => { const ok = await N.insert(n.text); typed = true; if (!ok) tell((await N.copy(n.text)) ? "Couldn't add it here, so it's copied. Paste it with ⌘V." : "Couldn't add this note to the message."); }]);
    rows.push(["Duplicate", () => { const twin = { ...n, id: crypto.randomUUID(), at: Date.now(), locked: false, z: top(), x: n.x + 24 / page.w, y: n.y + 24 / page.h }; change([twin.id], (all) => [twin, ...all]); }, "⌥ drag"]);
    rows.push(["Bring to front", () => patch(id, { z: top() })], ["Send to back", () => patch(id, { z: Math.min(0, ...items.map(z)) - 1 })]);
    rows.splice(n.text ? 1 : 0, 0, v.rows.some((r) => r.box)
      ? ["Turn into plain text", () => patch(id, { text: v.rows.map((r) => r.text).join("\n") })]
      : ["Turn into checkboxes", () => patch(id, { text: boxed(n.text) })]);
    if (n.w || n.h) rows.push(["Back to its own size", () => patch(id, { w: 0, h: 0 })]);
    if (n.angle) rows.push(["Straighten", () => patch(id, { angle: 0 })]);
    rows.push([n.locked ? "Unlock" : "Lock in place", () => patch(id, { locked: !n.locked })]);
    if (!n.locked) rows.push(["Delete", () => remove(id), "⌘Z undoes", "t3w-bad"]);
    openMenu(x, y, rows, v.el, n.tint, (i) => patch(id, { tint: i }));
  }
  function context(e) {
    if (!on || e.target.closest?.("textarea:not([readonly])")) return;
    const el = e.target.closest?.(".t3w-note");
    if (el) {
      e.preventDefault(); e.stopImmediatePropagation();
      finish();
      return noteMenu(views.get(el.dataset.sticky), e.clientX, e.clientY);
    }
    const area = e.target.closest?.('[data-workspace-area="conversation"]');
    if (!area || e.target.closest("button, a, input, [contenteditable], [data-chat-composer-form], [data-draft-headline]") || avoid.some((a) => hits({ x: e.clientX, y: e.clientY, w: 1, h: 1 }, a))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    openMenu(e.clientX, e.clientY, [["New sticky note", () => add(e.clientX, e.clientY)], ["All notes", () => N.show()]], null);
  }
  function tell(text) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.hidden = false;
    Object.assign(toast.style, { left: page.x + page.w / 2 + "px", top: page.y + page.h - 56 + "px" });
    toastTimer = setTimeout(() => (toast.hidden = true), 5000);
  }

  /* ---------- keys: ahead of the app's own ---------- */
  function keys(e) {
    if (!on || e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (drag(e)) return stop();
    if (e.type !== "keydown") return;
    if (e.key !== "Alt") delete wall.dataset.mouse;
    if (menu) {
      const all = [...menu.el.querySelectorAll("button")], at = all.indexOf(document.activeElement), to = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
      if (e.key === "Escape") { stop(); shut(true); }
      else if (to) { stop(); all[(at + to + all.length) % all.length].focus(); }
      return;
    }
    if (edit) {
      const v = views.get(edit.id);
      if (!v?.el.contains(e.target)) return;
      if (e.key === "Escape" || (e.key === "Enter" && e.metaKey)) { stop(); finish(); v.el.focus({ preventScroll: true }); }
      else if (e.target.matches("textarea") && !e.metaKey && !e.altKey && !e.ctrlKey && lineKey(e, v)) stop();
      return;
    }
    const v = views.get(e.target.dataset?.sticky);
    if (e.metaKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === "z") {
      const mine = wall.contains(e.target) || e.target === document.body || e.target.closest?.("[data-chat-composer-form]");
      if (mine && !typed && (e.shiftKey ? redos : undos).length) { stop(); back(!e.shiftKey); }
      return;
    }
    if (!v || e.metaKey || e.ctrlKey || e.altKey) return;
    const nudge = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (nudge && e.shiftKey && !v.note.locked) {
      stop();
      // its top left corner stays put
      const w = clamp(v.size.w + nudge[0] * 2, MIN_W, MOST), h = clamp(v.size.h + nudge[1] * 2, MIN_H, MOST), [x, y] = place(v.note);
      patch(v.note.id, { ...(nudge[0] ? { w } : { h }), x: (x + (nudge[0] ? w - v.size.w : 0) / 2 - page.x) / page.w, y: (y + (nudge[1] ? h - v.size.h : 0) / 2 - page.y) / page.h });
    }
    else if (e.key === "Enter") { stop(); write(v.note.id, false); }
    else if (e.key === "Delete" || e.key === "Backspace") { stop(); remove(v.note.id); }
    else if (e.key === "Escape") { stop(); v.el.blur(); }
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { stop(); noteMenu(v, v.body.x, v.body.y); }
    else if (nudge && !v.note.locked) { stop(); const to = clear(v.body.x + nudge[0], v.body.y + nudge[1], room(v.size, v.note.angle || 0)); if (to) patch(v.note.id, { x: (to.x - page.x) / page.w, y: (to.y - page.y) / page.h }); }
  }
  addEventListener("keydown", keys, true);
  addEventListener("keyup", keys, true);

  /* ---------- where the wall is ---------- */
  const rect = (el, by = 0) => { const r = el.getBoundingClientRect(); return { x: r.x - by, y: r.y - by, w: r.width + 2 * by, h: r.height + 2 * by }; };
  function parts() {
    const column = N.column();
    const head = column?.querySelector("[data-draft-headline]"), area = column?.querySelector('[data-workspace-area="conversation"]'), form = column?.querySelector("[data-chat-composer-form]");
    return head && area && form && N.visible(head) ? { area, solid: [head, form, column.querySelector("[data-thread-details-card]")].filter((el) => el && N.visible(el)) } : null;
  }
  /** Reads the page again; true when it changed size, and things should be there at once. */
  function layout() {
    const p = parts();
    if (!p) { leave(); return false; }
    const was = page && [page.x, page.y, page.w, page.h].join();
    page = rect(p.area);
    avoid = p.solid.map((el) => rect(el, 10));
    const now = [p.area, ...p.solid];
    if (now.length !== seen.length || now.some((el, i) => el !== seen[i])) { seen = now; watch.disconnect(); now.forEach((el) => watch.observe(el)); }
    return !!was && was !== [page.x, page.y, page.w, page.h].join();
  }
  const watch = new ResizeObserver(() => wake());
  function leave() {
    if (!on) return;
    finish(); shut();
    on = false; hold = press = null; page = null; seen = [];
    watch.disconnect();
    wall.hidden = true; dust.hidden = drop.hidden = toast.hidden = true;
    leaving.length = 0;
    for (const v of views.values()) v.body = null;
    N.refresh();
  }
  function tick() {
    if (document.hidden) return;
    if (!on) {
      if (!parts()) return;
      on = true; wall.hidden = false; page = null;
      layout(); readTones(); sync();
      N.refresh();
      return;
    }
    if (!parts()) return leave();
    if (readTones()) views.forEach((v) => { if (edit?.id !== v.note.id) fill(v); else paint(v); });
    wake();
  }

  /** Once each: stickies from before had tints handed out in turn, and no boxes; they start again from today's. */
  function renew() {
    const once = (key, fn) => { if (!localStorage.getItem(key) && N.change((all) => all.map(fn), true)) localStorage.setItem(key, "1"); };
    try {
      localStorage.removeItem("t3-notes:variant"); // left by an earlier version
      once("t3-notes:theme-tint", (n) => (n.tint == null ? n : { ...n, tint: THEME }));
      once("t3-notes:boxes", (n) => (isSticky(n) && !parse(n.text).some((r) => r.box) ? { ...n, text: boxed(n.text) } : n));
    } catch {}
  }

  function start() {
    const el = (cls, tag = "div") => { const n = document.createElement(tag); n.className = cls; n.hidden = true; document.body.append(n); return n; };
    wall = el("t3w-wall");
    dust = el("t3w-dust", "canvas");
    drop = el("t3w-drop"); drop.append(document.createElement("span"));
    toast = el("t3w-toast"); toast.setAttribute("role", "status");
    probe = document.createElement("i"); probe.hidden = true; document.body.append(probe);
    wall.addEventListener("pointerdown", down);
    wall.addEventListener("pointermove", move);
    wall.addEventListener("pointerup", up);
    wall.addEventListener("pointercancel", up);
    wall.addEventListener("paste", paste);
    wall.addEventListener("focusout", () => setTimeout(() => { if (edit && document.hasFocus() && !views.get(edit.id)?.el.contains(document.activeElement)) finish(); }));
    document.addEventListener("contextmenu", context, true);
    document.addEventListener("pointerdown", (e) => { if (menu && !menu.el.contains(e.target)) shut(); }, true);
    document.addEventListener("input", (e) => { if (!wall.contains(e.target)) typed = true; }, true);
    addEventListener("pagehide", keep);
    addEventListener("resize", tick);
    N.wall = { sync, crumple: (id) => crumple(views.get(id)), add, isOn: () => on, boxed };
    renew();
    tick();
    setInterval(tick, 300);
  }
  const boot = () => { try { start(); } catch (error) { console.error("Sticky notes could not start", error); } };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
