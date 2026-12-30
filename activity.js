/* Agent activity in the sidebar: says which section each thread belongs to (activity.css puts them there), and adds the
   headings T3 Code has none for, the counts, folding, arrow keys in the order on screen, and steady dragging.
   "Final look" is what T3 Code calls unread: finished, and not opened since. It keeps those under "Needs you", with a plain
   dot. It only reads what T3 Code has drawn; if that changes shape, the sidebar is as it came. */
(() => {
  "use strict";
  if (window.__t3Activity) return;
  window.__t3Activity = true;
  const KEY = "t3-activity:closed";
  const li = (name) => `li[data-testid="sidebar-${name}"]`;
  const DONE = '[data-row-style] span[class~="bg-sidebar-foreground"][class~="rounded-full"]', BUSY = '[data-inbox-row-activity="working"]';
  const HINTS = { final: "Finished, and you haven't opened it since", working: "Agents running now" };
  // T3 Code's markers, and what the rows after each of them are
  const PARTS = { "needs-header": "needs", "idle-header": "idle", "active-placeholder": "idle", drafts: "drafts", "working-header": "working", "snoozed-header": "parked", "settled-header": "parked" };
  let list = null, own = false, held = null;
  const made = {}, opened = new Set();
  let closed = new Set();
  try { closed = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch {}

  const set = (el, name, value) => { if (value == null ? el.hasAttribute(name) : el.getAttribute(name) !== value) value == null ? el.removeAttribute(name) : el.setAttribute(name, value); };
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify([...closed])); } catch {} };
  function fold(name) {
    closed.has(name) ? closed.delete(name) : closed.add(name);
    remember();
    update();
  }
  /** A heading like T3 Code's own, for the sections it has none for. */
  function heading(name, text) {
    const el = document.createElement("li"), b = document.createElement("button"), label = document.createElement("span"), count = document.createElement("span");
    el.className = "list-none relative";
    el.dataset.actHead = name;
    b.type = "button";
    b.className = "flex w-full cursor-pointer items-center gap-2 rounded-md text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70 px-2 text-sidebar-muted-foreground";
    b.dataset.sidebarRow = `act:${name}`;
    label.className = "min-w-0 truncate";
    count.className = "ms-1.5 text-inbox-detail font-normal tabular-nums opacity-80";
    label.append(text, count);
    b.append(label);
    b.title = HINTS[name];
    b.addEventListener("click", () => fold(name));
    el.append(b);
    return el;
  }

  function update() {
    if (!list) return;
    set(list, "data-act", "");
    const heads = {}, rows = { needs: [], final: [], working: [], idle: [] };
    let part = null, above = false;
    for (const el of list.children) {
      if (el === made.final || el === made.working) continue;
      const mark = el.dataset.testid?.replace("sidebar-", "");
      if (mark in PARTS) {
        part = PARTS[mark];
        if (mark === `${part}-header`) { heads[part] = el; set(el, "data-act-head", part); set(el, "data-act-in", null); }
        else set(el, "data-act-in", part);
        continue;
      }
      let where = part;
      if (el.dataset.threadItem) {
        if (part === "needs" && el.querySelector(DONE)) where = "final";
        if (part === "idle" && el.querySelector(BUSY)) where = "working"; // with T3 Code's own Working section turned off
        rows[where]?.push(el);
        above ||= !part;
      }
      set(el, "data-act-in", where);
    }
    for (const name of ["needs", "idle"]) {
      // folded by T3 Code, which would hide the others' rows too: open it there, and fold it here instead
      const b = heads[name]?.querySelector(":scope > button"), all = Number(b?.querySelector(":scope > span > span")?.textContent);
      const drawn = name === "needs" ? rows.needs.length + rows.final.length : rows.idle.length + (heads.working ? 0 : rows.working.length);
      if (all > drawn && !opened.has(name)) {
        opened.add(name); closed.add(name); remember();
        own = true; b.click(); own = false;
      }
    }
    const native = heads.working;
    for (const name of ["final", "working"]) if (!heads[name]) { heads[name] = made[name]; if (made[name].parentNode !== list) list.append(made[name]); }
    if (native) made.working.remove();
    let first = !above;
    for (const name of ["needs", "final", "working", "idle"]) {
      const el = heads[name], b = el?.querySelector(":scope > button"), n = rows[name].length;
      if (!b) continue;
      if (el === native) { set(el, "data-act-first", first ? "" : null); first = false; continue; } // counted and folded by T3 Code
      set(el, "data-act-empty", n ? null : "");
      set(el, "data-act-first", first && n ? "" : null);
      if (n) first = false;
      const count = b.querySelector(":scope > span > span");
      if (el === made[name]) { if (count.textContent !== String(n)) count.textContent = n; }
      else if (count) set(count, "data-count", String(n));
      set(b, "aria-label", `${b.firstChild.firstChild.textContent} ${n}`);
      set(b, "aria-expanded", String(!closed.has(name)));
      for (const row of rows[name]) set(row, "data-act-folded", closed.has(name) ? "" : null);
    }
    drag();
  }

  /** T3 Code makes room for a dragged row by its own order of the list. This turns that into the order on screen:
      a row closes up when it is seen below the gap, and makes way when it is seen below the place aimed at. */
  function drag() {
    const on = list.style.getPropertyValue("--sidebar-drag-reach") !== "", all = [...list.children];
    if (!on) {
      if (!list.hasAttribute("data-act-drag")) return;
      list.removeAttribute("data-act-drag");
      for (const el of all) { el.removeAttribute("data-act-held"); el.style.removeProperty("--act-by"); }
      return;
    }
    const place = new Map(all.map((el) => [el, el.offsetHeight || el.offsetTop ? Number(getComputedStyle(el).order) : -1]));
    const moved = (el) => { try { return new DOMMatrix(el.style.transform).m42; } catch { return 0; } };
    const mine = all.filter((el) => place.get(el) >= 1 && place.get(el) <= 9), rows = mine.filter((el) => el !== made.final && el !== made.working);
    const by = new Map();
    if (held && rows.some((el) => el !== held && Math.abs(moved(el)) > 0.5)) {
      let y = Math.min(...rows.map((el) => el.offsetTop));
      const gap = held.offsetHeight + 1, from = all.indexOf(held), shift = new Map(), room = new Map();
      for (const el of rows) {
        shift.set(el, moved(el) + el.offsetTop - y);
        room.set(el, shift.get(el) + (all.indexOf(el) > from ? gap : 0));
        y += el.offsetHeight + (parseFloat(getComputedStyle(el).marginBottom) || 0) + 1;
      }
      const still = rows.every((el) => el === held || !el.offsetHeight || Math.abs(shift.get(el)) < 1); // back where it came from
      const above = room.get(all.find((el) => el.matches(li("idle-header"))) || all.find((el) => el.matches(li("needs-header")))) || 0;
      let end = 0;
      for (const el of mine) {
        if (el === held) continue;
        const to = still ? 0 : (place.get(el) < 7 ? above : room.get(el)) - (el.offsetTop > held.offsetTop ? gap : 0);
        by.set(el, to - moved(el));
        end = Math.max(end, el.offsetTop + to + el.offsetHeight + 1);
      }
      // what comes after starts below the last of them
      const tail = all.filter((el) => place.get(el) === 10 && el !== held);
      if (tail.length) { const down = Math.max(0, end - tail[0].offsetTop - moved(tail[0])); for (const el of tail) by.set(el, down); }
    }
    for (const el of all) { const v = Math.abs(by.get(el) || 0) > 0.5 ? `${Math.round(by.get(el) * 10) / 10}px` : ""; if (el.style.getPropertyValue("--act-by") !== v) v ? el.style.setProperty("--act-by", v) : el.style.removeProperty("--act-by"); }
    if (held) set(held, "data-act-held", "");
    set(list, "data-act-drag", "");
  }

  // turning marks and ticking times inside a row change nothing here
  const watch = new MutationObserver((all) => { if (all.some((m) => m.type === "childList" || m.attributeName !== "style" || m.target === list || m.target.parentNode === list)) update(); });
  function find() {
    if (list?.isConnected) return;
    const mark = document.querySelector(li("active-placeholder"));
    watch.disconnect();
    list = mark?.parentElement || null;
    if (!list) return;
    seek.disconnect();
    made.final ||= heading("final", "Final look");
    made.working ||= heading("working", "Working");
    watch.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "aria-expanded", "aria-label"] });
    update();
  }
  // until the sidebar is there, and again after it goes, look for it on every change
  const seek = new MutationObserver(find);
  const look = () => { if (!list?.isConnected) { find(); if (!list) seek.observe(document.body, { childList: true, subtree: true }); } };

  document.addEventListener("click", (e) => {
    const name = own ? null : e.target.closest?.(`[data-act] > :is(${li("needs-header")}, ${li("idle-header")}) > button`)?.parentNode.dataset.actHead;
    if (!name) return;
    e.preventDefault(); e.stopImmediatePropagation();
    fold(name);
  }, true);
  // T3 Code's arrow keys follow its own order of the list; these follow the one on screen
  document.addEventListener("keydown", (e) => {
    const at = e.target, item = at.closest?.("[data-act] > li");
    if (!item || !at.matches("[data-sidebar-row]") || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const all = [...list.querySelectorAll("[data-sidebar-row]")].filter((el) => el.checkVisibility()).map((el) => [el.getBoundingClientRect().top, el]).sort((a, b) => a[0] - b[0]).map((a) => a[1]);
    const i = all.indexOf(at), head = item.dataset.actHead, within = item.dataset.actIn;
    let to;
    if (e.key === "ArrowDown") to = all[Math.min(i + 1, all.length - 1)];
    else if (e.key === "ArrowUp") to = all[Math.max(i - 1, 0)];
    else if (e.key === "Home") to = all[0];
    else if (e.key === "End") to = all[all.length - 1];
    else if (e.key === "ArrowRight" && head) at.getAttribute("aria-expanded") === "false" ? at.click() : (to = all[i + 1]);
    else if (e.key === "ArrowLeft" && head) { if (at.getAttribute("aria-expanded") === "true") at.click(); }
    else if (e.key === "ArrowLeft" && ["needs", "final", "working", "idle"].includes(within)) to = all.find((el) => el.parentNode.dataset.actHead === within);
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (to) { to.scrollIntoView({ block: "nearest" }); to.focus({ preventScroll: true }); }
  }, true);
  document.addEventListener("pointerdown", (e) => { held = e.target.closest?.("[data-act] > li") || null; }, true);
  const start = () => { look(); setInterval(look, 500); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
