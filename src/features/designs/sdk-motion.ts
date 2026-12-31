// Declarative animations. Only bounded numbers and fixed keywords reach CSS.
export type Keyframe = {
  at: number;
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
};
export type Animation = {
  duration: number;
  delay?: number;
  easing?: "ease" | "ease-in" | "ease-out" | "ease-in-out" | "linear";
  iterations?: number;
  frames: Keyframe[];
};
const finite = (x: unknown, min: number, max: number): x is number =>
  typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
const record = (x: unknown, keys: string[]) =>
  !!x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.keys(x).every((k) => keys.includes(k));
export function validateAnimation(input: unknown): asserts input is Animation {
  const a = input as Animation;
  if (
    !record(a, ["duration", "delay", "easing", "iterations", "frames"]) ||
    !finite(a.duration, 150, 10000) ||
    (a.delay !== undefined && !finite(a.delay, 0, 4000)) ||
    (a.easing !== undefined &&
      !["ease", "ease-in", "ease-out", "ease-in-out", "linear"].includes(
        a.easing,
      )) ||
    (a.iterations !== undefined &&
      (!Number.isInteger(a.iterations) || !finite(a.iterations, 1, 4))) ||
    !Array.isArray(a.frames) ||
    a.frames.length < 2 ||
    a.frames.length > 8
  )
    throw Error("Invalid SDK animation.");
  let last = -1;
  for (const f of a.frames) {
    if (
      !record(f, ["at", "x", "y", "scale", "rotate", "opacity"]) ||
      !finite(f.at, 0, 100) ||
      f.at <= last ||
      (f.x !== undefined && !finite(f.x, -160, 160)) ||
      (f.y !== undefined && !finite(f.y, -160, 160)) ||
      (f.scale !== undefined && !finite(f.scale, 0.5, 1.5)) ||
      (f.rotate !== undefined && !finite(f.rotate, -180, 180)) ||
      (f.opacity !== undefined && !finite(f.opacity, 0, 1))
    )
      throw Error("Invalid SDK keyframe.");
    last = f.at;
  }
  if (
    a.frames[0].at !== 0 ||
    last !== 100 ||
    (a.frames.at(-1)?.opacity ?? 1) !== 1
  )
    throw Error(
      "Animation must start at 0%, finish at 100% and leave content visible.",
    );
}
export function animationCSS(name: string, a: Animation) {
  validateAnimation(a);
  if (!/^[a-zA-Z0-9_-]+$/.test(name))
    throw Error("Invalid animation identifier.");
  const frames = a.frames
    .map(
      (f) =>
        `${f.at}%{opacity:${f.opacity ?? 1};transform:translate(${f.x ?? 0}px,${f.y ?? 0}px) scale(${f.scale ?? 1}) rotate(${f.rotate ?? 0}deg)}`,
    )
    .join("");
  return `@media(prefers-reduced-motion:no-preference){@keyframes ${name}{${frames}}.bm-custom .${name}{animation:${name} ${a.duration}ms ${a.easing ?? "ease-out"} ${a.delay ?? 0}ms ${a.iterations ?? 1} both}}`;
}
