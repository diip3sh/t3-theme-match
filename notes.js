/* Notes add-on for T3 Code. Notes stay in this app's local storage; nothing is sent anywhere. */
(() => {
  "use strict";
  if (window.__t3Notes) return;
  const api = (window.__t3Notes = {}); // what stickies.js builds on
  const KEY = "t3-notes:v1", DRAFT = "t3-notes:draft", UNDO_MS = 8000;
  const NOT_CHATS = new Set(("draft settings linked threads projects issues pull-requests usage workflows new pair connect " +
    "connect-agent approve-agent guest welcome wrapped").split(" "));
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8z"/><path d="M20 14h-4a2 2 0 0 0-2 2v4"/></svg>';

  /* ---------- storage: read again before every write, so two windows don't overwrite each other ---------- */
  const valid = (n) => n && typeof n.id === "string" && typeof n.text === "string" && (n.chat === null || typeof n.chat === "string");
  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    try {
      const data = JSON.parse(raw);
      if (Array.isArray(data.notes)) return data.notes.filter(valid);
    } catch {}
    // Unreadable: keep the original aside instead of overwriting it.
    try { localStorage.setItem(KEY + ":unreadable", raw); } catch {}
    return [];
  }
  function change(fn, quiet) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, notes: fn(load()) }));
      if (!quiet) { api.wall?.sync(); render(); }
      return true;
    } catch {
      say("Couldn't save. T3 Code's storage on this Mac is full.");
      return false;
    }
  }

  /* ---------- where am I ---------- */
  const usesHash = () => location.protocol === "t3code:" || location.hash.startsWith("#/");
  function currentChat() {
    const path = (usesHash() ? location.hash.slice(1) : location.pathname).split("?")[0];
    const parts = path.split("/").filter(Boolean);
    return parts.length === 2 && !NOT_CHATS.has(parts[0]) ? parts.join("/") : null;
  }
  const chatTitle = () => document.querySelector("[data-chat-header] h2")?.textContent.trim() || "";

  /* ---------- small helpers ---------- */
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k in node && k !== "list") node[k] = v; else node.setAttribute(k, v);
    }
    node.append(...kids.filter((k) => k != null));
    return node;
  }
  const visible = (n) => n.checkVisibility ? n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : !!n.offsetParent;
  function when(at) {
    const mins = Math.floor((Date.now() - at) / 60000);
    if (mins < 1) return "now";
    if (mins < 60) return mins + "m";
    if (mins < 1440) return Math.floor(mins / 60) + "h";
    return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  }

  /* ---------- state ---------- */
  let btn, panel, input, scopeRow, addBtn, list, status, reserve;
  let open = false, chat = null, toGeneral = false, editing = null, removed = [], undoTimer = 0, sayTimer = 0, othersOpen = false, lastPlace = "";

  /* ---------- actions ---------- */
  function addNote() {
    const text = input.value.trim();
    if (!text) return;
    const target = chat && !toGeneral ? chat : null;
    // general ones go up as stickies, and those start as checkboxes
    const note = { id: crypto.randomUUID(), chat: target, title: target ? chatTitle() : "", text: !target && api.wall ? api.wall.boxed(text) : text, at: Date.now() };
    if (!change((notes) => [note, ...notes])) return;
    input.value = "";
    saveDraft();
    render();
    list.scrollTop = 0;
    input.focus();
  }
  function removeNote(note) {
    api.wall?.crumple(note.id);
    note = load().find((n) => n.id === note.id) || note;
    if (!change((notes) => notes.filter((n) => n.id !== note.id))) return;
    removed.push(note);
    render();
    offerUndo();
    status.querySelector("button")?.focus();
  }
  function offerUndo() {
    clearTimeout(undoTimer); clearTimeout(sayTimer);
    status.replaceChildren(
      el("span", {}, removed.length === 1 ? "Note deleted" : removed.length + " notes deleted"),
      el("button", { type: "button", onclick: undo }, "Undo"));
    undoTimer = setTimeout(() => { removed = []; status.replaceChildren(); }, UNDO_MS);
  }
  function undo() {
    clearTimeout(undoTimer);
    const back = removed;
    if (!change((notes) => [...notes, ...back.filter((b) => !notes.some((n) => n.id === b.id))].sort((a, b) => b.at - a.at))) return;
    removed = [];
    status.replaceChildren();
    render();
    input.focus();
  }
  function say(text) {
    if (!status) return;
    clearTimeout(undoTimer); clearTimeout(sayTimer);
    removed = [];
    status.replaceChildren(el("span", {}, text));
    sayTimer = setTimeout(() => status.replaceChildren(), 6000);
  }
  function finishEdit() {
    if (!editing) return;
    const { note, area } = editing;
    editing = null;
    const text = area.value.trim();
    if (!text) return removeNote(note);
    if (text !== note.text) change((notes) => notes.map((n) => (n.id === note.id ? { ...n, text } : n)));
    render();
  }
  function startEdit(note, textBtn) {
    finishEdit();
    const area = el("textarea", { value: note.text, "aria-label": "Edit note" });
    const live = [...list.querySelectorAll("[data-note]")].find((n) => n.dataset.note === note.id);
    (live?.querySelector(".t3n-text") || textBtn).replaceWith(area);
    editing = { note, area };
    area.addEventListener("blur", () => setTimeout(() => { if (editing?.area === area && document.hasFocus()) finishEdit(); }));
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }

  /* The main chat's own column, not the one of an open side chat. */
  const column = () => [...document.querySelectorAll("[data-chat-header]")].find(visible)?.closest("[data-chat-column]") || null;

  /* Puts the text in the message box the way a paste would. It never sends. False when it couldn't. */
  async function insert(text) {
    const box = [...(column() || document).querySelectorAll('[data-chat-composer-form] .composer-tiptap[contenteditable="true"]')].find(visible);
    if (!box) return false;
    const before = box.textContent;
    const hasText = before.trim() !== "" || box.querySelector("[data-node-view-wrapper]");
    box.focus();
    const sel = getSelection();
    sel.selectAllChildren(box);
    sel.collapseToEnd();
    await new Promise((r) => setTimeout(r, 30));
    const data = new DataTransfer();
    data.setData("text/plain", (hasText ? "\n\n" : "") + text);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 120));
    return box.textContent !== before;
  }
  async function addToMessage(note) {
    if (await insert(note.text)) return close(false);
    say((await copy(note.text)) ? "Couldn't add it here, so it's copied. Paste it with ⌘V." : "Couldn't add or copy this note. Select its text to copy it.");
  }

  function exportNotes() {
    const notes = load();
    if (!notes.length) return say("There are no notes to export yet.");
    const url = URL.createObjectURL(new Blob([JSON.stringify({ v: 1, notes }, null, 2)], { type: "application/json" }));
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    const a = el("a", { href: url, download: `t3-notes-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  /* A sticky's place and look, from a file: only numbers, and in range. */
  const sticky = (n) => Object.fromEntries([["x", 0, 1], ["y", 0, 1], ["w", 0, 640], ["h", 0, 640], ["angle", -0.35, 0.35], ["tint", 0, 7], ["z", -1e6, 1e6]]
    .filter(([k]) => typeof n[k] === "number" && Number.isFinite(n[k])).map(([k, a, b]) => [k, Math.min(b, Math.max(a, k === "tint" ? Math.round(n[k]) : n[k]))]).concat(n.locked === true ? [["locked", true]] : []));
  function importNotes() {
    const pick = el("input", { type: "file", accept: "application/json,.json" });
    pick.onchange = async () => {
      let incoming;
      try { incoming = JSON.parse(await pick.files[0].text()).notes.filter(valid); } catch { return say("That file isn't a notes export."); }
      const have = new Set(load().map((n) => n.id));
      const fresh = incoming.filter((n) => !have.has(n.id))
        .map((n) => ({ id: n.id, chat: n.chat, title: String(n.title || ""), text: n.text, at: Number(n.at) || Date.now(), ...sticky(n) }));
      if (fresh.length && !change((notes) => [...notes, ...fresh].sort((a, b) => b.at - a.at))) return;
      render();
      say(fresh.length === 1 ? "1 note imported" : fresh.length + " notes imported");
    };
    pick.click();
  }
  function saveDraft() {
    try { input.value ? localStorage.setItem(DRAFT, input.value) : localStorage.removeItem(DRAFT); } catch {}
    addBtn.disabled = !input.value.trim();
  }

  /* ---------- drawing ---------- */
  function noteView(note) {
    const text = el("button", { type: "button", className: "t3n-text", title: "Edit" }, el("span", {}, note.text.replace(/^\s*[-*+] \[ \] ?/gm, "☐ ").replace(/^\s*[-*+] \[[xX]\] ?/gm, "☑ ")));
    text.onclick = () => { if (!String(getSelection())) startEdit(note, text); };
    const copyBtn = el("button", { type: "button" }, "Copy");
    copyBtn.onclick = async () => { copyBtn.textContent = (await copy(note.text)) ? "Copied" : "Couldn't copy"; setTimeout(() => (copyBtn.textContent = "Copy"), 1500); };
    return el("div", { className: "t3n-note", "data-note": note.id }, text,
      el("div", { className: "t3n-acts" },
        el("button", { type: "button", onclick: () => addToMessage(note) }, "Add to message"), copyBtn,
        el("button", { type: "button", onclick: () => removeNote(note) }, "Delete"),
        el("time", { title: new Date(note.at).toLocaleString() }, when(note.at))));
  }
  function render() {
    if (!btn) return;
    const notes = load().filter((n) => n.text);
    const mine = chat ? notes.filter((n) => n.chat === chat) : [];
    const general = notes.filter((n) => n.chat === null);
    const others = notes.filter((n) => n.chat !== null && n.chat !== chat);
    const count = chat ? mine.length : general.length;
    btn.innerHTML = ICON;
    if (count) btn.append(String(count));
    const adds = !!api.wall?.isOn();
    const label = adds ? "New sticky note" : !count ? "Notes" : `Notes, ${count} ${chat ? "for this chat" : "general"}`;
    btn.setAttribute("aria-label", adds && count ? `${label}, ${count} so far` : label);
    btn.title = adds ? `${label}\nRight-click for all notes` : label;
    adds ? btn.removeAttribute("aria-haspopup") : btn.setAttribute("aria-haspopup", "dialog");
    if (!open || editing) return;

    scopeRow.replaceChildren();
    if (chat) {
      for (const [text, general] of [["This chat", false], ["General", true]]) {
        scopeRow.append(el("button", { type: "button", "aria-pressed": String(toGeneral === general), onclick: () => { toGeneral = general; render(); input.focus(); } }, text));
      }
    } else scopeRow.append(el("span", { className: "t3n-hint" }, "Goes up here as a sticky"));

    const out = [];
    if (chat) out.push(el("h3", { className: "t3n-h" }, "This chat"), ...(mine.length ? mine.map(noteView) : [el("p", { className: "t3n-empty" }, "No notes for this chat yet.")]));
    out.push(el("h3", { className: "t3n-h" }, "General"), ...(general.length ? general.map(noteView) : [el("p", { className: "t3n-empty" }, chat ? "General notes show up in every chat." : "Right-click this screen to put up a sticky.")]));
    if (others.length) {
      const box = el("details", { open: othersOpen, ontoggle: () => (othersOpen = box.open) }, el("summary", { className: "t3n-h" }, `Other chats (${others.length})`));
      for (const id of new Set(others.map((n) => n.chat))) {
        const group = others.filter((n) => n.chat === id);
        box.append(el("a", { className: "t3n-from", href: (usesHash() ? "#/" : "/") + id }, group.find((n) => n.title)?.title || "Untitled chat"), ...group.map(noteView));
      }
      out.push(box);
    }
    const top = list.scrollTop;
    list.replaceChildren(...out);
    list.scrollTop = top;
  }

  function show() {
    open = true;
    chat = currentChat();
    toGeneral = false;
    panel.hidden = false;
    panel.classList.add("t3n-in");
    btn.setAttribute("aria-expanded", "true");
    render();
    place();
    input.focus();
  }
  function close(refocus = true) {
    finishEdit();
    open = false;
    panel.hidden = true;
    panel.classList.remove("t3n-in");
    btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }

  /* On the new thread screen the button puts up an empty sticky; anywhere else it opens the panel. */
  function press() {
    if (open) return close();
    if (!api.wall?.isOn() || !api.wall.add()) show();
  }

  /* Sits just left of the app's own panel buttons, and keeps a long chat title from running under it. */
  function place() {
    const header = [...document.querySelectorAll("[data-chat-header]")].find(visible);
    if (!header) {
      if (open) close(false);
      btn.hidden = true;
      if (lastPlace) { reserve.textContent = ""; lastPlace = ""; }
      return;
    }
    btn.hidden = false;
    const box = header.getBoundingClientRect();
    let right = box.right - 8;
    const controls = document.querySelectorAll("[data-panel-layout-controls] button, [data-workspace-titlebar-controls] button, [data-chat-header] button[aria-label*='panel']");
    for (const c of controls) {
      const r = c.getBoundingClientRect();
      if (r.width && r.left > box.left + box.width / 2 && r.left < box.right && r.top < box.bottom && visible(c)) right = Math.min(right, r.left - 4);
    }
    const width = btn.offsetWidth, top = box.top + (box.height - 28) / 2;
    const key = [right, top, width, box.right, innerWidth].join();
    if (key === lastPlace) return;
    lastPlace = key;
    btn.style.left = right - width + "px";
    btn.style.top = top + "px";
    panel.style.top = box.bottom + 2 + "px";
    panel.style.right = Math.max(8, innerWidth - Math.max(right, 356)) + "px";
    reserve.textContent = `[data-chat-header]{padding-right:${Math.ceil(box.right - right + width + 8)}px !important}`;
  }
  function tick() {
    if (document.hidden) return;
    const now = currentChat();
    if (now !== chat) { finishEdit(); chat = now; toGeneral = false; render(); }
    place();
  }

  // This runs before the app's own key handling, so it is registered right away: Escape in here can't also stop a running agent.
  window.addEventListener("keydown", (e) => {
    if (!open || !panel.contains(e.target) || e.isComposing) return;
    const save = e.key === "Enter" && (e.metaKey || e.ctrlKey);
    if (e.key !== "Escape" && !save) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (editing) { finishEdit(); input.focus(); }
    else if (save) { if (e.target === input) addNote(); }
    else close();
  }, true);

  function start() {
    btn = el("button", { type: "button", className: "t3n-btn", hidden: true, "aria-expanded": "false", "aria-haspopup": "dialog", onclick: press });
    btn.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!open) show(); });
    // the sticky being typed on keeps the cursor
    btn.addEventListener("mousedown", (e) => { if (api.wall?.isOn()) e.preventDefault(); });
    input = el("textarea", { placeholder: "Write a note…", "aria-label": "New note", oninput: saveDraft });
    try { input.value = localStorage.getItem(DRAFT) || ""; } catch {}
    scopeRow = el("div", { className: "t3n-scope", role: "group", "aria-label": "Where to save it" });
    addBtn = el("button", { type: "button", className: "t3n-add", title: "⌘↩", disabled: !input.value.trim(), onclick: addNote }, "Add note");
    list = el("div", { className: "t3n-list" });
    status = el("div", { className: "t3n-status", role: "status" });
    panel = el("div", { className: "t3n-panel", role: "dialog", "aria-label": "Notes", hidden: true },
      el("div", { className: "t3n-compose" }, input, el("div", { className: "t3n-row" }, scopeRow, addBtn)), list, status,
      el("div", { className: "t3n-foot" }, el("span", {}, "Saved on this Mac only"),
        el("button", { type: "button", onclick: importNotes }, "Import"), el("button", { type: "button", onclick: exportNotes }, "Export")));
    reserve = el("style", { id: "t3-notes-space" });
    document.head.append(reserve);
    document.body.append(btn, panel);

    document.addEventListener("pointerdown", (e) => { if (open && !panel.contains(e.target) && !btn.contains(e.target)) close(false); }, true);
    window.addEventListener("storage", (e) => { if (e.key === KEY) { api.wall?.sync(); render(); } });
    for (const type of ["resize", "hashchange", "popstate", "visibilitychange"]) window.addEventListener(type, tick);
    chat = currentChat();
    render();
    tick();
    setInterval(tick, 400);
  }
  Object.assign(api, { load, change, insert, copy, visible, column, show, refresh: () => render() });
  const boot = () => { try { start(); } catch (error) { console.error("Notes add-on could not start", error); } };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
