import { useSyncExternalStore } from "react";

/** The one switch point between the phone and desktop layouts. styles/phone.css and styles/desktop.css break at the same width. */
export const DESKTOP = "(min-width: 900px)";
const media = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(DESKTOP) : null);
const subscribe = (changed: () => void) => {
  const m = media();
  m?.addEventListener?.("change", changed);
  return () => m?.removeEventListener?.("change", changed);
};
export default function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => !!media()?.matches, () => false);
}
