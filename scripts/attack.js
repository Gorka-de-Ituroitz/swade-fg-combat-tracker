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

  if (!traitBenny && !damage.length) return null;
  return { traitBenny, damage };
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
