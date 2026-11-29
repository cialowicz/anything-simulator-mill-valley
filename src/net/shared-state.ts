// Named values the server owns, for things that don't move (power, fences, doors, a story's
// stage): the server sets them, a player's device may ask where a rule lets it, and every
// change goes to everyone. Shared by the browser and the server: no runtime imports and only
// erasable TypeScript, so Node runs it as is. See specs/31-multiplayer.md#shared-state.

export type StateValue = boolean | number | string;

/** Who asks, and where they are. */
export interface StateAsker {
  id: string;
  x: number;
  z: number;
  host: boolean;
}

export interface StateRule {
  /** Its first value, which also fixes its type. */
  initial: StateValue;
  /** Whether a player may change it to `value`; without this, only the server changes it. */
  allow?(value: StateValue, by: StateAsker, state: SharedState): boolean;
}

export const stateRules = {
  /** Longest name and word value. */
  text: 32,
  /** Largest number either way. */
  number: 1e9,
};

/** A name: lower case, digits, colons and dashes, starting with a letter. */
export const isStateName = (v: unknown): v is string => typeof v === 'string' && v.length <= stateRules.text && /^[a-z][a-z0-9:-]*$/.test(v);

export const isStateValue = (v: unknown): v is StateValue =>
  typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= stateRules.number) || (typeof v === 'string' && v.length <= stateRules.text);

export class SharedState {
  private readonly now = new Map<string, StateValue>();
  private readonly rules: Map<string, StateRule>;
  private changed = false;

  constructor(rules: Record<string, StateRule> = {}) {
    this.rules = new Map(Object.entries(rules));
    for (const [name, rule] of this.rules) this.now.set(name, rule.initial);
  }

  get(name: string) {
    return this.now.get(name);
  }

  /** Every name and its value. */
  values(): Record<string, StateValue> {
    return Object.fromEntries(this.now);
  }

  /** The server's change. False if the name is unknown, the type differs or it's already so. */
  set(name: string, value: StateValue) {
    const before = this.now.get(name);
    if (before === undefined || typeof before !== typeof value || !isStateValue(value) || before === value) return false;
    this.now.set(name, value);
    this.changed = true;
    return true;
  }

  /** A player's change, if the name's rule agrees. */
  ask(name: string, value: StateValue, by: StateAsker) {
    return this.rules.get(name)?.allow?.(value, by, this) ? this.set(name, value) : false;
  }

  /** On a device: the server's values. */
  adopt(values: Record<string, StateValue>) {
    for (const [name, value] of Object.entries(values)) this.set(name, value);
  }

  reset() {
    for (const [name, rule] of this.rules) this.set(name, rule.initial);
  }

  /** Has anything changed since last asked? */
  takeChanged() {
    const out = this.changed;
    this.changed = false;
    return out;
  }
}
