---
'@layerall/core': minor
---

Estratégia própria: quem usa escreve o método que escolhe o provedor e o registra no `Router`, em `RouterOptions.strategies`, com um nome. A policy, o `options.strategy` do request e o `defaultStrategy` passam a aceitar esse nome — `StrategyName` virou `BuiltinStrategyName | (string & {})`, com autocomplete das sete embutidas, no mesmo padrão do `OperationName`. A estratégia recebe o `SelectionContext` (elegíveis na ordem da policy, `payload` do request, `weights`) e devolve um provedor ou uma lista, que é a ordem de tentativa.

O `Router` trata o que uma estratégia de fora pode fazer, sem chamar provedor: nome desconhecido vira `failed` com `unknown_strategy` (antes quebrava com `TypeError`), seleção vazia vira `no_selection` (sem cair para todos os elegíveis), provedor fora dos elegíveis vira `invalid_selection` e exceção da estratégia vira `strategy_error`. Registrar com o nome de uma embutida lança no construtor. As sete embutidas não mudam de comportamento, e `GeoRuleConfig.fallbackStrategy` continua aceitando só as embutidas.
