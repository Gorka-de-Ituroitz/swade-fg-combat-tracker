import { MODULE_ID, setting } from "./helpers.js";
import { FGCombatTracker } from "./tracker-app.js";

/**
 * Modo "sustituir el Combat Tracker nativo":
 *  - FGSidebarTracker es el mismo tracker, pero sin ventana, montado dentro de la pestaña de
 *    combate de la barra lateral (ui.combat.element). El contenido nativo se oculta con CSS
 *    (clase .swfg-replaced), sin tocar el CombatTracker de Foundry/SWADE, que sigue vivo
 *    (sus menús contextuales y sus hooks se siguen usando).
 *  - Un asa en el borde interior de la barra lateral permite ensancharla. Foundry v13/v14
 *    dimensiona la barra con la variable CSS --sidebar-width sobre #sidebar.
 */

const OTHER_RESIZERS = ["resize-sidebar", "mrkb-sidebar-resizer", "sidebar-resizer", "sp-resizer"];
const HANDLE_CLASS = "swfg-sidebar-handle";
const MIN_WIDTH = 300;
const MAX_WIDTH = 1200;

export class FGSidebarTracker extends FGCombatTracker {
  static DEFAULT_OPTIONS = {
    id: "swade-fg-sidebar",
    classes: ["swade-fg-tracker", "swfg-embedded"],
    window: { frame: false, positioned: false }
  };

  get isEmbedded() {
    return true;
  }

  /** Se inserta dentro de la pestaña de combate en lugar de en el body */
  _insertElement(element) {
    const host = ui.combat?.element;
    if (!host) return super._insertElement(element);
    host.classList.add("swfg-replaced");
    const existing = host.querySelector(`#${element.id}`);
    if (existing && existing !== element) existing.replaceWith(element);
    else host.append(element);
  }

  /** Si el tracker nativo se ha vuelto a dibujar desde cero, vuelve a colocarse dentro */
  ensureMounted() {
    const host = ui.combat?.element;
    if (!host || !this.element) return;
    host.classList.add("swfg-replaced");
    if (!host.contains(this.element)) host.append(this.element);
  }

  _onClose(options) {
    super._onClose?.(options);
    ui.combat?.element?.classList.remove("swfg-replaced");
  }
}

/* ------------------------------------------------------------------ */
/*  Ensanchar la barra lateral                                         */
/* ------------------------------------------------------------------ */

function sidebarElement() {
  return ui.sidebar?.element ?? document.getElementById("sidebar");
}

function isCollapsed() {
  if (typeof ui.sidebar?.expanded === "boolean") return !ui.sidebar.expanded;
  return sidebarElement()?.classList.contains("collapsed") ?? false;
}

function clamp(w) {
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(w)));
}

function applyWidth(width) {
  const el = sidebarElement();
  if (el && width) el.style.setProperty("--sidebar-width", `${clamp(width)}px`);
}

function positionHandle(el, handle) {
  const content = el.querySelector(":scope > #sidebar-content");
  const tabs = el.querySelector(":scope > #sidebar-tabs");
  handle.style.left = `${content ? content.offsetLeft : tabs?.offsetWidth ?? 0}px`;
}

/** ¿Debe estar activa el asa de redimensionado? */
export function resizerWanted() {
  if (!setting("replaceSidebar") || !setting("sidebarResizable")) return false;
  return !OTHER_RESIZERS.some((id) => game.modules.get(id)?.active);
}

export function restoreSidebarWidth() {
  const el = sidebarElement();
  if (!el) return;
  const handle = el.querySelector(`:scope > .${HANDLE_CLASS}`);
  if (handle) positionHandle(el, handle);
  if (!resizerWanted()) return;
  const saved = Number(setting("sidebarWidth"));
  if (saved > 0) applyWidth(saved);
}

export function attachSidebarResizer() {
  const el = sidebarElement();
  if (!el || !resizerWanted()) return;
  if (el.querySelector(`:scope > .${HANDLE_CLASS}`)) return;
  if (getComputedStyle(el).position === "static") el.style.position = "relative";

  const handle = document.createElement("div");
  handle.className = HANDLE_CLASS;
  handle.dataset.tooltip = game.i18n.localize("SWFG.Sidebar.ResizeHint");
  el.append(handle);
  positionHandle(el, handle);
  el.addEventListener("transitionend", (ev) => {
    if (ev.target?.id === "sidebar-content") positionHandle(el, handle);
  });

  let startX = 0;
  let startW = 0;
  let current = 0;
  const onMove = (ev) => {
    // La barra está a la derecha: arrastrar a la izquierda la ensancha
    current = clamp(startW + (startX - ev.clientX));
    applyWidth(current);
  };
  const onEnd = (ev) => {
    handle.releasePointerCapture?.(ev.pointerId);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onEnd);
    handle.removeEventListener("pointercancel", onEnd);
    handle.classList.remove("dragging");
    if (ev.type === "pointerup" && current) game.settings.set(MODULE_ID, "sidebarWidth", current);
  };
  handle.addEventListener("pointerdown", (ev) => {
    if (isCollapsed()) return;
    ev.preventDefault();
    startX = ev.clientX;
    const live = parseFloat(getComputedStyle(el).getPropertyValue("--sidebar-width"));
    startW = Number.isFinite(live) ? live : Number(setting("sidebarWidth")) || MIN_WIDTH;
    current = startW;
    handle.classList.add("dragging");
    handle.setPointerCapture?.(ev.pointerId);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
  });
  // Doble clic: volver al ancho por defecto
  handle.addEventListener("dblclick", () => {
    el.style.removeProperty("--sidebar-width");
    game.settings.set(MODULE_ID, "sidebarWidth", 0);
  });

  restoreSidebarWidth();
}

export function detachSidebarResizer() {
  const el = sidebarElement();
  el?.querySelector(`:scope > .${HANDLE_CLASS}`)?.remove();
  if (!resizerWanted()) el?.style.removeProperty("--sidebar-width");
}
