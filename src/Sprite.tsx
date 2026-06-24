import { useEffect, useState, type CSSProperties } from "react";
import { STATES, type PetDefinition, type PetState } from "./pets";

type Props = {
  pet: PetDefinition;
  state: PetState;
  className?: string;
  label?: string;
  speed?: number;
};

export function Sprite({ pet, state, className = "", label, speed }: Props) {
  const [frame, setFrame] = useState(0);
  const animation = STATES[state];

  useEffect(() => {
    setFrame(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setFrame((current) => (current + 1) % animation.frames),
      speed ?? animation.speed,
    );
    return () => window.clearInterval(timer);
  }, [animation.frames, animation.speed, speed, state]);

  const style = {
    "--sprite-url": `url("${pet.sprite}")`,
    "--sprite-x": `${(frame / 7) * 100}%`,
    "--sprite-y": `${(animation.row / 8) * 100}%`,
  } as CSSProperties;

  return (
    <div
      className={`sprite ${className}`}
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
