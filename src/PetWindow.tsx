import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { LogicalSize, PhysicalPosition } from "@tauri-apps/api/dpi";
import { emit, listen } from "@tauri-apps/api/event";
import { cursorPosition } from "@tauri-apps/api/window";
import { ACTIVITY_PRESETS, FOCUS_SESSION_MS, getPet, normalizeConfig, readConfig, writeConfig, type PetConfig, type PetState } from "./pets";
import { currentWindow, inTauri } from "./runtime";
import { Sprite } from "./Sprite";

const petWindow = currentWindow();
const BASE_WIDTH = 240;
const BASE_HEIGHT = 274;
const FOLLOW_DURATION = 1_800;
const FOLLOW_MAX_STEP = 3.2;
const FOLLOW_BREAK_DISTANCE = 180;
const CURSOR_APPROACH_DISTANCE = 145;
const JUMP_DURATION = 5 * 125;
const MICRO_REACTIONS: PetState[] = ["waving", "waiting", "review"];
const raisePetWindow = () => inTauri ? invoke("raise_pet_window").catch(() => undefined) : Promise.resolve();
const wait = (duration: number) => new Promise<void>((resolve) => window.setTimeout(resolve, duration));
const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

export function PetWindow() {
  const [config, setConfig] = useState(readConfig);
  const [state, setState] = useState<PetState>("jumping");
  const [searchAlert, setSearchAlert] = useState<{ key: number; fading: boolean } | null>(null);
  const searchAlertTimeout = useRef(0);
  const baseState = useRef<PetState>("jumping");
  const behaviorId = useRef(0);
  const busy = useRef(false);
  const cursorOverride = useRef(false);
  const quietMode = useRef(false);
  const cursorArmed = useRef(true);
  const studying = useRef(false);
  const attentionRequested = useRef(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const suppressClickUntil = useRef(0);
  const pet = useMemo(() => getPet(config.petId), [config.petId]);
  const behavior = ACTIVITY_PRESETS[config.activityPreset];
  const isStudyingVisual = state === "running";
  const isIdleVisual = state === "idle";

  const applyConfigPatch = useCallback((patch: Partial<PetConfig> | ((current: PetConfig) => Partial<PetConfig>)) => {
    setConfig((current) => {
      const next = normalizeConfig({
        ...current,
        ...(typeof patch === "function" ? patch(current) : patch),
      });
      writeConfig(next);
      if (inTauri) void emit("pet-config-changed", next);
      return next;
    });
  }, []);

  const showState = useCallback((next: PetState) => {
    baseState.current = next;
    if (!cursorOverride.current) setState(next);
  }, []);

  const showSearchAlert = useCallback(() => {
    window.clearTimeout(searchAlertTimeout.current);
    setSearchAlert((alert) => ({ key: (alert?.key ?? 0) + 1, fading: false }));
  }, []);

  const fadeSearchAlert = useCallback(() => {
    window.clearTimeout(searchAlertTimeout.current);
    setSearchAlert((alert) => alert ? { ...alert, fading: true } : null);
    searchAlertTimeout.current = window.setTimeout(() => setSearchAlert(null), 600);
  }, []);

  useEffect(() => () => window.clearTimeout(searchAlertTimeout.current), []);

  const jump = useCallback(async (count: number, id: number) => {
    if (behaviorId.current !== id) return;
    showState("jumping");
    await wait(JUMP_DURATION * count);
  }, [showState]);

  const runActivity = useCallback(async (forceStudy = false) => {
    if (busy.current || (!forceStudy && quietMode.current)) return;
    busy.current = true;
    const id = ++behaviorId.current;
    const willStudy = forceStudy || Math.random() < behavior.studyChance;

    if (willStudy) {
      studying.current = true;
      showState("running");
      await wait(randomBetween(...behavior.studyDuration));
      studying.current = false;
      if (behaviorId.current === id) await jump(2 + Math.floor(Math.random() * 2), id);
    } else {
      await jump(1 + Math.floor(Math.random() * 3), id);
    }

    studying.current = false;
    if (behaviorId.current === id) showState("idle");
    busy.current = false;
  }, [behavior.studyChance, behavior.studyDuration, jump, showState]);

  useEffect(() => {
    const updateQuietMode = () => {
      quietMode.current = config.doNotDistract || (config.focusSessionUntil ?? 0) > Date.now();
    };
    updateQuietMode();
    const timer = window.setInterval(updateQuietMode, 1_000);
    return () => window.clearInterval(timer);
  }, [config.doNotDistract, config.focusSessionUntil]);

  useEffect(() => {
    const until = config.focusSessionUntil;
    if (!until) return;

    const remaining = until - Date.now();
    if (remaining <= 0) {
      applyConfigPatch({ focusSessionUntil: null });
      return;
    }

    let disposed = false;
    const id = ++behaviorId.current;
    busy.current = true;
    studying.current = true;
    showState("running");

    const finishTimer = window.setTimeout(() => {
      void (async () => {
        if (disposed || behaviorId.current !== id) return;
        studying.current = false;
        await jump(2, id);
        if (behaviorId.current === id) showState("idle");
        busy.current = false;
        applyConfigPatch({ focusSessionUntil: null });
      })();
    }, remaining);

    return () => {
      disposed = true;
      window.clearTimeout(finishTimer);
      if (behaviorId.current === id) {
        studying.current = false;
        busy.current = false;
        showState("idle");
      }
    };
  }, [applyConfigPatch, config.focusSessionUntil, jump, showState]);

  useEffect(() => {
    let disposed = false;
    let timer = 0;

    const schedule = () => {
      timer = window.setTimeout(async () => {
        if (disposed) return;
        if (!quietMode.current && !busy.current && !studying.current && !cursorOverride.current && baseState.current === "idle") {
          const id = ++behaviorId.current;
          busy.current = true;
          showState(MICRO_REACTIONS[Math.floor(Math.random() * MICRO_REACTIONS.length)]);
          await wait(randomBetween(900, 1_500));
          if (behaviorId.current === id) showState("idle");
          busy.current = false;
        }
        if (!disposed) schedule();
      }, randomBetween(...behavior.microReactionDelays));
    };

    schedule();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [behavior.microReactionDelays, showState]);
  useEffect(() => {
    const launchTimer = window.setTimeout(() => showState("idle"), 900);
    return () => window.clearTimeout(launchTimer);
  }, [showState]);

  useEffect(() => {
    let disposed = false;
    let scheduleTimer = 0;
    const schedule = () => {
      const [min, max] = behavior.workDelays;
      scheduleTimer = window.setTimeout(async () => {
        if (disposed) return;
        await runActivity();
        if (!disposed) schedule();
      }, randomBetween(min, max));
    };
    schedule();
    return () => {
      disposed = true;
      window.clearTimeout(scheduleTimer);
      behaviorId.current += 1;
    };
  }, [behavior.workDelays, runActivity]);

  useEffect(() => {
    if (!petWindow) return;
    void petWindow.setAlwaysOnTop(config.alwaysOnTop);
    void petWindow.setSize(new LogicalSize(BASE_WIDTH * config.scale, BASE_HEIGHT * config.scale));
    if (config.alwaysOnTop) void raisePetWindow();
  }, [config.alwaysOnTop, config.scale]);

  useEffect(() => {
    if (!config.alwaysOnTop) return;
    const timer = window.setInterval(() => void raisePetWindow(), 1_000);
    return () => window.clearInterval(timer);
  }, [config.alwaysOnTop]);

  useEffect(() => {
    if (!petWindow) return;
    let disposed = false;

    const approachCursor = async () => {
      if (disposed || cursorOverride.current || quietMode.current) return;
      const requestedByClick = attentionRequested.current;
      const clickedWhileStudying = requestedByClick && studying.current;
      if ((studying.current && !requestedByClick) || (busy.current && !studying.current)) return;

      const [cursor, position, size] = await Promise.all([
        cursorPosition(),
        petWindow.outerPosition(),
        petWindow.outerSize(),
      ]);
      const distanceFromWindow = (cursorX: number, cursorY: number, windowX: number) => Math.hypot(
        cursorX - (windowX + size.width / 2),
        cursorY - (position.y + size.height / 2),
      );
      const dx = cursor.x - (position.x + size.width / 2);
      const dy = cursor.y - (position.y + size.height / 2);
      const distance = Math.hypot(dx, dy);
      const getLiveCursor = async (windowX: number) => {
        const liveCursor = await cursorPosition();
        const liveDx = liveCursor.x - (windowX + size.width / 2);
        const liveDy = liveCursor.y - (position.y + size.height / 2);
        return { liveCursor, liveDx, liveDy, distance: Math.hypot(liveDx, liveDy) };
      };
      const returnHome = async (fromX: number) => {
        const returnStartedAt = performance.now();
        const returnX = Math.round(fromX);
        const returnDirection = position.x >= returnX ? "running-right" : "running-left";
        while (!disposed && behaviorId.current === id) {
          setState(returnDirection);
          const progress = Math.min(1, (performance.now() - returnStartedAt) / 620);
          const eased = progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;
          await petWindow.setPosition(new PhysicalPosition(
            Math.round(returnX + (position.x - returnX) * eased),
            position.y,
          ));
          if (progress === 1) break;
          await wait(16);
        }
      };
      const searchForCursor = async (startX: number) => {
        const searchStartedAt = performance.now();
        const searchDuration = 1_300;
        const amplitude = Math.min(46, size.width * 0.22);
        let searchX = startX;
        let previousTargetX = startX;

        while (!disposed && behaviorId.current === id && performance.now() - searchStartedAt < searchDuration) {
          const progress = (performance.now() - searchStartedAt) / searchDuration;
          const targetX = position.x - Math.sin(progress * Math.PI * 2) * amplitude;
          setState(targetX < previousTargetX ? "running-left" : "running-right");
          searchX += (targetX - searchX) * 0.24;
          await petWindow.setPosition(new PhysicalPosition(Math.round(searchX), position.y));

          const live = await getLiveCursor(searchX);
          if (live.distance <= FOLLOW_BREAK_DISTANCE) return { found: true, currentX: searchX };

          previousTargetX = targetX;
          await wait(16);
        }

        return { found: false, currentX: searchX };
      };

      if (!requestedByClick && distance > CURSOR_APPROACH_DISTANCE) {
        cursorArmed.current = true;
        return;
      }
      if (!requestedByClick && (!cursorArmed.current || distance < 1)) return;
      if (!requestedByClick && Math.random() >= behavior.chaseChance) {
        cursorArmed.current = false;
        setState("idle");
        return;
      }

      attentionRequested.current = false;
      cursorArmed.current = false;
      cursorOverride.current = true;
      const id = ++behaviorId.current;

      let currentX = position.x;
      if (requestedByClick) {
        setState("jumping");
        await wait(JUMP_DURATION);

        const live = await getLiveCursor(currentX);
        if (clickedWhileStudying && live.distance > FOLLOW_BREAK_DISTANCE) {
          showSearchAlert();
          const search = await searchForCursor(currentX);
          currentX = search.currentX;
          const cursorAfterSearch = await cursorPosition();
          const reacquired = search.found || distanceFromWindow(cursorAfterSearch.x, cursorAfterSearch.y, currentX) <= FOLLOW_BREAK_DISTANCE;
          if (!reacquired) {
            await returnHome(currentX);
            fadeSearchAlert();
            cursorOverride.current = false;
            if (!disposed) setState(baseState.current);
            return;
          }
          fadeSearchAlert();
        }
      }

      const followStartedAt = performance.now();
      while (!disposed && behaviorId.current === id && performance.now() - followStartedAt < FOLLOW_DURATION) {
        const live = await getLiveCursor(currentX);
        if (live.distance > FOLLOW_BREAK_DISTANCE) break;

        setState(live.liveDx < 0 ? "running-left" : "running-right");
        const originDx = live.liveCursor.x - (position.x + size.width / 2);
        const followAmount = Math.min(42, Math.max(10, Math.abs(originDx) - size.width * 0.35));
        const desiredX = position.x + Math.sign(originDx) * followAmount;
        const nextStep = (desiredX - currentX) * 0.16;
        currentX += Math.max(-FOLLOW_MAX_STEP, Math.min(FOLLOW_MAX_STEP, nextStep));
        await petWindow.setPosition(new PhysicalPosition(Math.round(currentX), position.y));
        await wait(16);
      }

      await returnHome(currentX);

      cursorOverride.current = false;
      if (!disposed) setState(baseState.current);
    };

    const timer = window.setInterval(() => void approachCursor().catch(() => undefined), 250);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [behavior.chaseChance, fadeSearchAlert, showSearchAlert]);
  useEffect(() => {
    if (!inTauri) return;
    const configListener = listen<PetConfig>("pet-config-changed", ({ payload }) => {
      const next = normalizeConfig(payload);
      setConfig(next);
      writeConfig(next);
    });
    const workListener = listen("pet-work-now", () => void runActivity(true));
    const focusListener = listen("pet-focus-session-start", () => applyConfigPatch({ doNotDistract: false, focusSessionUntil: Date.now() + FOCUS_SESSION_MS }));
    const dndListener = listen("pet-toggle-dnd", () => applyConfigPatch((current) => ({ doNotDistract: !current.doNotDistract, focusSessionUntil: null })));
    return () => {
      void configListener.then((dispose) => dispose());
      void workListener.then((dispose) => dispose());
      void focusListener.then((dispose) => dispose());
      void dndListener.then((dispose) => dispose());
    };
  }, [applyConfigPatch, runActivity]);


  function reactToClick() {
    if (performance.now() < suppressClickUntil.current || quietMode.current) return;
    if (studying.current) {
      if (!cursorOverride.current) attentionRequested.current = true;
      return;
    }
    if (busy.current) return;
    const id = ++behaviorId.current;
    busy.current = true;
    void jump(1 + Math.floor(Math.random() * 4), id).then(() => {
      if (behaviorId.current === id) showState("idle");
      busy.current = false;
    });
  }

  function startPointer(event: React.PointerEvent) {
    if (event.button !== 0) return;
    pointerStart.current = { x: event.clientX, y: event.clientY };
  }

  async function continuePointer(event: React.PointerEvent) {
    const start = pointerStart.current;
    if (!start || dragging.current || !petWindow) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return;

    behaviorId.current += 1;
    cursorOverride.current = false;
    busy.current = false;
    dragging.current = true;
    pointerStart.current = null;
    suppressClickUntil.current = performance.now() + 350;
    setState(event.clientX < event.currentTarget.clientWidth / 2 ? "running-left" : "running-right");
    await petWindow.startDragging();
    dragging.current = false;
    void raisePetWindow();
    window.setTimeout(() => {
      if (!cursorOverride.current) setState(baseState.current);
    }, 250);
  }

  function finishPointer() {
    pointerStart.current = null;
  }

  return (
    <main
      className="pet-surface"
      onPointerDown={startPointer}
      onPointerMove={(event) => void continuePointer(event)}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
      onClick={reactToClick}
    >
      <div className={`desktop-pet-wrap${isStudyingVisual ? " is-studying" : ""}${isIdleVisual ? " is-idle" : ""}`}>
        {isStudyingVisual ? <span className="study-poof study-poof-left" aria-hidden="true" /> : null}
        {isStudyingVisual ? <span className="study-poof study-poof-right" aria-hidden="true" /> : null}
        {isStudyingVisual ? <span className="study-poof study-poof-back" aria-hidden="true" /> : null}
        <Sprite pet={pet} state={state} speed={state === "idle" ? behavior.idleSpeed : undefined} className="desktop-sprite" label={`${pet.name} desktop pet`} />
        {searchAlert ? <span key={searchAlert.key} className={`pet-search-alert${searchAlert.fading ? " is-fading" : ""}`} aria-hidden="true">!</span> : null}
      </div>
    </main>
  );
}
