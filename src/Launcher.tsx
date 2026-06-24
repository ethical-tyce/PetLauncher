import { useCallback, useEffect, useMemo, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { ACTIVITY_PRESETS, FOCUS_SESSION_MS, getPet, normalizeConfig, readConfig, writeConfig, type ActivityPreset, type PetConfig, type PetState } from "./pets";
import { currentWindow, inTauri } from "./runtime";
import { Sprite } from "./Sprite";

const appWindow = currentWindow();
const PREVIEW_STATES: Array<{ state: PetState; label: string }> = [
  { state: "idle", label: "Idle" },
  { state: "jumping", label: "Jump" },
  { state: "running-right", label: "Follow" },
  { state: "running", label: "Study" },
  { state: "review", label: "Review" },
];

function MinusIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>;
}

function CloseIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" /></svg>;
}

function StudyIcon() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13v8h-13zM2 16h16M7 16l.7-2.5h4.6L13 16" /></svg>;
}

function formatRemaining(duration: number) {
  const totalSeconds = Math.max(0, Math.ceil(duration / 1_000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function Launcher() {
  const [config, setConfig] = useState(readConfig);
  const [previewState, setPreviewState] = useState<PetState>("idle");
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(Date.now());
  const activePet = useMemo(() => getPet(config.petId), [config.petId]);
  const preset = ACTIVITY_PRESETS[config.activityPreset];
  const focusSessionUntil = config.focusSessionUntil ?? 0;
  const focusActive = focusSessionUntil > now;
  const focusRemaining = focusActive ? formatRemaining(focusSessionUntil - now) : "25:00";

  const update = useCallback((patch: Partial<PetConfig> | ((current: PetConfig) => Partial<PetConfig>)) => {
    setConfig((current) => {
      const next = normalizeConfig({
        ...current,
        ...(typeof patch === "function" ? patch(current) : patch),
        petId: "codex-original",
      });
      writeConfig(next);
      if (inTauri) void emit("pet-config-changed", next);
      return next;
    });
  }, []);

  const startFocusSession = useCallback(() => {
    update({ doNotDistract: false, focusSessionUntil: Date.now() + FOCUS_SESSION_MS });
  }, [update]);

  const endFocusSession = useCallback(() => {
    update({ focusSessionUntil: null });
  }, [update]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    isEnabled()
      .then((launchAtStartup) => update({ launchAtStartup }))
      .catch(() => undefined);

    if (!inTauri) return;
    const configListener = listen<PetConfig>("pet-config-changed", ({ payload }) => setConfig(normalizeConfig(payload)));
    const focusListener = listen("pet-focus-session-start", startFocusSession);
    const dndListener = listen("pet-toggle-dnd", () => update((current) => ({ doNotDistract: !current.doNotDistract, focusSessionUntil: null })));
    return () => {
      void configListener.then((dispose) => dispose());
      void focusListener.then((dispose) => dispose());
      void dndListener.then((dispose) => dispose());
    };
  }, [startFocusSession, update]);

  async function toggleAutostart(checked: boolean) {
    try {
      if (checked) await enable();
      else await disable();
      update({ launchAtStartup: checked });
    } catch {
      update({ launchAtStartup: false });
    }
  }

  function makePetWork() {
    setWorking(true);
    setPreviewState("running");
    if (inTauri) void emit("pet-work-now");
    window.setTimeout(() => {
      setWorking(false);
      setPreviewState("idle");
    }, 4_000);
  }

  return (
    <main className="launcher-shell">
      <header className="titlebar" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
          <span className="brand-mark" aria-hidden="true">C</span>
          <div data-tauri-drag-region><strong>Codex Pet</strong><span>Desktop companion</span></div>
        </div>
        <div className="titlebar-meta" data-tauri-drag-region>
          <span className="desktop-status"><i />{focusActive ? "Focus running" : config.doNotDistract ? "Do not distract" : "On your desktop"}</span>
          <div className="window-actions">
            <button aria-label="Minimize" onClick={() => appWindow?.minimize()}><MinusIcon /></button>
            <button aria-label="Hide launcher" onClick={() => appWindow?.hide()}><CloseIcon /></button>
          </div>
        </div>
      </header>

      <section className="launcher-grid">
        <section className="preview-panel" aria-label="Live Codex pet preview">
          <header className="preview-head">
            <div className="pet-identity"><span>Codex Original</span><strong>{focusActive ? "Focus" : working ? "Studying" : PREVIEW_STATES.find(({ state }) => state === previewState)?.label}</strong></div>
            <span className="stage-index">01 / 01</span>
          </header>

          <div className="pet-stage">
            <div className="stage-axis" aria-hidden="true" />
            <div className="stage-floor" aria-hidden="true" />
            <Sprite pet={activePet} state={focusActive || working ? "running" : previewState} className="preview-sprite" label={`${activePet.name} preview animation`} />
            <span className="stage-note">Live preview</span>
          </div>

          <div className="frame-strip" aria-label="Animation previews">
            {PREVIEW_STATES.map(({ state, label }) => (
              <button key={state} className={previewState === state ? "active" : ""} onClick={() => setPreviewState(state)} aria-pressed={previewState === state}>
                <Sprite pet={activePet} state={state} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </section>

        <aside className="settings-panel" aria-label="Pet settings">
          <div className="settings-heading"><span>Controls</span><h1>Pet settings</h1><p>Keep Codex nearby without getting in your way.</p></div>

          <section className={`focus-card${focusActive ? " active" : ""}`}>
            <span>{focusActive ? "Focus session" : "Quiet focus"}</span>
            <strong>{focusRemaining}</strong>
            <p>{focusActive ? "Codex studies quietly until the timer ends." : "Start a 25 minute study session. Chasing and random reactions pause."}</p>
            <button onClick={focusActive ? endFocusSession : startFocusSession}>{focusActive ? "End focus" : "Start 25 min"}</button>
          </section>

          <label className="setting-block size-setting">
            <span>Pet size <output>{Math.round(config.scale * 100)}%</output></span>
            <input type="range" min="0.3" max="1.6" step="0.05" value={config.scale} onChange={(event) => update({ scale: Number(event.target.value) })} />
          </label>

          <label className="setting-block">
            <span>Activity preset <output>{preset.label}</output></span>
            <select value={config.activityPreset} onChange={(event) => update({ activityPreset: event.target.value as ActivityPreset })} disabled={config.doNotDistract || focusActive}>
              <option value="calm">Calm</option><option value="balanced">Balanced</option><option value="playful">Playful</option><option value="focus">Focus</option>
            </select>
            <small>{preset.description}</small>
          </label>

          <div className="toggle-list">
            <label><span><strong>Do not distract</strong><small>No chasing, clicking, or random reactions</small></span><input type="checkbox" checked={config.doNotDistract} onChange={(event) => update({ doNotDistract: event.target.checked, focusSessionUntil: null })} /></label>
            <label><span><strong>Always on top</strong><small>Stay above other windows</small></span><input type="checkbox" checked={config.alwaysOnTop} onChange={(event) => update({ alwaysOnTop: event.target.checked })} /></label>
            <label><span><strong>Launch at startup</strong><small>Start quietly with Windows</small></span><input type="checkbox" checked={config.launchAtStartup} onChange={(event) => void toggleAutostart(event.target.checked)} /></label>
          </div>

          <div className="tip-box"><strong>Quiet behavior</strong><p>Presets tune chasing, idle speed, study breaks, jumps, and microreactions. Focus and Do Not Disturb still stay quiet.</p></div>

          <div className="launcher-actions">
            <button className="work-button" onClick={makePetWork} disabled={working || focusActive}><StudyIcon /><span>{working ? "Sent to study" : "Study now"}</span></button>
            <button className="hide-button" onClick={() => appWindow?.hide()}>Done</button>
          </div>
        </aside>
      </section>
    </main>
  );
}