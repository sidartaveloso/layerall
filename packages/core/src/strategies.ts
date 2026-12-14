import type {
  BuiltinStrategyName,
  GeoRuleConfig,
  OperationPayload,
  Provider,
  StrategyName,
} from './types.js';
import { GeoRuleError } from './types.js';
import { selectGeoRule } from './geo-rule.js';

/**
 * What every strategy receives, built-in or registered in
 * `RouterOptions.strategies`. Strategies MUST be pure given this state
 * snapshot so they are trivially testable.
 */
export interface SelectionContext {
  /** Name the strategy was resolved by (request, policy or router default). */
  strategy: StrategyName;
  /** Eligible providers (in the tenant policy and not disabled), in policy order. */
  eligible: Provider[];
  /** Provider id weights across all registered providers (policy or provider-weighted). */
  weights: Record<string, number>;
  roundRobinIndex: { value: number };
  /** Operation payload: what the request asks for. `geo_rule` reads the coordinate here. */
  payload: OperationPayload;
  /** Geographic rules used by `geo_rule`. */
  geo?: GeoRuleConfig;
}

/**
 * Picks the provider(s) to call. A list is the attempt order: the Router
 * moves to the next one when a provider fails. Return only eligible
 * providers; `null` or an empty list means nobody fits the request.
 */
export type Strategy = (ctx: SelectionContext) => Provider | Provider[] | null;

/** Round‑robin: cycles through eligible providers in order. */
export const roundRobin: Strategy = ctx => {
  const { eligible, roundRobinIndex } = ctx;
  if (eligible.length === 0) return null;
  const chosen = eligible[roundRobinIndex.value % eligible.length];
  roundRobinIndex.value = (roundRobinIndex.value + 1) % Number.MAX_SAFE_INTEGER;
  return chosen;
};

/** Weighted random selection by provider weight (capacity-aware when no weight). */
export const loadBalance: Strategy = ctx => {
  const { eligible, weights } = ctx;
  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, p) => sum + (resolveWeight(p, weights) || 0), 0);
  if (total <= 0) return eligible[0];
  let r = Math.random() * total;
  for (const p of eligible) {
    r -= resolveWeight(p, weights) || 0;
    if (r <= 0) return p;
  }
  return eligible[eligible.length - 1];
};

/** Picks the provider with the lowest expected score = latency + health/failure penalty. */
export const mostFast: Strategy = ctx => {
  const { eligible } = ctx;
  if (eligible.length === 0) return null;
  let best: Provider | null = null;
  let bestScore = Infinity;
  for (const p of eligible) {
    const noise = Math.random() * 28 - 14;
    const latency = (p.baseLatency ?? 200) + noise;
    const penalty = (1 - (p.health ?? 1)) * 280 + (p.failRate ?? 0) * 420;
    const score = latency + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
};

/** Failover: returns the first eligible provider (the router tries them in order on failure). */
export const failover: Strategy = ctx => {
  const { eligible } = ctx;
  return eligible[0] ?? null;
};

/** Priority race: returns every eligible provider; the router fires them in parallel. */
export const priorityRace: Strategy = ctx => {
  const { eligible } = ctx;
  return eligible.length > 0 ? eligible : null;
};

/**
 * Fan out: returns every eligible provider; the router fires them all in
 * parallel and waits for every outcome (no winner-takes-all, nothing is
 * cancelled). Selection-wise this is identical to `priorityRace` — the
 * difference lives entirely in how the `Router` consumes the array.
 */
export const fanOut: Strategy = ctx => {
  const { eligible } = ctx;
  return eligible.length > 0 ? eligible : null;
};

/** Geo rule: selects the providers of every region matching the payload coordinate. */
export const geoRule: Strategy = ctx => {
  const geo = ctx.geo;
  if (!geo) throw new GeoRuleError('geo_unmatched', 'configuração geo ausente para geo_rule');
  const outcome = selectGeoRule(geo, ctx.payload, ctx.eligible);
  switch (outcome.kind) {
    case 'hit':
      return outcome.provider;
    case 'fallback': {
      const fallback = geo.fallbackStrategy ?? 'round_robin';
      if (fallback === 'geo_rule') {
        throw new GeoRuleError('geo_bad_payload', 'fallbackStrategy não pode ser geo_rule');
      }
      // 'failover' precisa devolver o pool inteiro (não delegar pra strategies.failover,
      // que devolve só eligible[0]) para que o Router cascateie pros próximos candidatos
      // quando o primeiro falhar — mesmo mecanismo usado por priority_race.
      if (fallback === 'failover') {
        return outcome.pool;
      }
      return strategies[fallback]({ ...ctx, strategy: fallback, eligible: outcome.pool });
    }
    case 'unmatched':
      throw new GeoRuleError('geo_unmatched', 'nenhuma regra geográfica casou');
    case 'bad_payload':
      throw new GeoRuleError('geo_bad_payload', 'coordenada ausente ou inválida');
  }
};

export const strategies: Record<BuiltinStrategyName, Strategy> = {
  round_robin: roundRobin,
  load_balance: loadBalance,
  most_fast: mostFast,
  failover,
  geo_rule: geoRule,
  priority_race: priorityRace,
  fan_out: fanOut,
};

function resolveWeight(p: Provider, weights: Record<string, number>): number {
  const explicit = weights[p.id];
  if (typeof explicit === 'number') return explicit;
  if (typeof p.weight === 'number') return p.weight;
  if (typeof p.capacity === 'number') return p.capacity;
  return 1;
}

/** Whether `name` is one of the strategies that ship with LayerAll. */
export const isBuiltinStrategy = (name: string): name is BuiltinStrategyName =>
  Object.prototype.hasOwnProperty.call(strategies, name);
