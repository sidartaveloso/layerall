import { describe, expect, it } from 'vitest';
import { Router } from './router.js';
import type { Strategy } from './strategies.js';
import type { OperationName, PolicyDocument, Provider, StrategyName } from './types.js';

type Behavior = 'ok' | 'fatal';

const mkProviders = (behaviors: Record<string, Behavior>, disabled: string[] = []) => {
  const calls: string[] = [];
  const providers: Record<string, Provider> = {};
  for (const [id, behavior] of Object.entries(behaviors)) {
    providers[id] = {
      id,
      enabled: !disabled.includes(id),
      invoke: async () => {
        calls.push(id);
        if (behavior === 'fatal') {
          const err = new Error(`${id} failed`) as Error & { code: string };
          err.code = 'fatal';
          throw err;
        }
        return { provider: id };
      },
    };
  }
  return { providers, calls };
};

const policy = (strategy?: StrategyName, ids = ['a', 'b', 'c']): PolicyDocument => ({
  tenants: {
    default: {
      providers: ids,
      operations: { speak: strategy ? { strategy } : {} },
    },
  },
});

/** Cheapest first, by a price table that only the caller knows about. */
const PRICES: Record<string, number> = { a: 3, b: 1, c: 2 };
const cheapest: Strategy = ctx => [...ctx.eligible].sort((x, y) => PRICES[x.id] - PRICES[y.id]);

describe('Router custom strategy', () => {
  it('calls a registered strategy with the eligible providers and the payload, and follows its choice', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    const seen: { eligible: string[]; payload: unknown; strategy: StrategyName }[] = [];
    const spy: Strategy = ctx => {
      seen.push({
        eligible: ctx.eligible.map(p => p.id),
        payload: ctx.payload,
        strategy: ctx.strategy,
      });
      return cheapest(ctx);
    };
    let started: { operation: OperationName; strategy: StrategyName } | undefined;
    const router = new Router({
      policy: policy('cheapest'),
      providers,
      strategies: { cheapest: spy },
      observer: { onStart: e => (started = e) },
    });
    const payload = { data: { text: 'olá' } };

    const res = await router.execute('speak', payload);

    expect(res.status).toBe('succeeded');
    expect(res.provider).toBe('b');
    expect(calls).toEqual(['b']);
    expect(seen).toEqual([{ eligible: ['a', 'b', 'c'], payload, strategy: 'cheapest' }]);
    expect(started?.strategy).toBe('cheapest');
  });

  it('tries the returned list in order, moving to the next provider when one fails', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'fatal', c: 'ok' });
    const router = new Router({ policy: policy('cheapest'), providers, strategies: { cheapest } });

    const res = await router.execute('speak', { data: {} });

    expect(res.status).toBe('succeeded');
    expect(res.provider).toBe('c');
    expect(res.attempts).toBe(2);
    expect(calls).toEqual(['b', 'c']);
  });

  it('lets the strategy filter by what the request asks for', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    const onlyAllowed: Strategy = ctx => {
      const { allowed } = ctx.payload.data as { allowed: string[] };
      return ctx.eligible.filter(p => allowed.includes(p.id));
    };
    const router = new Router({
      policy: policy('onlyAllowed'),
      providers,
      strategies: { onlyAllowed },
    });

    const res = await router.execute('speak', { data: { allowed: ['c'] } });

    expect(res.provider).toBe('c');
    expect(calls).toEqual(['c']);
  });

  it('resolves a registered strategy from the request, the policy or the router default', async () => {
    const { providers } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    const strategies = { cheapest };

    const fromRequest = new Router({ policy: policy('round_robin'), providers, strategies });
    const fromPolicy = new Router({ policy: policy('cheapest'), providers, strategies });
    const fromDefault = new Router({
      policy: policy(),
      providers,
      strategies,
      defaultStrategy: 'cheapest',
    });

    expect(
      (await fromRequest.execute('speak', { data: {} }, { strategy: 'cheapest' })).provider
    ).toBe('b');
    expect((await fromPolicy.execute('speak', { data: {} })).provider).toBe('b');
    expect((await fromDefault.execute('speak', { data: {} })).provider).toBe('b');
  });

  it('fails with unknown_strategy and calls no provider when the name is not registered', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    let finished = 0;
    const router = new Router({
      policy: policy('cheapest'),
      providers,
      observer: { onFinish: () => finished++ },
    });

    const fromPolicy = await router.execute('speak', { data: {} });
    const fromRequest = await router.execute('speak', { data: {} }, { strategy: 'nope' });

    expect(fromPolicy.status).toBe('failed');
    expect(fromPolicy.error?.code).toBe('unknown_strategy');
    expect(fromPolicy.error?.message).toContain('"cheapest"');
    expect(fromRequest.error?.code).toBe('unknown_strategy');
    expect(calls).toEqual([]);
    expect(finished).toBe(2);
  });

  it('keeps registered strategies apart between routers', async () => {
    const { providers } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    new Router({ policy: policy('cheapest'), providers, strategies: { cheapest } });
    const other = new Router({ policy: policy('cheapest'), providers });

    const res = await other.execute('speak', { data: {} });

    expect(res.error?.code).toBe('unknown_strategy');
  });

  it('fails with no_selection and calls no provider when the strategy selects nobody', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    const none: Strategy = () => [];
    const nothing: Strategy = () => null;
    const router = new Router({ policy: policy('none'), providers, strategies: { none, nothing } });

    const empty = await router.execute('speak', { data: {} });
    const nil = await router.execute('speak', { data: {} }, { strategy: 'nothing' });

    expect(empty.status).toBe('failed');
    expect(empty.error?.code).toBe('no_selection');
    expect(nil.error?.code).toBe('no_selection');
    expect(calls).toEqual([]);
  });

  it('fails with invalid_selection when the strategy picks a provider that is not eligible', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok', d: 'ok' }, ['c']);
    const pickDisabled: Strategy = () => [providers.c];
    const pickOutsidePolicy: Strategy = () => [providers.a, providers.d];
    const router = new Router({
      policy: policy('pickDisabled', ['a', 'b', 'c']),
      providers,
      strategies: { pickDisabled, pickOutsidePolicy },
    });

    const disabled = await router.execute('speak', { data: {} });
    const outside = await router.execute('speak', { data: {} }, { strategy: 'pickOutsidePolicy' });

    expect(disabled.error?.code).toBe('invalid_selection');
    expect(disabled.error?.message).toContain('"c"');
    expect(outside.error?.code).toBe('invalid_selection');
    expect(outside.error?.message).toContain('"d"');
    expect(calls).toEqual([]);
  });

  it('fails with strategy_error when the strategy throws', async () => {
    const { providers, calls } = mkProviders({ a: 'ok', b: 'ok', c: 'ok' });
    const broken: Strategy = () => {
      throw new Error('price table missing');
    };
    const router = new Router({ policy: policy('broken'), providers, strategies: { broken } });

    const res = await router.execute('speak', { data: {} });

    expect(res.status).toBe('failed');
    expect(res.error?.code).toBe('strategy_error');
    expect(res.error?.message).toContain('price table missing');
    expect(calls).toEqual([]);
  });

  it('refuses a registered strategy with the name of a built-in one', () => {
    const { providers } = mkProviders({ a: 'ok' });

    expect(
      () => new Router({ policy: policy(), providers, strategies: { most_fast: cheapest } })
    ).toThrow(/most_fast/);
  });

  it('uses the policy order without asking the strategy when failover is explicitly on', async () => {
    const { providers, calls } = mkProviders({ a: 'fatal', b: 'ok', c: 'ok' });
    let asked = 0;
    const counted: Strategy = ctx => {
      asked++;
      return cheapest(ctx);
    };
    const router = new Router({ policy: policy('counted'), providers, strategies: { counted } });

    const res = await router.execute('speak', { data: {} }, { failover: true });

    expect(asked).toBe(0);
    expect(res.provider).toBe('b');
    expect(calls).toEqual(['a', 'b']);
  });
});
