# Alternate Blood Hunter — Salt & Iron Automation

![Foundry VTT 13](https://img.shields.io/badge/Foundry_VTT-13-b45309?style=flat-square)
![D&D 5e 5.3.3](https://img.shields.io/badge/dnd5e-5.3.3-991b1b?style=flat-square)

Automação para a subclasse **Order of Salt & Iron** do **Alternate Blood Hunter** de LaserLlama no Foundry VTT. Use as atividades da ficha para invocar ritos, calcular o custo de *Vital Sacrifice* e controlar efeitos como *Crimson Brand* e *Spectral Nature*.

[Instalação](#instalação) · [Configuração da ficha](#configuração-da-ficha) · [Uso na mesa](#uso-na-mesa) · [Dúvidas frequentes](#dúvidas-frequentes) · [Histórico de branches e versões](BRANCHES.md)

## Requisitos

| Componente | Requisito |
| --- | --- |
| Foundry VTT | Versão 13 |
| Sistema D&D 5e (`dnd5e`) | Exatamente **5.3.3**. Em outras versões, a automação fica inativa. |
| Personagem | Pelo menos 1 nível de **Alternate Blood Hunter** e a subclasse **Order of Salt & Iron** já na ficha. A variante usa Sabedoria. |
| Midi-QOL | Opcional. A integração para identificar a origem do dano reconhece as versões `13.0.68`, `13.0.73` e `13.0.74`. |

## Instalação

1. Na tela de configuração do Foundry, abra **Add-on Modules → Install Module**.
2. Cole o endereço abaixo no campo **Manifest URL** e clique em **Install**.

   ```text
   https://raw.githubusercontent.com/filosofojb/Laser-Llamma-Alternate-Blood-Hunter/main/module.json
   ```

3. Entre no mundo como mestre e abra **Game Settings → Manage Modules**.
4. Ative **Alternate Blood Hunter — Salt & Iron Automation** e salve as alterações.

Para atualizar, use **Update** na lista de módulos do Foundry. A versão do pacote está no [manifesto](module.json).

## Configuração da ficha

> [!IMPORTANT]
> O assistente adiciona habilidades ausentes conforme o nível, substitui atividades das habilidades reconhecidas e ajusta seus usos. Ao confirmar, ele inicia o download de um **backup JSON** antes de modificar a ficha. Guarde esse arquivo, especialmente se você personalizou atividades.

1. Com permissão de proprietário da ficha e de execução de macros, selecione apenas o token do Blood Hunter na cena.
2. Crie uma macro do tipo **Script**, cole o código abaixo e execute-a.

   ```js
   await game.modules.get("llabh-salt-iron-automation").api.configureActor();
   ```

3. Confira o personagem, o servidor e o mundo na janela de confirmação. Confirme e verifique se o navegador baixou o backup.
4. Escolha a perícia e o estilo de luta quando o assistente solicitar. **Adicionar ritos à ficha é opcional.** Para continuar sem adicionar mais ritos, escolha **Skip remaining Rites** ou feche a janela de escolha de ritos. As escolhas anteriores serão mantidas. Aguarde a mensagem de conclusão no chat.

**Teste rápido.** Na ficha, abra **Blood Hunter Automation → Automation Controls → Roll a Rite Die / situational bonus**. A rolagem deve aparecer no chat sem gastar um uso de rito nem reduzir os pontos de vida.

## Uso na mesa

Marque os alvos na cena antes de abrir uma atividade que afete outras criaturas. Mantenha o mestre conectado para acompanhar os efeitos em outras fichas e as mudanças de turno.

**Para invocar sem vincular itens**, abra **Blood Hunter Automation → Automation Controls → Invoke Rite**. O menu mostra os ritos disponíveis para o seu nível e informa os usos gratuitos restantes ou o custo da próxima invocação. Escolha um dos ritos que o personagem conhece. O módulo deixa essa decisão com a mesa e não adiciona o rito à ficha.

Em uma ficha já configurada, o painel ganha essa opção ao recarregar o mundo com o módulo atualizado. Para adicionar o atalho **Invoke Rite** ao item **Blood Rites** existente, execute a macro de configuração novamente.

| Na ficha | O que fazer |
| --- | --- |
| **Blood Rites** | Use **Invoke Rite** para escolher um rito, **Roll Rite Die** para rolar o dado ou **Vital Sacrifice** para fazer um sacrifício avulso. Essas opções também ficam em **Automation Controls**. |
| **Rite of …** | Escolha **Invoke Rite** diretamente na habilidade, mesmo sem o item **Blood Rites**. Se o rito permitir, decida se quer potencializá-lo. |
| **Curse Specialist** | A partir do nível 7, escolha o uso adicional pela habilidade ou pelo painel. Sem ritos elegíveis na ficha, use o painel após o descanso longo. |
| **Crimson Offering** | Ative a oferenda ou use **End Crimson Offering** para encerrá-la. |
| **Crimson Brand** | Use **Place Crimson Brand** para marcar uma criatura e **Locate Branded Creature** para consultar sua direção. |
| **Spectral Nature** | Entre ou saia do estado espectral com **Enter Spectral State** ou **End Spectral State**. |
| **Blood Hunter Automation** | Use **Repeat Rite Save** para repetir uma salvaguarda quando o rito permitir. |

> [!TIP]
> Cada rito tem seu próprio contador. O painel e a atividade do rito compartilham os mesmos usos, recuperados em descansos curtos e longos. **Invoke Rite** já aplica o custo em pontos de vida quando necessário. Evite acionar **Vital Sacrifice** separadamente para o mesmo rito. Em **Rite of Knowledge**, você pode resolver manualmente um dos quatro rituais concedidos se ele estiver fora da ficha.

Algumas decisões ficam com o mestre, como confirmar se o alvo pode ver ou ouvir o personagem e determinar a direção de uma criatura marcada fora da cena.

## Dúvidas frequentes

**O assistente abriu a ficha errada. Como escolho outra?**

Cancele a confirmação e selecione apenas o token desejado. Sem um token selecionado, a macro procura o personagem atribuído ao usuário. Se também não houver um personagem atribuído, ela oferece uma lista de fichas elegíveis.

**Subi de nível. Como adiciono as novas habilidades?**

Execute a macro novamente. O módulo ajusta os usos ao mudar de nível, mas é o assistente que adiciona habilidades ausentes e oferece as escolhas de novos ritos. Mantenha os nomes originais em inglês, pois o módulo identifica várias habilidades pelo nome.

**A automação parou depois de mudar de servidor ou mundo. O que faço?**

Execute a macro no novo endereço ou mundo. O módulo vincula a configuração da ficha ao endereço do servidor e ao identificador do mundo.

**Como desfaço a configuração?**

Desativar o módulo mantém as alterações na ficha. Para voltar ao estado anterior, importe o backup JSON pelo diretório de atores do Foundry. Exporte a ficha atual antes de restaurar se quiser preservar o progresso feito desde o backup.

## Créditos e uso pessoal

Automação criada para uma campanha pessoal. O conteúdo da classe *Alternate Blood Hunter* e as regras de terceiros pertencem aos respectivos autores, incluindo **LaserLlama**. O pacote não concede direitos de redistribuição dessas regras. Consulte o [aviso de uso pessoal](PERSONAL-USE.txt).
