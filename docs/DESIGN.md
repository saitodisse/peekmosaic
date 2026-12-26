# Especificação de design do PeekMosaic

## Por que o site tem este desenho

O PeekMosaic ajuda a encontrar uma música e a ler sua cifra enquanto se toca. Em ambos os momentos, o texto precisa ser fácil de ler, especialmente para pessoas idosas. O catálogo deve permitir reconhecer músicas sem esforço e navegar com poucas ações. Na leitura, a cifra tem prioridade sobre os detalhes e controles.

As referências visuais do redesenho definiram duas apresentações para o mesmo catálogo. Os **Cards** dão destaque à capa ou ao retrato. A **Tabela** facilita comparar títulos, artistas e quantidades de versões. A identidade em mosaico liga as duas apresentações e acompanha os temas claro e escuro.

## O que compõe o design

### Cores e temas

A preferência do sistema é aplicada por `prefers-color-scheme`. Os dois temas usam a mesma paleta de marca. A interface deriva fundos e bordas das cores de marca e usa pares específicos de fundo e texto para manter a leitura confortável.

| Cor de marca | Hex | Variável | Uso |
| --- | --- | --- | --- |
| Charcoal Blue | `#264653` | `--charcoal-blue` | Texto e ação principal no tema claro, superfície no escuro |
| Verdigris | `#2a9d8f` | `--verdigris` | Base dos links, sinais positivos e realces discretos |
| Tuscan Sun | `#e9c46a` | `--tuscan-sun` | Foco, seleção no catálogo e ação principal no tema escuro |
| Sandy Brown | `#f4a261` | `--sandy-brown` | Base quente para superfícies claras e realce da ação principal no escuro |
| Burnt Peach | `#e76f51` | `--burnt-peach` | Base para erros, ações destrutivas e filete da linha em foco na tabela |

| Papel | Variável | Claro | Escuro |
| --- | --- | --- | --- |
| Fundo da página | `--pm-canvas` | Tuscan Sun 12% com branco | `#142b35` |
| Superfície | `--pm-surface` | Sandy Brown 5% com branco | `#264653` |
| Campo de entrada | `--pm-field` | Branco | Charcoal Blue 76% com preto |
| Texto principal | `--pm-text` | `#264653` | `#fff4df` |
| Texto secundário | `--pm-muted` | Charcoal Blue 82% com branco | `#c1dce0` |
| Ação principal | `--pm-primary` e `--pm-primary-text` | Azul com texto branco | Dourado com texto azul escuro |
| Seleção do catálogo | `--pm-catalog-focus` e `--pm-catalog-focus-text` | `#e9c46a` com `#142e37` | `#e9c46a` com `#142e37` |
| Borda e foco | `--pm-border`, `--pm-border-strong`, `--pm-accent` | Bordas azuladas e foco verde escuro | Bordas claras e foco dourado |

Use as variáveis de papel nas telas. Reserve os hexadecimais para a definição da paleta e para arquivos de identidade. A navegação ativa, o foco de teclado, o erro e o carregamento precisam ter sinais reconhecíveis além da cor, como contorno, texto, relevo ou mudança de ícone.

### Marca e imagens

| Recurso em `packages/host-app/public/` | Aplicação |
| --- | --- |
| [`logos/main.png`](../packages/host-app/public/logos/main.png) | Palavra Peek em mosaico, com fundo transparente, usada na entrada |
| [`logos/peek-olhos-light.svg`](../packages/host-app/public/logos/peek-olhos-light.svg) e [`logos/peek-olhos-dark.svg`](../packages/host-app/public/logos/peek-olhos-dark.svg) | Símbolo do cabeçalho selecionado pelo tema, ao lado do nome PeekMosaic |
| [`peekmosaic-icon.svg`](../packages/host-app/public/peekmosaic-icon.svg) | Ícone da aba do navegador e opção vetorial no manifesto do aplicativo |
| [`peekmosaic-app-icon-1024.png`](../packages/host-app/public/peekmosaic-app-icon-1024.png) | Ícone de 1024 × 1024 px declarado no manifesto para instalação |
| [`peekmosaic-logo-horizontal.svg`](../packages/host-app/public/peekmosaic-logo-horizontal.svg), [`peekmosaic-logo-vertical.svg`](../packages/host-app/public/peekmosaic-logo-vertical.svg) e [`peekmosaic-logo-vertical-4096.png`](../packages/host-app/public/peekmosaic-logo-vertical-4096.png) | Versões de assinatura disponíveis no repositório |

Preserve a proporção dos logos. O símbolo do cabeçalho acompanha o nome acessível «PeekMosaic, início». Retratos e capas quadradas podem ser recortados para preencher o quadro. Use iniciais quando o retrato estiver ausente ou falhar. Mostre o crédito da foto quando disponível.

A abertura usa a arte de 1594 × 987 px centralizada sobre o fundo do tema. O logo aparece suavemente assim que a imagem carrega. O fade-out começa aos 1,9 s e a abertura termina aos 3 s, mesmo se a imagem demorar a carregar. Com redução de movimento, a abertura é estática e dura até 0,7 s. A abertura é decorativa, permite interação com a página e cede quando o foco de teclado entra no aplicativo.

### Tipografia, espaçamento e controles

- Use Inter com as alternativas do sistema na interface. Use Georgia ou uma serifa equivalente no título do catálogo em Cards e no título do artista. Use fonte monoespaçada para a cifra, código e valores técnicos que precisem de alinhamento.
- O redesenho foi solicitado com aumento de pelo menos 50% em relação ao visual anterior. Para manter o resultado ao evoluir a interface, a especificação exige pelo menos **14 px de texto visível** no host. Textos de interface costumam ficar entre 16 e 20 px. Títulos e textos de leitura têm mais destaque. A cifra mantém controle próprio de ampliação.
- O título do catálogo em Cards varia de aproximadamente 39 a 80 px com a raiz padrão de 16 px. O título da música na barra de leitura varia de 30 a 46 px. O cabeçalho de cada complemento instalado varia de 24 a 32 px.
- Os controles principais do cabeçalho e do catálogo têm pelo menos 50 px de altura. Botões secundários de gerenciamento e seleção manual de arquivos têm pelo menos 44 px. Mantenha o rótulo textual junto ao ícone nas ações em que o significado do ícone pode ser ambíguo.
- Use 8 px de raio em controles, 12 px em cards e painéis e 16 px no destaque do artista. Use bordas para separar superfícies. Reserve a sombra mais forte para o foco dos Cards e uma elevação discreta para o cabeçalho clicável das configurações dos complementos.
- Permita quebra de linhas em descrições, títulos longos e grupos de ação. Preserve a ordem de leitura quando os controles mudarem de linha. Tabelas e cifras com conteúdo intrinsecamente largo podem rolar dentro do próprio painel.

## Como o design funciona nas telas

### Cabeçalho e navegação

O cabeçalho reúne a marca, a busca por música ou artista e os destinos **Início**, **Favoritas** e **Configurações**. A página ativa recebe realce dourado e indicação semântica. Em telas largas, a busca ocupa o espaço entre marca e navegação. Abaixo de 1100 px ela pode ocupar uma linha própria. Em janelas de até 700 px de largura ou 600 px de altura, o cabeçalho acompanha a rolagem para devolver espaço ao conteúdo.

### Catálogo e busca

O cabeçalho da página de um artista tem um campo de busca por título. A busca
ignora acentos e mantém o artista selecionado. Limpar o campo volta à lista do
artista.

A lista abre no Início e também mostra os resultados da busca. O cabeçalho do catálogo dá acesso a ordenação, tamanho da página, Cards ou Tabela, ajuda de atalhos e paginação. As escolhas disponíveis dependem dos dados e recursos publicados pelo complemento.

| Apresentação | Composição | Foco |
| --- | --- | --- |
| Cards | Duas colunas acima de 850 px. Cada card dá destaque à imagem e ao título, com artista e quantidade de versões. A ordenação avança de cima para baixo em uma coluna antes de passar à seguinte | Fundo dourado, texto escuro, contorno e sombra |
| Tabela | Painel com cabeçalho de colunas, título, artista e versões quando disponíveis, com miniatura e separadores horizontais. Em telas estreitas, a tabela geral pode ocultar miniaturas | Linha dourada, texto escuro e filete em Burnt Peach |

Este exemplo mostra a ordem visual de seis músicas em duas colunas.

```text
1   4
2   5
3   6
```

Em uma coluna a sequência é direta. As setas verticais percorrem a coluna visível nos Cards. As horizontais procuram o vizinho na mesma altura e, na borda externa, avançam ou voltam uma página quando disponível. Na Tabela, as horizontais trocam de página. Após a troca horizontal, o foco vai à primeira música da página carregada. Enter abre a música em foco. Home e End levam à primeira e última página. Page Up e Page Down mudam uma página por vez.

A consulta, o artista, o álbum, a página e o tamanho da página podem ser representados por `q`, `artist`, `album`, `page` e `size`. Ao voltar da cifra, restaure o contexto da lista e o foco na música quando disponível.

### Página do artista

O nome e o retrato em destaque vêm primeiro. O retrato chega a 360 px em telas largas. O catálogo do artista ocupa o espaço principal, com recomendações na lateral quando o complemento as fornece e a janela comporta a segunda coluna. Em telas estreitas os blocos ficam empilhados.

Agrupe os controles da lista em duas linhas de função. Na primeira, **Álbum**, **Ordenar por** e **Por página**, nessa ordem quando o filtro de álbum está disponível. Na segunda, Cards, Tabela e Atalhos de um lado, paginação do outro. Quando a própria barra fica estreita, ela reorganiza os controles em função da largura disponível no componente.

Exiba uma imagem por música nos Cards e na Tabela do artista. Use a capa quando conhecida ou o retrato do artista como alternativa. Quando existir metadado de álbum, mostre título e ano se disponível. Se somente uma capa de álbum reconhecida estiver disponível, agrupe por essa capa e apresente a opção como «Capa sem título» acompanhada de uma música de referência. O filtro atua antes da paginação e volta à primeira página. Uma foto genérica de artista não representa um álbum.

### Leitura da cifra

A barra de leitura alinha a identidade à esquerda e os controles de leitura no espaço restante. A foto do artista aparece à esquerda do título quando disponível. O título principal fica nessa barra para poupar espaço no corpo. As margens da cifra são menores que as do catálogo.

- A partir de **100 rem de largura** (1600 px com raiz de 16 px), a leitura renderizada fora do modo de edição pode usar uma lateral direita de `clamp(21rem, 22vw, 28rem)`. O restante fica com a cifra.
- Em telas de até 480 px, a foto fica à esquerda do nome do artista. O título ocupa toda a largura do cartão em uma linha separada. Fonte, transposição e tom ficam na faixa abaixo, com o botão de favorito à direita.
- **Geral** abre por padrão com **Edit**, **Mais** e os atalhos de mídia disponíveis. A troca de cifra pela aba **Versões** mantém essa aba ativa.
- Em telas mais estreitas e na edição, **Detalhes e controles da cifra** começa recolhido. A cifra fica acessível logo abaixo. Abrir o painel revela versões, controles do renderizador, mídia, relações e metadados conforme a disponibilidade.
- **Relações do artista** começa expandida dentro do painel. As sugestões aparecem no início, com nome e miniatura ou iniciais. A tabela de avaliações usa fonte menor que a cifra, respeitando o piso de 14 px.
- Os links de mídia usam botões grandes, ícones e rótulos. Quando há um vídeo válido da versão exibida, **Assistir aqui** carrega o player do YouTube sob demanda. O player tem título acessível e opção de fechar. A ação para abrir o YouTube permanece disponível.
- O indicador de popularidade atual mostra visualizações e, quando há referência válida, a proporção em relação à música mais vista. Um ranking ordinal por música em todo o catálogo é **Planned**. A proporção não pode ser usada como posição em um ranking.
- Mantenha acordes e letras alinhados ao redimensionar. O host amplia a área do renderizador como um conjunto. As setas horizontais navegam no contexto da lista, Ctrl com setas horizontais troca a versão, mais e menos ajustam o tamanho, colchetes transpõem um semitom e Esc volta à lista.

### Favoritas, Configurações e complementos

Quando há versões novas para complementos instalados, **Atualizar todos os
plugins** aparece abaixo do título de Configurações. A seção do Repertório
mostra um resumo do encontro e um link para o ranking completo.

**Favoritas** usa uma lista dedicada com as músicas salvas neste dispositivo. Ao abrir uma cifra por essa tela, a rota guarda a origem para oferecer o retorno às favoritas. A grade e os Cards usam o componente compartilhado [`CatalogCards`](../packages/host-app/src/components/CatalogCards.tsx) do catálogo, com duas colunas em telas largas e uma em telas estreitas. Cada card mostra música, artista, versão salva e os ajustes conhecidos de tom e tamanho da fonte. A imagem vem dos dados da cifra salva e pode aparecer mesmo ao abrir Favoritas diretamente. Use a capa quando disponível, com o retrato como alternativa. O estado vazio informa que ainda não há cifras marcadas e oferece acesso ao catálogo.

**Configurações** reúne complementos instalados, instalação por endereço, sugestões de manifestos e redefinição. Cada complemento instalado tem um cabeçalho largo com nome em destaque, versão e uma ação explícita de abertura. O rótulo distingue configurações de detalhes quando o complemento oferece somente estes últimos. A seta aponta para baixo quando o acordeão está fechado e para cima quando está aberto. Ações como abrir a página, ativar, desativar e remover ficam sob o cabeçalho e são independentes da abertura. O contrato, os serviços declarados e o manifesto completo ficam em um acordeão próprio, que começa fechado sempre que as configurações do complemento são abertas. O endereço do manifesto continua disponível nesse painel.

A **página individual do complemento** mostra nome, descrição, endereço do manifesto e os recursos de que ele dispõe. Os controles específicos vêm do que cada complemento declara. O host aplica a apresentação comum usando o contrato público, sem importar implementações de complementos.

Nos dois importadores locais do catálogo, a área tracejada de **arrastar e soltar** domina o espaço, com realce enquanto um arquivo passa por cima. Os botões de seleção manual ficam à direita quando há espaço e passam para baixo em telas estreitas. O importador de cifras aceita as opções permitidas de arquivos e pastas. O de relações aceita um JSON por vez. A seleção manual funciona pelo teclado. Exiba progresso, confirmação ou falha em texto. A importação por endereço permanece em seu próprio grupo.

### Ajuda e estados de interação

- **Atalhos** abre um diálogo com os comandos de catálogo e leitura. A tecla `?` abre ou fecha a ajuda fora dos campos de edição. O botão **Fechar** e Esc também fecham o diálogo.
- O foco visível deve acompanhar o controle ativo. Botões de acordeão informam seu estado por `aria-expanded` e identificam o conteúdo que controlam. Tabelas mantêm cabeçalhos semânticos e campos mantêm rótulos.
- Carregamento, lista vazia, falha de importação e falha de mídia precisam de mensagem ou alternativa visível. Os estados de seleção, foco e indisponibilidade precisam ser identificáveis nos dois temas.
- Respeite `prefers-reduced-motion` em animações de abertura e realces. Mantenha as ações disponíveis sem animação e sem depender de passar o ponteiro sobre um elemento.

### Decisões de manutenção e validação

| Decisão | Motivo |
| --- | --- |
| Uma paleta com variáveis de papel nos dois temas | Mantém a marca reconhecível e permite ajustar o contraste de cada situação |
| Duas apresentações para a mesma busca | Dá opções de reconhecimento visual e comparação sem duplicar os dados |
| Fluxo vertical nas colunas dos Cards | Faz a sequência de leitura seguir a ordenação escolhida |
| Separar cifra e detalhes nas telas largas | Preserva espaço para tocar com a cifra e mantém os controles próximos |
| Recolher detalhes nas telas menores | Evita que informações complementares empurrem a cifra para baixo |
| Priorizar a área de soltar na importação local | Deixa evidente onde arrastar e mantém uma alternativa acessível pelo teclado |
| Distinguir capa, foto de artista e álbum identificado | Evita atribuir uma música a um álbum com base em uma imagem genérica |

Ao alterar o design, confira os temas claro e escuro, a redução de movimento, textos longos, teclado e largura de aproximadamente 390 px. No catálogo, teste as duas apresentações, a passagem de coluna e a troca de página. Na cifra, confira o comportamento dos dois lados da quebra de 100 rem. Em Configurações, teste a expansão ao clicar no título e no rótulo, Enter e Espaço, os seletores e a área de soltar. Verifique as mensagens de sucesso e falha.

A implementação visual está em [`styles.css`](../packages/host-app/src/styles.css). As rotas estão em [`router.tsx`](../packages/host-app/src/router.tsx). Os componentes de referência são [`Header`](../packages/host-app/src/components/Header.tsx), [`SearchResultsTable`](../packages/host-app/src/components/SearchResultsTable.tsx), [`SearchResultPage`](../packages/host-app/src/components/SearchResultPage.tsx), [`AddonCard`](../packages/host-app/src/components/AddonCard.tsx) e [`AddonArchiveInput`](../packages/host-app/src/components/AddonArchiveInput.tsx). Os detalhes de dados e importação estão em [`CHORD-CHART.md`](CHORD-CHART.md).
