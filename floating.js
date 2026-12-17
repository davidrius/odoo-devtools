// floating.js - OdooDevTools
// Botón flotante en las páginas de los dominios configurados. Al pulsarlo abre
// el popup de la extensión en un modal. Se arrastra y se ancla a la esquina más
// cercana, como el indicador de desarrollo de Next.js.

(() => {
  if (window.top !== window) return; // nunca dentro de iframes de la página

  const MARGIN = 16;
  const SIZE = 48;
  const DRAG_THRESHOLD = 5;
  const CORNERS = ["tl", "tr", "bl", "br"];

  let host = null;
  let state = { corner: "bl", open: false };

  function matchEntry(url, entries) {
    try {
      const { hostname, host: h } = new URL(url);
      return entries.find((e) => {
        const clean = e.domain.replace(/^https?:\/\//, "").replace(/\/$/, "");
        return clean.includes(":") ? h === clean : hostname === clean;
      }) || null;
    } catch { return null; }
  }

  function cornerStyle(corner, offset) {
    const [v, h] = [corner[0] === "t" ? "top" : "bottom", corner[1] === "l" ? "left" : "right"];
    return { [v]: offset + "px", [h]: MARGIN + "px" };
  }

  function applyCorner(el, corner, offset) {
    for (const p of ["top", "bottom", "left", "right"]) el.style[p] = "";
    Object.assign(el.style, cornerStyle(corner, offset));
  }

  function mount() {
    if (host) return;
    host = document.createElement("odoo-devtools-floating");
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .btn {
          position: fixed; z-index: 2147483646; width: ${SIZE}px; height: ${SIZE}px;
          border: 0; background: none; cursor: pointer; padding: 0;
          filter: drop-shadow(0 4px 10px rgba(0,0,0,.35));
          display: flex; align-items: center; justify-content: center;
          touch-action: none; user-select: none; transition: transform .15s;
        }
        .btn:hover { transform: scale(1.08); }
        .btn.dragging { cursor: grabbing; transition: none; transform: scale(1.08); }
        .btn img { width: 100%; height: 100%; pointer-events: none; display: block; }
        .btn:focus-visible { outline: 2px solid #875bff; outline-offset: 2px; border-radius: 22%; }
        .backdrop { position: fixed; inset: 0; z-index: 2147483646; display: none; }
        .backdrop.open { display: block; }
        .modal {
          position: fixed; z-index: 2147483647; width: 360px; height: 0;
          max-height: calc(100vh - ${SIZE + MARGIN * 3}px);
          border: 1px solid #2a2d3e; border-radius: 12px; overflow: hidden;
          box-shadow: 0 12px 40px rgba(0,0,0,.45); background: #0f1117; display: none;
        }
        .modal.open { display: block; }
        iframe { border: 0; width: 100%; height: 100%; display: block; }
      </style>
      <div class="backdrop"></div>
      <div class="modal" role="dialog" aria-label="OdooDevTools"></div>
      <button class="btn" type="button" title="OdooDevTools" aria-label="Abrir OdooDevTools">
        <img src="${chrome.runtime.getURL("icon128.png")}" alt="">
      </button>`;

    const btn = shadow.querySelector(".btn");
    const modal = shadow.querySelector(".modal");
    const backdrop = shadow.querySelector(".backdrop");
    let iframe = null;

    const place = () => {
      applyCorner(btn, state.corner, MARGIN);
      applyCorner(modal, state.corner, MARGIN * 2 + SIZE);
    };

    const close = () => {
      state.open = false;
      modal.classList.remove("open");
      backdrop.classList.remove("open");
      // Se descarta el iframe para que el popup recargue datos frescos al reabrir.
      modal.replaceChildren();
      iframe = null;
      modal.style.height = "0";
    };

    const open = () => {
      state.open = true;
      iframe = document.createElement("iframe");
      iframe.src = chrome.runtime.getURL("popup.html") + "?embedded=1";
      modal.appendChild(iframe);
      modal.classList.add("open");
      backdrop.classList.add("open");
    };

    window.addEventListener("message", (e) => {
      if (!iframe || e.source !== iframe.contentWindow || !e.data) return;
      if (e.data.type === "odt-close") close();
      if (e.data.type === "odt-height") modal.style.height = e.data.height + "px";
    });
    backdrop.addEventListener("click", close);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.open) close(); });

    // Arrastre: si se mueve más del umbral es un arrastre y al soltar se ancla
    // a la esquina más cercana; si no, es un clic.
    let drag = null;
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = btn.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
      btn.setPointerCapture(e.pointerId);
    });
    btn.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_THRESHOLD) return;
      if (!drag.moved) { drag.moved = true; btn.classList.add("dragging"); if (state.open) close(); }
      for (const p of ["top", "bottom", "right"]) btn.style[p] = "";
      btn.style.left = e.clientX - drag.dx + "px";
      btn.style.top = e.clientY - drag.dy + "px";
    });
    btn.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const wasDrag = drag.moved;
      drag = null;
      btn.classList.remove("dragging");
      if (!wasDrag) { state.open ? close() : open(); return; }
      const corner = (e.clientY < window.innerHeight / 2 ? "t" : "b") + (e.clientX < window.innerWidth / 2 ? "l" : "r");
      state.corner = corner;
      place();
      chrome.storage.sync.set({ floatingCorner: corner });
    });
    btn.addEventListener("pointercancel", () => { drag = null; btn.classList.remove("dragging"); place(); });

    host._place = place;
    place();
    document.documentElement.appendChild(host);
  }

  function unmount() {
    if (host) host.remove();
    host = null;
    state.open = false;
  }

  function refresh() {
    chrome.storage.sync.get({ domains: [], floatingButton: false, floatingCorner: "bl" }, (r) => {
      state.corner = CORNERS.includes(r.floatingCorner) ? r.floatingCorner : "bl";
      if (r.floatingButton && matchEntry(location.href, r.domains)) {
        mount();
        host._place();
      } else {
        unmount();
      }
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.domains || changes.floatingButton || changes.floatingCorner) refresh();
  });
  refresh();
})();
