import { useEffect } from "react";
import { Launcher } from "./Launcher";
import { PetWindow } from "./PetWindow";
import { windowLabel } from "./runtime";

const BLOCKED_CTRL_KEYS = new Set(["r", "u", "+", "-", "=", "0"]);
const BLOCKED_DEVTOOLS_KEYS = new Set(["i", "j", "c", "k"]);

export function App() {
  useEffect(() => {
    const blockContextMenu = (event: MouseEvent) => event.preventDefault();
    const blockBrowserShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const blocked = event.key === "F12"
        || event.key === "F5"
        || (event.ctrlKey && BLOCKED_CTRL_KEYS.has(key))
        || (event.ctrlKey && event.shiftKey && BLOCKED_DEVTOOLS_KEYS.has(key));
      if (!blocked) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("contextmenu", blockContextMenu);
    window.addEventListener("keydown", blockBrowserShortcuts, true);
    return () => {
      window.removeEventListener("contextmenu", blockContextMenu);
      window.removeEventListener("keydown", blockBrowserShortcuts, true);
    };
  }, []);

  return windowLabel === "pet" ? <PetWindow /> : <Launcher />;
}