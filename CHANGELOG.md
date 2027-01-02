# Histórico de versões

As versões mais novas vêm primeiro. Antes de atualizar, faça um backup em **Exportar**.

## 02/01/2027

- **2.10** — Topo da janela do rack e do equipamento sempre em uma linha, com qualquer quantidade de equipamentos. As abas ficam só para os racks; as que não cabem vão para **Mais**. Os equipamentos passam para o menu **Equipamentos**, com a situação, o U e os alertas de cada um, os com problema primeiro, e busca quando são mais de 8.
- **2.09** — Mover equipamentos entre racks. Com todos os racks em fileira, **Ctrl** + clique num equipamento ou numa peça, segure e arraste até o U do outro rack; ou use o botão **Mover equipamentos**, que dispensa o **Ctrl**. Dentro do rack, com o equipamento aproximado, **Mudar de rack** leva sem arrastar. Grava na hora e oferece **Desfazer**, que agora fica mais tempo na tela.
- **2.08** — Mover no rack sem abrir o **Organizar**: **Ctrl** + clique num equipamento, segure e arraste até o U. Grava ao soltar e oferece **Desfazer**.
  Nome do rack: aparece numa placa em cima dele, no 3D, e na aba do topo. Agora também vale para local com um rack só, em **Opções** > **Configurar o rack**.
  Fonte Huawei ETP4890 em 3D, no rack e sozinha: os retificadores entram conforme a quantidade que o Zabbix lê e os LEDs seguem o estado. Tensão da rede, tensão e corrente de saída, uso e autonomia aparecem no topo e em gráficos.

## 01/01/2027

- **2.07** — Local com vários racks abre com todos em fileira, em 3D e com os equipamentos completos, e o resumo do local ao lado: tráfego, sensores, alertas e a situação de cada rack. Um clique aproxima e abre o rack; **Esc** ou **Todos os racks** volta. O equipamento com problema aparece contornado na cor do alerta.
- **2.06** — Vários racks no mesmo local, até 8. Em **Opções**, **Adicionar rack** cria outro e **Configurar o rack** muda o nome ou remove. Cada rack tem a própria aba no topo, com a cor do pior alerta, e o próprio resumo. **Organizar** leva equipamentos e peças de um rack para outro. Um local aceita até 60 equipamentos.

## 31/12/2026

- **2.05** — Rack mais rápido: o 3D é baixado enquanto o Zabbix responde (e já ao clicar no local), a montagem dos equipamentos ficou bem mais leve e, ao reabrir, o rack aparece com a última leitura enquanto a nova chega.
  Bateria: autonomia em horas e minutos, também com o local na rede elétrica, pelo consumo medido nas últimas quedas de energia.
- **2.04** — Bateria: ao clicar nela no rack, os dados aparecem com gráficos de carga, temperatura, corrente e tensão, de 1 hora a 30 dias. A situação da energia fica em cima e os alarmes, juntos no fim.
- **2.03** — Bateria ZTE ZXESM R311 em 3D, no rack e sozinha. Os LEDs do desenho seguem a carga e os alertas; o topo mostra carga, saúde e temperatura, e a aba **Leituras**, tensão, corrente e alarmes.

## 29/12/2026

- **2.02** — Topo do rack e do equipamento com desenho novo: abas de altura inteira, controles alinhados e botão **Opções**, com ícone e explicação em cada item do menu.
- **2.01** — O MikroTik RB4011 segue o visual dos outros equipamentos em 3D: gabinete escuro, conectores de metal com encaixe preto e, em cada porta, LED verde de link e laranja de tráfego.
- **2.00** — MikroTik RB4011iGS+RM em 3D, no rack (com as orelhas que vêm na caixa) e sozinho. Portas com complemento no nome, como `ether4-CLIENTE`, são reconhecidas.
- **1.99** — OLT Huawei SmartAX MA5800-X7 em 3D, no rack e sozinha. O desenho se monta com as placas que o Zabbix lê: placa colocada aparece no slot dela, placa retirada vira tampa. Clicar numa PON mostra as ONUs e o módulo óptico.
- **1.98** — No rack, os dados da porta seguem o desenho do resumo do rack: sem caixas, números grandes, uso em barra e as mesmas cores nos gráficos.
- **1.97** — Ao desenhar ou editar uma rota, o mapa sugere o equipamento e a porta do outro lado, lidos do LLDP. Um clique preenche.
- **1.96** — Aviso nas rotas em que as portas escolhidas não batem com a ligação real, lida do LLDP: **Conferir portas** na lista e, no painel da rota, onde cada porta está ligada de verdade.
- **1.95** — **Ligada em** também leva até o host que só tem o mesmo nome no Zabbix, sem item com o nome do sistema.
- **1.94** — A porta mostra em **Ligada em** o equipamento e a porta do outro lado, lidos do LLDP. Um clique leva até lá. Precisa de um item com os vizinhos no Zabbix (veja o guia).
- **1.93** — Corrige as bordas e os títulos sem negrito que o tema do Zabbix punha no resumo do rack.
- **1.92** — Resumo do rack com desenho novo: sem caixas, no mesmo fundo do rack, com o tráfego em destaque, barras de CPU, memória e temperatura e os alertas embaixo de cada equipamento.
- **1.91** — O rack abre em perspectiva, de porta fechada, com um resumo ao lado: tráfego total, temperatura e energia do local, alertas, espaço livre e a situação de cada equipamento. Em **Sensores do local**, escolha os hosts que medem o ambiente.
- **1.90** — Botão **Mover equipamentos** à vista no rack: arraste com o mouse e veja o U ao lado do cursor. Os equipamentos aparecem com as orelhas parafusadas nos trilhos.
- **1.89** — Topo do rack e do equipamento em uma linha só, com as configurações na engrenagem. Sobra mais altura para o desenho e os dados.
- **1.88** — Dados da porta no rack com desenho novo: medidor de uso, valores grandes e gráficos com degradê. O rack fica com a frente virada para os dados e a porta abre mais.
- **1.87** — Peças sem monitoramento no rack: DIO, patch panel, organizador de cabos, bandeja, régua de tomadas, nobreak e tampa cega.
- **1.86** — Os pontos do mapa viram locais: POP, datacenter ou outro, com marca própria. Clicar num local abre o rack, mesmo com um equipamento só.
- **1.85** — No rack, clicar numa porta mostra os dados dela ao lado: uso, tráfego, potência óptica, alertas e rotas. Vale também para fonte e ventilador.
- **1.84** — Botão **Organizar** no rack: arraste o equipamento para o U certo, ou escreva o número, tire e coloque de volta. O U aparece ao lado do nome.
- **1.83** — O equipamento e o rack em 3D abrem ocupando toda a área do mapa.
- **1.82** — Rack inteiro em 3D, com tamanho em U, portas e laterais configuráveis. Clicar num equipamento aproxima a câmera.
- **1.81** — Rack em 3D com todos os equipamentos do ponto, e a posição (U) de cada um no cadastro.
- **1.80** — Botão **Editar ponto** na janela do equipamento.
- **1.79** — Datacom DM4050 24GX+6XS em 3D.
- **1.78** — Um ponto pode ter vários equipamentos: número no mapa, cor do pior estado e um botão para cada um na janela do 3D.
- **1.77** — Disponibilidade em 7, 30 e 90 dias no painel da rota.
- **1.76** — O clique abre direto a rota mais próxima do mouse. A lista só aparece quando as rotas estão uma em cima da outra.
- **1.75** — Corrige rotas que não abriam em cruzamentos, trechos curtos e embaixo de serviços.

## 28/12/2026

- **1.74** — CPU, memória, temperatura e tempo ligado no topo do equipamento.
- **1.73** — Cartão dos serviços agrupados em tabela, com tráfego.
- **1.72** — Linha agrupada com o mesmo tracejado dos serviços.
- **1.71** — Opção de agrupar serviços que ligam os mesmos lugares.
- **1.70** — Aba de interfaces VLAN no equipamento.
- **1.69** — Clique no host mais fácil e LED das peças sem dado no 3D.
- **1.68** — Conectores, grades e LEDs com relevo no 3D do S6720.
- **1.67** — Painel lateral com situação em blocos e ferramentas recolhíveis.
- **1.66** — Cálculo da potência esperada.
- **1.65** — Cor de estado encostada na porta no 3D.
- **1.64** — Lista de rotas separada por situação.
- **1.63** — Menu de ferramentas em grupos.

## 27/12/2026

- **1.62** — Configurações organizadas em seções.
- **1.60 e 1.61** — Painel da rota com os dois lados frente a frente e ajuste dos LEDs no 3D.
- **1.59** — Cartão do host com alertas, modelo e rotas.
- **1.58** — Aba de alertas com detalhes, repetições e resolvidos recentes.
- **1.55 a 1.57** — Janela do equipamento maior, com uma aba só para o 3D.
- **1.52 e 1.53** — Conector AC ou DC nas fontes, automático ou escolhido à mão.
- **1.50, 1.51 e 1.54** — LEDs das portas, conforme o tráfego, e das fontes e ventiladores.
- **1.47 a 1.49** — Datacom DM4370 em 3D.
- **1.45 e 1.46** — Janela do equipamento com totais, abas e tabelas.
- **1.43 e 1.44** — Mais modelos Huawei S6730 e S6720 em 3D, com fontes e ventiladores.
- **1.42** — Equipamento em 3D ao clicar no host.
- **1.40 e 1.41** — Cartão da VPLS com o tráfego separado por destino.
- **1.39** — Tour em tela cheia.
- **1.38** — Lista lateral em abas e configurações em um painel só.
- **1.33 e 1.34** — Contorno nas rotas e animação mais fluida.

## 26/12/2026

- **1.32** — Painel da rota mais largo, com os hosts lado a lado.
- **1.31** — VPLS com vários locais.
- **1.30** — Código do serviço sugerido pelas VLANs dos hosts.
- **1.29** — Listas recolhíveis.
- **1.28** — Serviços L2VC, L3VPN e transporte, e tráfego escrito no mapa.
- **1.27** — Enlaces protegidos (LAG).
- **1.24 a 1.26** — Fundos do OpenFreeMap, formulário da rota mais largo e correção na busca de hosts.
- **1.23** — Cartão da rota com miniatura do tráfego.
- **1.22** — Localização de rompimento, aviso de potência óptica, relatório de quedas, KMZ e backup.
- **1.20 e 1.21** — Tour pelos enlaces e vínculo de portas mais simples.
- **1.18 e 1.19** — Gráfico no painel da rota.
- **1.15 a 1.17** — Cartão ao passar o mouse e nome real da porta.
- **1.14** — Teste com MySQL e ajuste para o Zabbix 7.4.
- **1.9 a 1.13** — Controles próprios, barra inferior e animação nos dois sentidos.
- **1.8** — Rotas no mesmo caminho lado a lado.
- **1.4 a 1.7** — Zoom na queda, sons e painel lateral redesenhado.
- **1.3** — Primeira versão pública, com instalador.
