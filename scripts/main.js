import { FGCombatTracker, CardViewer, MODULE_ID } from "./tracker-app.js";
import { THEMES } from "./helpers.js";
import { FGSidebarTracker, attachSidebarResizer, detachSidebarResizer, restoreSidebarWidth } from "./sidebar.js";

let app = null; // ventana
let sidebarApp = null; // integrado en la barra lateral
const getApp = () => (app ??= new FGCombatTracker());
const allApps = () => [app, sidebarApp].filter(Boolean);
const renderAll = () => {
  for (const a of allApps()) if (a.rendered) a.render();
};
const replaceMode = () => game.system.id === "swade" && game.settings.get(MODULE_ID, "replaceSidebar");

/** Monta o desmonta el tracker integrado según el ajuste */
function applyReplaceMode() {
  if (replaceMode()) {
    sidebarApp ??= new FGSidebarTracker();
    if (ui.combat?.element) {
      if (sidebarApp.rendered) sidebarApp.ensureMounted();
      else sidebarApp.render({ force: true });
    }
    attachSidebarResizer();
  } else {
    sidebarApp?.close();
    sidebarApp = null;
    ui.combat?.element?.classList.remove("swfg-replaced");
    detachSidebarResizer();
  }
}

const api = {
  open: () => getApp().render({ force: true }),
  close: () => app?.close(),
  toggle: () => (app?.rendered ? app.close() : getApp().render({ force: true }))
};

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "autoOpen", {
    name: "SWFG.Settings.AutoOpen.Name",
    hint: "SWFG.Settings.AutoOpen.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "npcDetail", {
    name: "SWFG.Settings.NpcDetail.Name",
    hint: "SWFG.Settings.NpcDetail.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      all: "SWFG.Settings.NpcDetail.All",
      status: "SWFG.Settings.NpcDetail.Status",
      none: "SWFG.Settings.NpcDetail.None"
    },
    default: "status",
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "statusList", {
    name: "SWFG.Settings.StatusList.Name",
    hint: "SWFG.Settings.StatusList.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "shaken,stunned,distracted,vulnerable,prone,bound,entangled",
    onChange: () => renderAll()
  });

  const themeChoices = Object.fromEntries(THEMES.map((t) => [t, `SWFG.Theme.${t}`]));
  const rerenderAll = () => {
    renderAll();
    CardViewer.refreshAll();
  };

  game.settings.register(MODULE_ID, "theme", {
    name: "SWFG.Settings.Theme.Name",
    hint: "SWFG.Settings.Theme.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: themeChoices,
    default: "fg",
    onChange: rerenderAll
  });

  game.settings.register(MODULE_ID, "themeClient", {
    name: "SWFG.Settings.ThemeClient.Name",
    hint: "SWFG.Settings.ThemeClient.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { world: "SWFG.Theme.world", ...themeChoices },
    default: "world",
    onChange: rerenderAll
  });

  game.settings.register(MODULE_ID, "favoritesMode", {
    name: "SWFG.Settings.FavoritesMode.Name",
    hint: "SWFG.Settings.FavoritesMode.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      always: "SWFG.Settings.FavoritesMode.Always",
      active: "SWFG.Settings.FavoritesMode.Active",
      expanded: "SWFG.Settings.FavoritesMode.Expanded",
      never: "SWFG.Settings.FavoritesMode.Never"
    },
    default: "always",
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "favoriteTypes", {
    name: "SWFG.Settings.FavoriteTypes.Name",
    hint: "SWFG.Settings.FavoriteTypes.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "all",
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "npcAttackTypes", {
    name: "SWFG.Settings.NpcAttackTypes.Name",
    hint: "SWFG.Settings.NpcAttackTypes.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "weapon",
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "panOnTurn", {
    name: "SWFG.Settings.PanOnTurn.Name",
    hint: "SWFG.Settings.PanOnTurn.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: {
      none: "SWFG.Settings.PanOnTurn.None",
      mine: "SWFG.Settings.PanOnTurn.Mine",
      all: "SWFG.Settings.PanOnTurn.All"
    },
    default: "mine"
  });

  game.settings.register(MODULE_ID, "autoExpand", {
    name: "SWFG.Settings.AutoExpand.Name",
    hint: "SWFG.Settings.AutoExpand.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: (value) => {
      if (value) for (const a of allApps()) a.autoExpandTurn(game.combats.viewed);
    }
  });

  game.settings.register(MODULE_ID, "panSelect", {
    name: "SWFG.Settings.PanSelect.Name",
    hint: "SWFG.Settings.PanSelect.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "rollEngine", {
    name: "SWFG.Settings.RollEngine.Name",
    hint: "SWFG.Settings.RollEngine.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      auto: "SWFG.Settings.RollEngine.Auto",
      br2: "SWFG.Settings.RollEngine.BR2",
      swadetools: "SWFG.Settings.RollEngine.SwadeTools",
      system: "SWFG.Settings.RollEngine.System"
    },
    default: "auto"
  });

  game.settings.register(MODULE_ID, "showGMBennies", {
    name: "SWFG.Settings.GMBennies.Name",
    hint: "SWFG.Settings.GMBennies.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "stAutoRoll", {
    name: "SWFG.Settings.StAutoRoll.Name",
    hint: "SWFG.Settings.StAutoRoll.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "resultTokenThumb", {
    name: "SWFG.Settings.ResultTokenThumb.Name",
    hint: "SWFG.Settings.ResultTokenThumb.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "replaceSidebar", {
    name: "SWFG.Settings.ReplaceSidebar.Name",
    hint: "SWFG.Settings.ReplaceSidebar.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => applyReplaceMode()
  });

  game.settings.register(MODULE_ID, "sidebarHideStatuses", {
    name: "SWFG.Settings.SidebarHideStatuses.Name",
    hint: "SWFG.Settings.SidebarHideStatuses.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => renderAll()
  });

  game.settings.register(MODULE_ID, "sidebarResizable", {
    name: "SWFG.Settings.SidebarResizable.Name",
    hint: "SWFG.Settings.SidebarResizable.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      detachSidebarResizer();
      if (replaceMode()) attachSidebarResizer();
    }
  });

  game.settings.register(MODULE_ID, "sidebarWidth", {
    scope: "client",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(MODULE_ID, "cardViewerSize", {
    scope: "client",
    config: false,
    type: Object,
    default: { width: 360, height: 640 }
  });

  game.keybindings.register(MODULE_ID, "toggle", {
    name: "SWFG.Keybinding.Toggle",
    editable: [{ key: "KeyC", modifiers: ["Alt"] }],
    onDown: () => {
      api.toggle();
      return true;
    }
  });

  // Mayús + flechas: pasar al siguiente / anterior combatiente (DJ, o el dueño del turno para avanzar)
  const precedence = CONST.KEYBINDING_PRECEDENCE?.PRIORITY;
  game.keybindings.register(MODULE_ID, "nextTurn", {
    name: "SWFG.Keybinding.NextTurn",
    editable: [{ key: "ArrowRight", modifiers: ["Shift"] }],
    precedence,
    onDown: () => changeTurn(+1)
  });
  game.keybindings.register(MODULE_ID, "previousTurn", {
    name: "SWFG.Keybinding.PreviousTurn",
    editable: [{ key: "ArrowLeft", modifiers: ["Shift"] }],
    precedence,
    onDown: () => changeTurn(-1)
  });

  game.modules.get(MODULE_ID).api = api;
});

Hooks.once("ready", () => {
  if (game.system.id !== "swade") {
    ui.notifications.warn(game.i18n.localize("SWFG.Notify.WrongSystem"));
    return;
  }
  applyReplaceMode();
  if (game.settings.get(MODULE_ID, "autoOpen") && game.combats.viewed?.started) showTracker();
});

/** Cambia de turno desde el teclado. Devuelve true si se ha usado la tecla (para que no mueva fichas) */
function changeTurn(direction) {
  if (game.system.id !== "swade") return false;
  const combat = game.combats.viewed;
  if (!combat?.started) return false;
  if (direction > 0) {
    if (!game.user.isGM && !combat.combatant?.isOwner) return false;
    combat.nextTurn();
  } else {
    if (!game.user.isGM) return false;
    combat.previousTurn();
  }
  return true;
}

/** Abre el tracker: en la barra lateral si la sustituye, si no en ventana */
function showTracker() {
  if (replaceMode()) {
    ui.sidebar?.expand?.();
    ui.combat?.activate?.();
    return;
  }
  api.open();
}

/*
 * Clic derecho en el botón de combate de la barra lateral: Foundry abre su tracker en ventana.
 * En modo sustitución se abre el nuestro. Se escucha en fase de captura (antes que Foundry).
 */
document.addEventListener(
  "contextmenu",
  (ev) => {
    if (!game.ready || !replaceMode()) return;
    const tabButton = ev.target.closest?.('#sidebar-tabs [data-tab="combat"], #sidebar [role="tab"][data-tab="combat"]');
    if (!tabButton) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    api.open();
  },
  true
);

/* Por si el tracker nativo se abre en ventana por otro camino: cerrarlo y abrir el nuestro */
Hooks.on("renderCombatTracker", (tracker) => {
  // ui.combat es el de la barra lateral; cualquier otra instancia es la ventana emergente
  if (!replaceMode() || !ui.combat || tracker === ui.combat) return;
  tracker.close?.({ animate: false });
  api.open();
});

/* La barra lateral se vuelve a dibujar al cambiar de pestaña o al plegarse: mantener el asa y el ancho */
Hooks.on("renderSidebar", () => {
  if (!replaceMode()) return;
  attachSidebarResizer();
  restoreSidebarWidth();
});
Hooks.on("collapseSidebar", () => {
  if (replaceMode()) restoreSidebarWidth();
});

/* Re-render cuando cambie cualquier cosa que se ve en la ventana */
const rerender = foundry.utils.debounce(() => {
  renderAll();
  CardViewer.refreshAll();
}, 50);

for (const hook of [
  "createCombat",
  "deleteCombat",
  "updateCombat",
  "createCombatant",
  "updateCombatant",
  "deleteCombatant",
  "createCombatantGroup",
  "updateCombatantGroup",
  "deleteCombatantGroup",
  "createItem",
  "updateItem",
  "deleteItem",
  "updateActor",
  "updateToken",
  "createActiveEffect",
  "updateActiveEffect",
  "deleteActiveEffect",
  "targetToken",
  "updateUser"
]) {
  Hooks.on(hook, () => rerender());
}

/* Abrir automáticamente al empezar un combate */
Hooks.on("updateCombat", (combat, changed) => {
  if (game.system.id !== "swade") return;
  if (!game.settings.get(MODULE_ID, "autoOpen")) return;
  if (!("round" in changed) || !combat.started) return;
  if (combat !== game.combats.viewed) return;
  if (!replaceMode() && app?.rendered) return;
  showTracker();
});

/* Soltar un ataque del tracker sobre un token del mapa */
Hooks.on("dropCanvasData", (canvasRef, data) => {
  if (data?.type !== "swfg-attack" && data?.type !== "swfg-apply") return;
  const source = allApps().find((a) => a.id === data.source) ?? sidebarApp ?? getApp();
  source.handleCanvasDrop(data);
  return false;
});

/* SWADE Tools: recoger sus tiradas de objetos (ataque y daño) de los combatientes */
Hooks.on("createChatMessage", (message) => {
  if (!game.modules.get("swade-tools")?.active) return;
  let any = false;
  for (const a of allApps()) any = a.recordSwadeToolsMessage(message) || any;
  if (any) refreshSoon();
});

/* SWADE Tools añade sus botones al dibujar el mensaje (y de forma asíncrona): refrescar después */
const refreshSoon = () => {
  setTimeout(rerender, 350);
  setTimeout(rerender, 1200);
};
Hooks.on("renderChatMessageHTML", (message) => {
  if (allApps().some((a) => a.rendered && a.tracksMessage(message.id))) refreshSoon();
});

/* Refrescar los botones de resultado cuando BR2 actualiza su tarjeta */
for (const hook of ["updateChatMessage", "deleteChatMessage"]) {
  Hooks.on(hook, (message) => {
    if (allApps().some((a) => a.rendered && a.tracksMessage(message.id))) rerender();
  });
}

/* Al empezar el turno de un combatiente se limpian los resultados de su turno anterior */
Hooks.on("updateCombat", (combat, changed) => {
  if (!("turn" in changed) && !("round" in changed)) return;
  if (combat.started) for (const a of allApps()) a.clearRolls(combat.combatant?.id);
});

/* Desplegar automáticamente al combatiente que actúa (y replegar al anterior) */
Hooks.on("updateCombat", (combat, changed) => {
  if (game.system.id !== "swade") return;
  if (!("turn" in changed) && !("round" in changed) && !("started" in changed)) return;
  if (!game.settings.get(MODULE_ID, "autoExpand")) return;
  if (combat !== game.combats.viewed) return;
  getApp();
  for (const a of allApps()) a.autoExpandTurn(combat);
});

/* Centrar la vista en el combatiente que tiene el turno */
Hooks.on("updateCombat", (combat, changed, options, userId) => {
  if (game.system.id !== "swade") return;
  if (!("turn" in changed) && !("round" in changed)) return;
  const mode = game.settings.get(MODULE_ID, "panOnTurn"); // none | mine | all
  if (mode === "none") return;
  if (mode === "mine" && userId !== game.user.id) return;
  if (!combat.started || combat !== game.combats.viewed) return;
  const token = combat.combatant?.token?.object;
  if (!token || token.scene !== canvas.scene) return;
  if (!game.user.isGM && (!token.isVisible || combat.combatant.hidden)) return;
  if (game.settings.get(MODULE_ID, "panSelect") && token.isOwner) token.control({ releaseOthers: true });
  canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 400 });
});

/* Botón para abrir la ventana desde la pestaña de combate de la barra lateral */
Hooks.on("renderCombatTracker", (tracker, html) => {
  const root = html instanceof HTMLElement ? html : html?.[0];
  // Modo sustitución: el tracker integrado vive dentro de la pestaña de combate de la barra lateral
  if (tracker === ui.combat && replaceMode()) {
    if (sidebarApp?.rendered) sidebarApp.ensureMounted();
    else applyReplaceMode();
  }
  if (!root || root.querySelector(".swfg-open")) return;
  const header = root.querySelector(".combat-tracker-header, header");
  if (!header) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "swfg-open";
  btn.innerHTML = `<i class="fa-solid fa-swords"></i> ${game.i18n.localize("SWFG.Open")}`;
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    api.toggle();
  });
  header.append(btn);
});
