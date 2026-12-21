"use client";

import { useSyncExternalStore } from "react";

// Light / dark theme. The choice lives on <html data-theme>, set before first paint by
// THEME_SCRIPT (so there is no flash), and is remembered in localStorage once the
// visitor picks one. Until then the site follows the device's setting.
export type Theme = "light" | "dark";

const KEY = "thr-theme";
export const THEME_COLOR: Record<Theme, string> = { light: "#f4f2ee", dark: "#121110" };

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${KEY}');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}})();`;

const listeners = new Set<() => void>();

export function getTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function stored(): Theme | null {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : null;
  } catch {
    return null;
  }
}

function apply(t: Theme) {
  document.documentElement.dataset.theme = t;
  for (const m of Array.from(document.querySelectorAll('meta[name="theme-color"]'))) m.setAttribute("content", THEME_COLOR[t]);
  listeners.forEach((fn) => fn());
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: the choice lasts for this page view */
  }
  apply(t);
}

let mediaBound = false;
function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!mediaBound && typeof window !== "undefined" && window.matchMedia) {
    mediaBound = true;
    // Follow the device setting until the visitor makes their own choice.
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
      if (!stored()) apply(e.matches ? "dark" : "light");
    });
  }
  return () => {
    listeners.delete(fn);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme, () => "light");
}
