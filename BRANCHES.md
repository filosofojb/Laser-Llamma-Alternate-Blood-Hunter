# Histórico de branches e versões

O Foundry consulta o [manifesto da `main`](https://raw.githubusercontent.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/main/module.json) e baixa o pacote dessa mesma branch. Os links de commit abaixo permitem consultar o código de cada versão mesmo depois que a branch avançar.

## Branches

| Branch | Finalidade | Situação |
| --- | --- | --- |
| [`main`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/tree/main) | Distribuir o módulo pelo botão **Update** do Foundry. | Publicação da 5.0.6, com a 5.0.5 preservada em [`517a02d`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/517a02d99a152670f5daeea770f48f1b23ef1954). |
| [`work`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/tree/work) | Desenvolver e testar a invocação de Blood Rites sem vínculo na ficha. | Mantida após a integração na `main`. A correção da 5.0.6 está em [`a9d4003`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/a9d4003dab5d57fb946810280d262c8e95658e35). |

## Versões do manifesto

| Versão | Data do commit | Commit | Mudança |
| --- | --- | --- | --- |
| 5.0.6 | 28/12/2026 | [`a9d4003`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/a9d4003dab5d57fb946810280d262c8e95658e35) | `work` → `main`. A escolha de ritos passou a ser opcional na configuração. O painel e as atividades da ficha compartilham os usos de cada rito. |
| 5.0.5 | 14/12/2026 | [`517a02d`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/517a02d99a152670f5daeea770f48f1b23ef1954) | Guia de instalação e uso no Foundry e sincronização da versão entre os arquivos do módulo. |
| 5.0.3 | 10/12/2026 | [`60da2eb`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/60da2ebd675ab12cd09af94a2664e70f4f9eb961) | O proprietário da ficha passou a executar as ações diretamente. |
| 5.0.2 | 09/12/2026 | [`b391a06`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/b391a061afaafc46bd32f00bcb2776d65b0b4c24) | A configuração passou a aceitar mundos com qualquer título. |
| 5.0.1 | 09/12/2026 | [`d7113d9`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/d7113d92c7bad95873d6d2f68ad4d6da3259bf93) | O manifesto voltou a carregar `scripts/main.mjs`. |
| 5.0.0 | 08/12/2026 | [`0d548ed`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/0d548eda0d34b0fcca639e062d88e74cf3e82c64) · [`def50ab`](https://github.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/commit/def50ab63d6cf29c0074b6c030d6fdc67791f557) | Automação inicial de Salt & Iron e inclusão dos links de instalação pelo GitHub. |

O histórico de `module.json` passa de 5.0.3 para 5.0.5. A origem das versões anteriores à 5.0.5 em branches de desenvolvimento não está registrada no histórico disponível.

## Como manter o histórico

Ao publicar uma versão, registre a branch de origem, a de destino e o commit que contém a mudança. Mantenha as entradas anteriores. Se uma branch deixar de ser usada, registre sua última versão, o commit final e o destino das alterações. Para consultar uma versão antiga, abra o link do commit e selecione **Browse files** no GitHub.
