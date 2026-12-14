# Task 009 — Estratégia própria: quem usa registra a sua estratégia no Router

Status: in-progress
Type: feat
Assignee: sidartaveloso

## Description

Permitir que quem usa o LayerAll escreva o método que escolhe o provedor e o registre no `Router`, em vez de
depender só das sete estratégias embutidas.

### Motivação

Há escolhas que só o domínio de quem usa sabe fazer. Exemplo: escolher entre motores de voz locais e gratuitos e
remotos e pagos, pelo menor custo em dinheiro com moeda, com pesos por critério e desempate, e só entre os que
atendem às exigências do pedido (só gratuito, só local, a língua). Pôr isso no core obrigaria o LayerAll a saber de
dinheiro, de moeda e de qualidade de voz.

O código já está quase pronto: `Strategy` e `SelectionContext` são exportados, a estratégia recebe os elegíveis e o
`payload` do pedido, e o `Router` tenta em sequência a lista que ela devolve. Faltam três coisas:

1. `StrategyName` é um union **fechado**: um nome novo só entra com `as`.
2. Não há onde registrar a estratégia. Alterar o objeto `strategies` exportado vale para todos os `Router`s do
   processo e exige cast.
3. O `Router` não trata o que uma estratégia de fora pode fazer: nome desconhecido quebra com `TypeError`, seleção
   vazia cai para todos os elegíveis (chamaria provedores que ela excluiu), e exceção da estratégia escapa do
   `execute()`.

## Tasks

### 1. Tipos (`packages/core/src/types.ts`, `strategies.ts`)

- [x] `BuiltinStrategyName` com as sete embutidas; `StrategyName = BuiltinStrategyName | (string & {})`, o mesmo
      padrão da task-006 para `OperationName`
- [x] `strategies: Record<BuiltinStrategyName, Strategy>`; `GeoRuleConfig.fallbackStrategy` continua só com as
      embutidas
- [x] `SelectionContext` documentado como o contrato que a estratégia própria recebe

### 2. Router (`packages/core/src/router.ts`), TDD, vermelho primeiro

- [x] `RouterOptions.strategies?: Record<string, Strategy>`, por `Router`; nome igual ao de uma embutida lança no
      construtor
- [x] A estratégia vem da policy, do `options.strategy` do pedido ou do `defaultStrategy`, embutida ou registrada
- [x] Nome desconhecido → resultado `failed` com `unknown_strategy`, sem chamar provedor
- [x] Seleção vazia → `failed` com `no_selection`, sem cair para todos os elegíveis
- [x] Seleção com provedor fora dos elegíveis → `failed` com `invalid_selection`
- [x] Exceção da estratégia → `failed` com `strategy_error` (a `GeoRuleError` mantém os códigos dela)
- [x] A lista devolvida é a ordem de tentativa, com retentativas e observer como nas embutidas
- [x] As sete embutidas sem mudança de comportamento: suíte existente verde

### 3. Documentação e lançamento

- [x] Seção "Estratégia própria" em `docs/guide/strategies.md`, com um exemplo de menor custo com desempate
- [x] A estratégia própria citada onde a lista das sete aparece (getting-started, homepage, READMEs)
- [x] Changeset **minor** em `@layerall/core`
- [x] `pnpm format:check`, `lint`, `typecheck` e `test` verdes

## Notes

- Feito em `feat/task-009`: 11 testes novos em `packages/core/src/custom-strategy.test.ts`, 82 no core ao todo,
  cobertura do core em 92,75%. O exemplo da documentação foi compilado contra os tipos.
- O `CHANGELOG.md` gerado pelo semantic-release estava fora do formato do Prettier e foi normalizado num commit à
  parte, para o `format:check` passar.

- Fora de escopo: estratégia própria como `fallbackStrategy` do `geo_rule`, e estratégia assíncrona.
- Com `failover: true` explícito, o `Router` usa a ordem da policy sem consultar a estratégia, como já faz com as
  embutidas.
