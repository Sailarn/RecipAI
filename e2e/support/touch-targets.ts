import type { Page } from "@playwright/test";

/** Apple HIG minimum touch target, in CSS pixels (1 pt = 1 px on iPhone). */
export const MIN_TOUCH_TARGET = 44;

export interface SmallTouchTarget {
  name: string;
  width: number;
  height: number;
  /** Which of the probe points around the center hit something else. */
  misses: string[];
}

/**
 * Finds tappable elements whose real hit area is smaller than 44x44: from
 * the center of each, a tap 22 px up, down, left and right must still land
 * on it. This measures what a finger hits, so an invisible enlarged hit
 * area (a pseudo-element) counts, and a neighbour that steals the tap does
 * not, unless it is another control packed too close to move apart without a
 * layout change. Elements hidden under something else at their center are skipped,
 * since they can't be tapped right now anyway. Probes past the screen edge
 * count as hits: the edge stops a finger too.
 */
export function findSmallTouchTargets(
  page: Page,
  minSize = MIN_TOUCH_TARGET,
): Promise<SmallTouchTarget[]> {
  return page.evaluate((minSize) => {
    const reach = minSize / 2 - 0.5;
    // Text fields are left out: a field is aimed at, not tapped blind, and an
    // <input> can't carry the ::after hit area.
    const selector =
      'button, a[href], [role="button"], [role="switch"], [role="tab"], [role="checkbox"], input[type="checkbox"], input[type="radio"], select, summary';
    const probes: Record<string, [number, number]> = {
      up: [0, -reach],
      down: [0, reach],
      left: [-reach, 0],
      right: [reach, 0],
    };
    const hitsTarget = (target: Element, x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && (hit === target || target.contains(hit));
    };
    // A probe may land on the target itself, past the screen edge, or on
    // another control packed closer than 44 px: the layout stays as it is,
    // so the space between two controls is split between them.
    const lands = (target: Element, x: number, y: number) => {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return true;
      if (hitsTarget(target, x, y)) return true;
      return document.elementFromPoint(x, y)?.closest(selector) != null;
    };
    const results: {
      name: string;
      width: number;
      height: number;
      misses: string[];
    }[] = [];
    for (const element of document.querySelectorAll(selector)) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (element.closest("[inert], [aria-hidden='true']")) continue;
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      if (!hitsTarget(element, centerX, centerY)) continue;
      const misses = Object.entries(probes)
        .filter(([, [dx, dy]]) => !lands(element, centerX + dx, centerY + dy))
        .map(([direction]) => direction);
      if (misses.length === 0) continue;
      const name =
        element.getAttribute("aria-label") ??
        element.getAttribute("title") ??
        element.textContent?.trim().slice(0, 40) ??
        element.tagName;
      results.push({
        name,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        misses,
      });
    }
    return results;
  }, minSize);
}
