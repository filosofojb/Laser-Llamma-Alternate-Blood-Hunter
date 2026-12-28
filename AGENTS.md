# Versão do módulo

A cada conjunto de alterações, incremente o último número da versão do módulo uma vez, salvo se o usuário indicar outra versão.

Mantenha a mesma versão em `module.json` (`version`), `scripts/rules.mjs` (`VERSION`) e `feature-data.json` (`version` e todos os campos `createdByVersion` dos modelos de itens). Confira a igualdade desses valores antes de concluir.

# Histórico de branches

Ao criar, integrar, substituir ou encerrar uma branch, atualize `BRANCHES.md` com o nome, a finalidade, a situação, a versão e o link permanente do commit relevante. Preserve as entradas antigas, inclusive quando uma branch for reutilizada. Mantenha as branches anteriores no GitHub, salvo pedido explícito de remoção.

Em cada publicação, registre a origem, o destino, a data do commit e um resumo da mudança no histórico de versões. Confira se os links apontam para os commits corretos e se o manifesto da `main` informa a versão publicada.
