import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const inTauri = isTauri();
export const windowLabel = inTauri
  ? getCurrentWindow().label
  : new URLSearchParams(window.location.search).get("window") ?? "launcher";

export function currentWindow() {
  return inTauri ? getCurrentWindow() : null;
}