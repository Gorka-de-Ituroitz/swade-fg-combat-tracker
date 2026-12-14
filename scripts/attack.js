import { MODULE_ID } from "./helpers.js";
import { br2Api } from "./rolls.js";

/**
 * Ataques arrastrados y resultados de Better Rolls 2 en la fila del favorito.
 *
 * - setSingleTarget(): marca un token como único objetivo del usuario (v13 y v14).
 * - tokenAtPoint(): token del lienzo bajo unas coordenadas (para soltar sobre el mapa).
 * - parseBR2Result(): lee del mensaje de chat de BR2 lo necesario para dibujar los botones
 *   "Aplicar daño" y "Repetir con Benny" (formatos de BR2 v4.38 y v5).
 * - clickInChat(): pulsa el botón real del mensaje en el chat, para que BR2 haga exactamente
 *   lo mismo que si se pulsara allí.
 */

/** Marca el token como único objetivo del usuario actual */
export function setSingleTarget(token) {
  if (!token) return;
  if (typeof token.setTarget === "function") {
    token.setTarget(true, { user: game.user, releaseOthers: true, groupSelection: false });
    return;
  }
  // Alternativa por si cambia la API de Token
  game.user.updateTokenTargets?.([token.id]);
}

/** Token visible más alto bajo el punto (coordenadas del lienzo) */
export function tokenAtPoint(x, y) {
  const tokens = canvas.tokens?.placeables ?? [];
  const hits = tokens.filter((t) => {
    if (!t.visible && !game.user.isGM) return false;
    const b = t.bounds ?? new PIXI.Rectangle(t.x, t.y, t.w, t.h);
    return b.contains(x, y);
  });
  if (!hits.length) return null;
  // El que se dibuja encima (orden de elevación / sort)
  hits.sort((a, b) => (a.document.elevation ?? 0) - (b.document.elevation ?? 0) || (a.document.sort ?? 0) - (b.document.sort ?? 0));
  return hits.at(-1);
}

function text(el) {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Datos del resultado de una tirada de BR2 a partir del contenido del mensaje.
 * @returns {{traitBenny:boolean, damage:Array<{index:number,label:string,text:string,target:string,damage:string,heavy:string,canApply:boolean,canBenny:boolean}>}|null}
 */
export function parseBR2Result(message) {
  if (!message?.content) return null;
  let doc;
  try {
    doc = new DOMParser().parseFromString(message.content, "text/html");
  } catch {
    return null;
  }

  const traitBenny = !!doc.querySelector(".brsw-roll-button.roll-bennie-button:not([disabled])");

  // Resultado de la tirada de ataque: un valor por dado (con cadencia de fuego, varios);
  // el dado descartado de un Comodín (brsw-discarded-roll) no se muestra
  const attack = [...doc.querySelectorAll(".brsw-roll-values .brsw-roll-value")]
    .map((v) => {
      const span = v.querySelector("span");
      if (!span || span.classList.contains("brsw-discarded-roll")) return null;
      const icon = v.querySelector(".brsw-roll-value-result-icon");
      return {
        total: text(span),
        tooltip: span.getAttribute("title") || "",
        failed: span.classList.contains("brsw-red-text"),
        icon: (icon?.className || "").replace("brsw-roll-value-result-icon", "").trim()
      };
    })
    .filter((v) => v?.total);

  // v5: .brsw-damage-roll-row · v4.38: .brsw-roll-row con .brsw-damage-roll dentro
  const rows = [...doc.querySelectorAll(".brsw-damage-roll-row, .brsw-roll-row")].filter((r) =>
    r.querySelector(".brsw-damage-roll-damage, .brsw-damage-roll, .brsw-damage-bennie-button, .brsw-apply-damage")
  );

  const damage = rows.map((row, index) => {
    const apply = row.querySelector(".brsw-apply-damage");
    const benny = row.querySelector(".brsw-damage-bennie-button");
    const label = text(row.querySelector(".brsw-damage-roll-target, .brsw-collapse-button")).replace(/\s*:\s*$/, "");
    const dmgText =
      row.querySelector(".brsw-damage-roll-damage [data-text]")?.dataset.text ||
      [...row.querySelectorAll(".brsw-damage-roll")].map(text).filter(Boolean).join(" / ");
    const target = apply?.dataset.target || apply?.dataset.token || "";
    const dmg = apply?.dataset.damage ?? "";
    // Mismo cálculo que BR2 (calculate_damage_results): >0 y <4 Aturdido; 4-7 una herida; 8+ una por cada 4
    const value = Number(dmg) || 0;
    const wounds = value >= 4 ? Math.floor(value / 4) : 0;
    const severity = value <= 0 ? null : wounds === 0 ? "shaken" : wounds === 1 ? "wound" : "wounds";
    const tokenDoc = target ? canvas?.scene?.tokens?.get(target) ?? game.scenes?.viewed?.tokens?.get(target) : null;
    const targetName = tokenDoc?.name || label;
    let applyTooltip = "";
    if (severity === "shaken") applyTooltip = game.i18n.localize("SWFG.Result.ApplyShaken");
    else if (severity === "wound") applyTooltip = game.i18n.localize("SWFG.Result.ApplyWound");
    else if (severity) applyTooltip = game.i18n.format("SWFG.Result.ApplyWounds", { n: wounds });
    return {
      severity,
      wounds,
      targetName,
      targetImg: tokenDoc?.texture?.src ?? null,
      targetTooltip: game.i18n.format("SWFG.Result.Target", { name: targetName }),
      applyTooltip,
      index,
      label,
      text: dmgText,
      target,
      damage: dmg,
      heavy: apply?.dataset.heavyDamage ?? "false",
      canApply: game.user.isGM && !!apply && !!target && Number(dmg) !== 0,
      canBenny: !!benny && !benny.hasAttribute("disabled")
    };
  });

  // ¿Ha acertado? El icono de cada dado de BR2: fa-check-double = aumento, fa-check = éxito
  let outcome = null;
  for (const a of attack) {
    if (/\bfa-check-double\b/.test(a.icon)) outcome = "raise";
    else if (/\bfa-check\b/.test(a.icon) && outcome !== "raise") outcome = "success";
  }
  // Botón de tirar daño (normal o con aumento según el ataque) mientras aún no se haya tirado
  let rollDamage = null;
  if (outcome && !damage.length) {
    const sel = outcome === "raise" ? "#roll-raise-damage" : "#roll-damage";
    if (doc.querySelector(sel)) {
      rollDamage = {
        sel,
        raise: outcome === "raise",
        tooltip: game.i18n.localize(outcome === "raise" ? "SWFG.Result.RollDamageRaiseAll" : "SWFG.Result.RollDamageAll")
      };
    }
  }

  if (!traitBenny && !damage.length && !attack.length) return null;
  return { traitBenny, damage, attack, outcome, rollDamage };
}

/** Espera a que el mensaje se dibuje en el chat y pulsa un botón suyo */
export async function clickWhenRendered(messageId, selector, { timeout = 4000, index = 0 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (clickInChat(messageId, selector, index)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** Nombre de un token de la escena */
export function tokenName(tokenId) {
  const doc = tokenId ? canvas?.scene?.tokens?.get(tokenId) ?? game.scenes?.viewed?.tokens?.get(tokenId) : null;
  return doc?.name ?? "";
}

/**
 * SWADE Tools: aplica el daño de su mensaje a otro token. Su botón lee el objetivo
 * (data-swadetools-targetid) en el momento del clic, así que se cambia y se pulsa.
 * @returns {string|null} id del objetivo original, o null si no se pudo
 */
export function applySTDamageTo(messageId, index, tokenId) {
  const msg = liveMessageElement(messageId);
  const link = msg?.querySelectorAll("a.swadetools-applydamage")[index];
  if (!link) return null;
  const original = link.getAttribute("data-swadetools-targetid");
  link.setAttribute("data-swadetools-targetid", tokenId);
  link.click();
  link.setAttribute("data-swadetools-targetid", original); // el botón ya queda desactivado por SWADE Tools
  return original;
}

/** Pulsa el botón del mensaje en el chat (el del registro de chat de la barra lateral si existe) */
export function clickInChat(messageId, selector, index = 0) {
  const roots = [ui.chat?.element, document.getElementById("chat"), document];
  for (const root of roots) {
    if (!root?.querySelectorAll) continue;
    const msg = root.querySelector(`[data-message-id="${messageId}"]`);
    if (!msg) continue;
    const button = msg.querySelectorAll(selector)[index];
    if (button) {
      button.click();
      return true;
    }
  }
  return false;
}

/** Aplica el daño con la función de BR2 (la misma que usa su botón de la tarjeta) */
export async function applyDamage(entry, actor, item) {
  const br = br2Api();
  if (!br?.createDamageCard) return;
  try {
    return await br.createDamageCard(entry.target, entry.damage, `${actor.name} - ${item.name}`, entry.heavy);
  } catch (err) {
    console.error(`${MODULE_ID} | No se pudo aplicar el daño con Better Rolls 2`, err);
  }
}

/* ==================================================================== */
/*  SWADE Tools                                                          */
/* ==================================================================== */

/**
 * Elemento del mensaje ya dibujado en el chat. SWADE Tools añade sus botones al dibujarlo
 * (hook renderChatMessageHTML), no al contenido guardado, así que hay que leer el chat en vivo.
 */
export function liveMessageElement(messageId) {
  const roots = [ui.chat?.element, document.getElementById("chat"), document];
  for (const root of roots) {
    const el = root?.querySelector?.(`[data-message-id="${messageId}"]`);
    if (el) return el;
  }
  return null;
}

/** Info del mensaje de SWADE Tools: { itemId, actorId, rolltype } o null si no es suyo */
export function swadeToolsInfo(message) {
  const f = message?.flags?.["swade-tools"];
  if (!f?.itemroll) return null;
  return { itemId: f.itemroll, actorId: f.useactor ?? message.speaker?.actor, rolltype: f.rolltype };
}

function tokenInfo(tokenId, fallbackName) {
  const doc = tokenId ? canvas?.scene?.tokens?.get(tokenId) ?? game.scenes?.viewed?.tokens?.get(tokenId) : null;
  const name = doc?.name || fallbackName || "";
  return { name, img: doc?.texture?.src ?? null, tooltip: game.i18n.format("SWFG.Result.Target", { name }) };
}

function severityOf(raise) {
  if (raise === null || raise === undefined || Number.isNaN(raise) || raise < 0) return null;
  if (raise === 0) return "shaken";
  return raise === 1 ? "wound" : "wounds";
}

function applyTooltipOf(severity, wounds) {
  if (severity === "shaken") return game.i18n.localize("SWFG.Result.ApplyShaken");
  if (severity === "wound") return game.i18n.localize("SWFG.Result.ApplyWound");
  if (severity) return game.i18n.format("SWFG.Result.ApplyWounds", { n: wounds });
  return "";
}

/**
 * Botones de las últimas tiradas de SWADE Tools de un objeto (ataque y daño).
 * Cada botón lleva { msg, sel, idx }: el mensaje, el selector y la posición del botón real del chat.
 */
export function parseSTResult(attackId, damageId) {
  const result = { st: true, traitBenny: null, rollDamage: [], damage: [], damageBenny: null };

  const atk = attackId ? liveMessageElement(attackId) : null;
  if (atk) {
    // Total del ataque: el que muestra la tarjeta (SWADE Tools lo reescribe con sus modificadores);
    // con cadencia de fuego, cada dado tiene su total en su bloque .swadetools-rof-wrap
    const rof = !!atk.querySelector(".swadetools-rof-wrap");
    const shown = text(atk.querySelector(".message-content .dice-total") ?? atk.querySelector(".dice-total"));
    const attackMsg = game.messages.get(attackId);
    const total = !rof ? shown || (Number.isFinite(attackMsg?.rolls?.[0]?.total) ? String(attackMsg.rolls[0].total) : "") : "";
    result.attackTotal = total;
    result.critFail = !!atk.querySelector(".swadetools-criticalfailure");
    if (atk.querySelector(".swadetools-bennyrerroll")) result.traitBenny = { msg: attackId, sel: ".swadetools-bennyrerroll", idx: 0 };
    [...atk.querySelectorAll("a.swadetools-rolldamage")].forEach((a, idx) => {
      const raise = Number(a.dataset.swadetoolsRaise) || 0;
      const name = text(a.closest(".swadetools-targetwrap")?.querySelector(".swadetools-targetname")).split(":")[0];
      const t = tokenInfo(a.dataset.swadetoolsTargetid, name);
      const rofTotal = text(a.closest(".swadetools-rof-wrap")?.querySelector(".swadetools-rof-totalwrap"));
      result.rollDamage.push({
        total: rofTotal || result.attackTotal,
        msg: attackId,
        sel: "a.swadetools-rolldamage",
        idx,
        raise: raise > 0,
        label: t.name,
        targetImg: t.img,
        targetTooltip: t.tooltip,
        tooltip: game.i18n.format(raise > 0 ? "SWFG.Result.RollDamageRaise" : "SWFG.Result.RollDamage", { name: t.name })
      });
    });
  }

  const dmg = damageId ? liveMessageElement(damageId) : null;
  if (dmg) {
    const message = game.messages.get(damageId);
    const total = message?.rolls?.[0]?.total;
    if (dmg.querySelector(".swadetools-bennyrerroll")) result.damageBenny = { msg: damageId, sel: ".swadetools-bennyrerroll", idx: 0 };
    const applyLinks = [...dmg.querySelectorAll("a.swadetools-applydamage")];
    const soakLinks = [...dmg.querySelectorAll("a.swadetools-soakdamage")];
    for (const [idx, a] of applyLinks.entries()) {
      const raise = Number(a.dataset.swadetoolsRaise);
      const severity = severityOf(raise);
      const wounds = raise > 0 ? raise : 0;
      const wrap = a.closest(".swadetools-targetwrap");
      const name = text(wrap?.querySelector(".swadetools-targetname")).split(":")[0];
      const t = tokenInfo(a.dataset.swadetoolsTargetid, name);
      const soak = wrap?.querySelector("a.swadetools-soakdamage");
      result.damage.push({
        index: idx,
        label: t.name,
        text: Number.isFinite(total) ? String(total) : "",
        severity,
        wounds,
        targetImg: t.img,
        targetTooltip: t.tooltip,
        applyTooltip: applyTooltipOf(severity, wounds),
        canApply: !!severity && game.user.isGM,
        apply: { msg: damageId, sel: "a.swadetools-applydamage", idx },
        soak: soak ? { msg: damageId, sel: "a.swadetools-soakdamage", idx: soakLinks.indexOf(soak) } : null
      });
    }
  }

  // Sin impactos: se muestra el total del ataque solo (fallo), si lo hay
  result.missTotal = !result.rollDamage.length ? result.attackTotal || "" : "";
  // Los objetivos acertados se muestran siempre (resultado del ataque); el botón de tirar daño,
  // solo hasta que se tire el daño
  result.attackTargets = result.rollDamage;
  result.showRollDamage = !result.damage.length;
  if (!result.traitBenny && !result.rollDamage.length && !result.damage.length && !result.damageBenny && !result.missTotal) return null;
  return result;
}
