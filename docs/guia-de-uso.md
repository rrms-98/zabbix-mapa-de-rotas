# Guia de uso

[← Voltar ao início](../README.md)

**Montar o mapa**
[Importar KMZ](#importar-kmz-ou-kml) · [Desenhar](#desenhar-rotas-e-pontos) · [Vincular portas](#vincular-as-portas) · [Serviços](#serviços) · [Enlaces protegidos](#enlaces-protegidos-lag)

**Acompanhar**
[Tela principal](#tela-principal) · [Painel da rota](#painel-da-rota) · [Equipamento em 3D](#equipamento-em-3d) · [Quedas](#quando-uma-rota-cai) · [NOC](#uso-em-tv-de-noc)

**Ferramentas**
[Rompimento](#localizar-um-rompimento) · [Potência](#potência-esperada) · [Relatórios](#relatórios) · [Backup](#exportar-e-fazer-backup) · [Configurações](#configurações)

> Criar e editar exige um usuário Admin ou Super admin. Os demais veem o mapa e usam as consultas.

## Tela principal

![Tela principal com a lista de enlaces e o mapa](imagens/visao-geral.webp)

- **Situação:** no topo da lista, quantas rotas estão caídas, em alerta e no ar.
- **Abas:** **Enlaces**, **Serviços** e **Protegidos**. O que tem problema sobe para o topo.
- **Busca:** procura nas três abas de uma vez.
- **Barra de baixo:** legenda, tour, serviços, tráfego no mapa, som e configurações.

Passe o mouse sobre uma rota para ver o resumo e clique para abrir os detalhes. Quando várias passam lado a lado, vale a mais próxima do mouse. Se estiverem uma em cima da outra, aparece uma lista para você escolher.

![Cartão com o resumo da rota ao passar o mouse](imagens/cartao-ao-passar-o-mouse.webp)

## Importar KMZ ou KML

1. Clique em **Importar KMZ** e escolha um arquivo `.kmz` ou `.kml`, como os do Google Earth.
2. Confira a prévia de rotas, pontos, áreas, cores e pastas.
3. Confirme para gravar.

Se uma rota veio dividida em vários trechos, use **Selecionar**, marque os trechos e junte tudo em uma rota só.

## Desenhar rotas e pontos

- **Desenhar rota:** clique no mapa para marcar o caminho e dê um duplo clique para terminar. **Esc** cancela.
- **Novo local:** marca um POP, um datacenter ou outro lugar. No mapa, o POP é redondo e o datacenter é quadrado. Ligado a um host, o local passa a mostrar os alertas dele.
- **Vários equipamentos no mesmo local:** clique no local, depois em **Editar local** e em **+ Outro equipamento**. O mapa sugere os hosts das rotas que terminam ali. O ponto mostra a quantidade e a cor do pior estado. Se os equipamentos já tinham um ponto cada, junte todos em um e apague os outros.
- **Ajustar o traçado:** na edição da rota, arraste os pontos. Os círculos menores criam um ponto novo, e o botão direito apaga.

## Vincular as portas

1. Clique na rota e em **Editar**.
2. Em **Portas vinculadas**, escolha o host e a porta do **lado A** e do **lado B**.
3. Confira os itens de **Potência RX** e **Potência TX**. Se não forem achados sozinhos, escolha na lista.
4. Ligue **Avisar se o sinal piorar** para guardar a potência normal e escolher a queda tolerada.
5. Informe o **comprimento da fibra**, se tiver a medida do OTDR. Ele melhora o cálculo do rompimento e da potência.
6. Clique em **Salvar**.

![Edição da rota com as portas dos dois lados](imagens/editar-rota.webp)

Uma rota aceita até 20 pares de portas. Para saber quais itens são reconhecidos, veja a [referência técnica](referencia.md#itens-reconhecidos).

## Painel da rota

![Painel da rota](imagens/painel-da-rota.webp)

| Parte | O que mostra |
|---|---|
| Gráfico | Download e upload, ou potência óptica, em 1 hora, 6 horas, 24 horas, 7 dias ou 30 dias |
| Disponibilidade | Porcentagem no ar, quedas e tempo fora em 7, 30 e 90 dias. **Ver quedas** abre a lista das últimas |
| Alertas | Problemas abertos nas portas, com a gravidade do Zabbix |
| Lado A e lado B | Tráfego, uso, velocidade e potência, frente a frente |

O botão no canto do painel alterna entre o tamanho amplo e o compacto.

## Equipamento em 3D

Clique em um local do mapa para abrir o rack, ou no nome do host no painel da rota para abrir só o equipamento. Se o Zabbix não informar um modelo suportado, escolha na lista; para quem pode editar, a escolha fica guardada para todos.

![Equipamento em 3D](imagens/equipamento-3d.webp)

- Troque de equipamento pelo menu no topo, que mostra o nome do que está aberto. Com o rack aberto, ele se chama **Equipamentos** e traz a quantidade e a cor do pior alerta. A lista mostra a situação, o U e os alertas, os com problema primeiro; com mais de 8, aparece uma busca (**Enter** abre o primeiro).
- As abas do topo são os racks. As que não cabem na tela ficam em **Mais**.
- O **Rack** mostra o armário do local com todos os equipamentos. As opções citadas abaixo ficam no botão **Opções**, no topo:
  - Clique num equipamento para aproximar, e em **Abrir equipamento** para ver a lista de portas e os alertas dele.
  - Com o equipamento perto, clique numa porta, fonte ou ventilador: os dados abrem ao lado, com os gráficos de tráfego e de potência óptica. **Esc** volta um passo por vez.
  - Clique na porta para abrir ou fechar. **Tirar as portas** e **Tirar as laterais** valem só na sua tela.
  - Ao lado do rack inteiro fica o resumo: portas com link, espaço livre, alertas abertos, tráfego total e a temperatura, a CPU e a memória de cada equipamento. Clique em um equipamento da lista para aproximar.
  - O **tráfego total** é a soma das portas físicas de todos os equipamentos. Agregações (Eth-Trunk), VLANs e túneis ficam de fora, porque repetem o tráfego das portas. O que passa de um equipamento para outro no mesmo rack conta nos dois.
  - **Sensores do local** escolhe até 6 hosts que medem o ambiente: sensor de temperatura, nobreak, retificador ou bateria. O resumo mostra sozinho a temperatura, a umidade, a tensão, a carga e a situação da energia. A situação da energia só aparece se o item tiver mapa de valores no Zabbix.
  - **Configurar o rack** muda o nome, que aparece numa placa em cima do rack e na aba do topo, o tamanho (de 4 a 60 U), o modelo (fechado ou aberto), as portas e as laterais, para todos. Só aparece para quem pode editar o mapa. O padrão é um rack fechado de 44 U.
  - **Adicionar rack** cria outro rack no mesmo local, com nome e tamanho próprios, até 8. Com dois ou mais, o local abre com todos os racks em fileira e o resumo do local inteiro ao lado. O equipamento com problema aparece contornado na cor do alerta. Clique num rack para abrir só ele, com o próprio resumo; **Esc** ou **Todos os racks**, no topo, volta para a fileira. Cada rack tem também uma aba no topo, com a cor do pior alerta. Os sensores valem para o local inteiro. Para levar um equipamento ou uma peça, use **Organizar** > **Mudar de rack**, ou o campo **Rack** em **Editar local**. Para remover um rack vazio, use **Configurar o rack**.
  - **Organizar** põe cada equipamento no U certo: arraste no desenho, com o U aparecendo ao lado do mouse, ou escreva o número na lista. O botão **Mover equipamentos**, embaixo do rack, e o **Mudar o U**, com o equipamento aproximado, abrem a mesma tela. **Tirar** deixa o equipamento fora do rack, sem apagar do local; **Colocar** traz de volta. Nada muda para os outros até você clicar em **Salvar**.
  - **Ctrl + clique** num equipamento ou numa peça, segurando e arrastando, também muda o U, sem abrir o **Organizar** (no Mac, **Command**). Ele para no U livre mais perto do mouse. Atenção: aqui a mudança vale para todos assim que você solta. O aviso que aparece traz o botão **Desfazer**. Só funciona para quem pode editar o mapa, com o rack inteiro na tela.
  - **Mover entre racks**: com todos os racks em fileira, **Ctrl + clique** num equipamento ou numa peça, segure e arraste até o U do outro rack. Uma dica ao lado do mouse mostra o rack e o U. O botão **Mover equipamentos**, embaixo, faz o mesmo sem o **Ctrl**; **Concluir** ou **Esc** termina. Dentro de um rack, clique no equipamento para aproximar e use **Mudar de rack**: ele entra no outro em posição automática. Nos dois casos a mudança vale para todos na hora, e o aviso traz **Desfazer**. Se não houver espaço no outro rack, o equipamento volta para onde estava.
  - **+ Peça sem monitoramento**, dentro de **Organizar**, põe no rack DIO, patch panel, organizador de cabos, bandeja, régua de tomadas, nobreak ou tampa cega, com altura de 1 a 10 U. São só desenho: não têm alertas nem portas. O nome é opcional e, quando existe, aparece ao lado do rack.
  - O U 1 é o de baixo. Equipamento sem U informado fica em posição automática, de cima para baixo. O U também pode ser informado em **Editar local**.
  - Equipamento sem desenho 3D aparece como uma caixa cinza.
- Na fonte Huawei ETP4890 o desenho mostra os retificadores que o Zabbix lê; gaveta vazia aparece com tampa. Clique na parte dos disjuntores para ver a rede elétrica, a saída, as baterias e a autonomia, num retificador para ver os dados dele, ou na controladora. O Zabbix não informa em qual gaveta está cada retificador: o desenho segue a ordem dos números.
- Na OLT Huawei MA5800-X7 o desenho se monta sozinho com as placas que o Zabbix lê. Ao colocar uma placa, ela aparece no slot assim que o Zabbix a descobrir; ao retirar, o slot volta a ter a tampa em alguns minutos. Clique numa placa para ver CPU, memória e temperatura, ou numa PON para ver as ONUs e o módulo óptico.
- Arraste para girar e use **Frente** e **Traseira** para trocar a face.
- Clique em uma porta, fonte ou ventilador para ver os dados.
- As abas trazem as portas, VLANs, fontes, ventiladores, sensores e alertas.
- Se uma fonte aparecer com o conector errado, clique nela e escolha **AC** ou **DC**.

![Rack em 3D com dois equipamentos](imagens/rack-3d.webp)

Veja os [modelos suportados](referencia.md#equipamentos-em-3d).

### O que está ligado em cada porta

Ao clicar numa porta, no rack ou no equipamento, a linha **Ligada em** mostra o equipamento e a porta do outro lado. Clique no nome para ir até lá, já com a porta escolhida.

- A informação vem do **LLDP**, que precisa estar ligado nas portas dos equipamentos e coletado pelo Zabbix.
- Basta um dos lados informar. Quando só o vizinho informa, aparece **informado pelo outro lado**.
- Com a porta sem link, a linha vira **Estava ligada em** enquanto a última leitura ainda valer.
- Vizinho que não está no Zabbix aparece só com o nome.

O mapa também confere as rotas com duas portas vinculadas. Se uma delas estiver ligada em outro equipamento ou em outra porta, a rota mostra **Conferir portas** na lista, e o painel dela diz onde a porta está ligada de verdade.

Ao desenhar ou editar uma rota, escolha a porta de um lado: se o LLDP souber onde ela está ligada, aparece a sugestão com o botão **Usar no lado B**. Nada é preenchido sem o clique.

O aviso não aparece quando não dá para ter certeza: porta sem LLDP, VLAN ou agregação, vizinho fora do Zabbix ou nomes de porta que não dá para comparar.

O módulo lê estes itens de cada host:

| Chave | Tipo | Conteúdo |
|---|---|---|
| `lldp.neighbors` | Texto | Lista em JSON: `[{"port": "100GE0/0/1", "name": "SW-EXEMPLO-02", "peer": "100GE0/0/2"}]`, com a porta daqui, o nome do vizinho e a porta dele |
| `lldp.local.name` ou `system.name` | Caractere | Nome configurado no equipamento (`sysName`), usado para achar o host do vizinho |

## Serviços

Na aba **Serviços**, clique em **Novo serviço** e escolha o tipo:

| Tipo | Uso | Locais |
|---|---|---|
| L2VC | Circuito ponto a ponto | 2 |
| VPLS | Rede de camada 2 | Vários |
| L3VPN | VRF | Vários |
| Transporte | Outros circuitos | 2 |

Informe o código, os locais e, em cada um, a porta de onde sai o tráfego: a Vlanif, a subinterface ou a porta do cliente. O módulo sugere o código pelas VLANs dos hosts. Em VPLS e L3VPN, escolha se os locais falam **todos entre si** ou **só com o principal**.

![VPLS com vários locais](imagens/servicos.webp)

Serviços que ligam os mesmos lugares podem ser agrupados em uma linha só. Clique nela para escolher um.

## Enlaces protegidos (LAG)

Use para saber se uma entrega continua no ar quando um dos caminhos cai.

1. Vincule antes as portas físicas às rotas.
2. Na aba **Protegidos**, clique em **Novo enlace protegido**.
3. Cadastre de 2 a 16 caminhos. Se um caminho passa por mais de uma rota, acrescente todas.
4. Se quiser o tráfego total, informe a porta do LAG (Eth-Trunk ou Port-channel).

![Enlace protegido](imagens/enlace-protegido.webp)

| Estado | Significado |
|---|---|
| Protegido | Os caminhos estão no ar |
| Reserva insuficiente | Se um caminho cair, o que sobra não comporta o tráfego |
| Sem proteção ou Proteção reduzida | Um caminho caiu, mas a entrega continua |
| Fora do ar | Todos os caminhos caíram, ou a porta do LAG caiu |

O módulo também avisa quando os caminhos passam juntos pelo mesmo trecho: um único rompimento ali derrubaria os dois.

## Quando uma rota cai

- A rota fica vermelha e sobe para o topo da lista.
- Com o **Zoom na queda** ligado, o mapa aproxima dela e apaga as outras.
- O som toca e se repete conforme a configuração. **Silenciar** interrompe.
- O painel mostra os alertas e há quanto tempo a porta está sem link.

![Painel de uma rota caída](imagens/queda.webp)

## Localizar um rompimento

1. Abra **Rompimento** no menu ou no painel da rota.
2. Escolha de que ponta a medição foi feita. Confira no mapa se **OTDR aqui** está no lugar certo.
3. Digite a distância medida.
4. Informe o comprimento total da fibra, para descontar a sobra de cabo.
5. Use **Abrir no Google Maps** ou **Copiar coordenadas** para enviar à equipe. **Marcar para todos** deixa o ponto visível no mapa.

![Localização do rompimento](imagens/rompimento.webp)

O ponto é aproximado, porque a sobra de cabo não é igual em todo o trajeto.

## Potência esperada

Calcula quantos dBm devem chegar em cada lado, a partir do comprimento da fibra, das emendas, dos conectores e do TX, e compara com o medido. Também funciona para um enlace que ainda não está no mapa.

![Cálculo da potência esperada](imagens/potencia.webp)

Em **Ajustar perdas** você troca os valores usados. É uma estimativa: a leitura do próprio SFP pode errar de 2 a 3 dB. Veja a [conta completa](referencia.md#potência-esperada).

## Relatórios

- **Quedas:** disponibilidade, número de quedas e tempo fora em 7, 30 ou 90 dias. Clique em uma linha para ver cada queda e use **Baixar planilha** para levar tudo em CSV.
- **Potência óptica:** ordena as portas da que mais perdeu sinal para a que menos perdeu e permite gravar a potência atual como a normal.

![Relatório de quedas](imagens/relatorio.webp)

## Exportar e fazer backup

| Opção | O que leva |
|---|---|
| KMZ | Desenho, nomes, cores e observações, para o Google Earth |
| Backup | Tudo: camadas, rotas, portas vinculadas, serviços, enlaces protegidos, animação e sons |

Ao restaurar, você escolhe entre acrescentar ao mapa atual ou substituir tudo. Os hosts são encontrados pelo nome técnico, então o backup serve também em outro Zabbix.

> O arquivo de backup descreve a sua rede. Guarde em lugar seguro.

## Configurações

![Configurações do mapa](imagens/configuracoes.webp)

| Aba | O que ajusta |
|---|---|
| Mapa | Fundo, serviços, tráfego, separação de rotas e zoom na queda |
| Animação | Efeito, velocidade, sentido, cor e tamanho |
| Sons | Som de cada aviso, repetição e volume |
| Tour | Tempo em cada enlace, tela cheia e volta completa |

Cada seção diz se a opção vale **só neste navegador**, com efeito imediato, ou **para todos os usuários**, que só muda depois de salvar.

![Configuração da animação das rotas](imagens/animacao.webp)

## Uso em TV de NOC

1. Abra **Configurações > Tour**, escolha o tempo em cada enlace e ligue **Iniciar em tela cheia**.
2. Clique em **Iniciar tour**.

O tour passa por cada rota com porta vinculada, pausa quando alguém mexe no mapa e dá lugar ao zoom quando uma rota cai.

O navegador só libera som depois de um clique na página. Em uma TV que abre sozinha, permita o som do site nas configurações do Chrome ou abra o navegador com `--autoplay-policy=no-user-gesture-required`. Mantenha a aba em primeiro plano, porque o navegador pode atrasar avisos em abas escondidas.
