export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
  precision?: number;
}

export interface SpringChannelState {
  value: number;
  velocity: number;
  target: number;
}

interface Derivative {
  dx: number;
  dv: number;
}

/**
 * 4th-order Runge-Kutta (RK4) integrator for damped harmonic spring motion.
 * Remains unconditionally stable across 60Hz, 120Hz, and 240Hz variable frame deltas.
 */
export function stepSpringRK4(
  state: SpringChannelState,
  config: SpringConfig,
  dtSeconds: number,
): boolean {
  const dt = Math.min(dtSeconds, 0.033); // clamp to prevent tab-switch explosion
  const { stiffness: k, damping: c, mass: m } = config;
  const precision = config.precision ?? 0.08;

  const evaluate = (x: number, v: number, dtStep: number, prev?: Derivative): Derivative => {
    const sx = prev ? x + prev.dx * dtStep : x;
    const sv = prev ? v + prev.dv * dtStep : v;
    const accel = (-k * (sx - state.target) - c * sv) / m;
    return { dx: sv, dv: accel };
  };

  const a = evaluate(state.value, state.velocity, 0);
  const b = evaluate(state.value, state.velocity, dt * 0.5, a);
  const cDeriv = evaluate(state.value, state.velocity, dt * 0.5, b);
  const d = evaluate(state.value, state.velocity, dt, cDeriv);

  const dxdt = (a.dx + 2 * (b.dx + cDeriv.dx) + d.dx) / 6;
  const dvdt = (a.dv + 2 * (b.dv + cDeriv.dv) + d.dv) / 6;

  state.value += dxdt * dt;
  state.velocity += dvdt * dt;

  const settled =
    Math.abs(state.value - state.target) < precision &&
    Math.abs(state.velocity) < precision * 4;

  if (settled) {
    state.value = state.target;
    state.velocity = 0;
  }

  return !settled;
}

export interface IslandGeometryTarget {
  width: number;
  height: number;
  radius: number;
}

export const ISLAND_SPRING_PRESET: SpringConfig = {
  stiffness: 285,
  damping: 27.5,
  mass: 0.94,
  precision: 0.05,
};

export class IslandGeometrySpring {
  public readonly width: SpringChannelState;
  public readonly height: SpringChannelState;
  public readonly radius: SpringChannelState;

  constructor(initial: IslandGeometryTarget) {
    this.width = { value: initial.width, velocity: 0, target: initial.width };
    this.height = { value: initial.height, velocity: 0, target: initial.height };
    this.radius = { value: initial.radius, velocity: 0, target: initial.radius };
  }

  public setTarget(target: IslandGeometryTarget, impulse = 0): void {
    this.width.target = target.width;
    this.height.target = target.height;
    this.radius.target = target.radius;
    if (impulse !== 0) {
      this.width.velocity += impulse;
      this.height.velocity += impulse * 0.35;
    }
  }

  public step(dtSeconds: number, config: SpringConfig = ISLAND_SPRING_PRESET): boolean {
    const a = stepSpringRK4(this.width, config, dtSeconds);
    const b = stepSpringRK4(this.height, config, dtSeconds);
    const c = stepSpringRK4(this.radius, config, dtSeconds);
    return a || b || c;
  }
}
