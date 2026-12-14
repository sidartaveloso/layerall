# 🧩 Task 010 — Lançamento publica com pnpm: a dependência entre pacotes sai com a versão

- Status: in-progress
- Type: fix
- Assignee: sidartaveloso

## Description

O lançamento pelo `semantic-release` publica cada pacote com `npm publish` (`@semantic-release/npm`), que não troca o
protocolo do workspace. Por isso `@layerall/sdk`, `@layerall/cli` e `@layerall/plugin-prometheus` 2.0.1, 2.0.2 e 2.1.0
foram para o npm com `"@layerall/core": "workspace:*"` e não instalam: o npm recusa o protocolo `workspace:`. A 2.0.0 e
as anteriores saíram certas.

Além disso, a conta que publica usa chave de segurança no 2FA de escrita: não há código para passar em `--otp`, e o
`npm publish` disparado pelo `semantic-release`, sem terminal, não tem como pedir a confirmação no navegador.

A 2.2.0 saiu assim, à mão: o `semantic-release` fez versão, CHANGELOG, tag e Release com a publicação desligada, e os
quatro pacotes foram publicados com `pnpm publish`, confirmando no navegador. Esta task torna isso o processo do
repositório.

## Tasks

<!-- [x] feito · [ ] em aberto · [ ] ... — adiado: <razão> para o que se decidiu não fazer -->

- [x] `.releaserc.json`: `npmPublish: false` nas quatro entradas do `@semantic-release/npm`, que continua levando a
      versão aos `package.json`; a publicação sai do `semantic-release`
- [x] `package.json`: `release` com `--no-ci`, porque o lançamento roda na máquina, e `release:publish`, que publica os
      quatro pacotes com `pnpm`, um de cada vez e em ordem de dependência, pulando versão que já está no npm
- [x] `RELEASE.md`: o passo a passo do lançamento (main atualizada, `pnpm release`, `pnpm release:publish` com a
      confirmação no navegador) e o porquê do `pnpm`
- [x] `.github/workflows/release.yml`: comentário e variáveis de ambiente de acordo com o processo; o workflow não
      publica no npm
- [x] `.prettierignore`: o `CHANGELOG.md`, que o `semantic-release` reescreve a cada lançamento, e a pasta `.taskin/`
      saem do `format:check`, que reprovava a develop logo depois de cada release
- [x] Marcar como obsoletas no npm as nove versões quebradas, com a mensagem apontando para a 2.2.0 (`npm deprecate`
      `@layerall/<pacote>@>=2.0.1 <2.2.0`, conferido com `npm view ... deprecated --prefer-online`)

## Notes

- Prova, com um `.npmrc` vazio (`NPM_CONFIG_USERCONFIG`): `semantic-release --dry-run --no-ci` conclui o
  `verifyConditions` das quatro entradas do `@semantic-release/npm` sem credencial do npm, e os commits `build`, `ci`
  e `docs` desta task não geram versão ("There are no relevant changes").
- `pnpm release:publish --dry-run` com a 2.2.0 já no npm: "There are no new packages that should be published". O
  `publish` recursivo do pnpm 10 tira da lista o que já está publicado e percorre os pacotes um de cada vez, em ordem
  de dependência.

- Publicar por OIDC (publicador confiável do npm) a partir do GitHub Actions dispensaria a confirmação manual, mas pede
  configurar o publicador de cada pacote no npm. Fica fora desta task.
