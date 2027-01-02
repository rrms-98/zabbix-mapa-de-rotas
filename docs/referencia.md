# Referência técnica

[← Voltar ao início](../README.md)

- [Itens reconhecidos](#itens-reconhecidos)
- [Regras de estado](#regras-de-estado)
- [Disponibilidade](#disponibilidade)
- [Potência esperada](#potência-esperada)
- [Equipamentos em 3D](#equipamentos-em-3d)
- [Permissões](#permissões)
- [Dados gravados](#dados-gravados)
- [Acessos externos](#acessos-externos)

## Itens reconhecidos

O módulo usa os itens numéricos que os hosts já têm e não cria nada no Zabbix.

**Como a porta é identificada:** pela etiqueta `interface` do item ou, na falta dela, pelo índice da chave. Exemplo: `net.if.in[ifHCInOctets.48]` é a porta de índice `48`.

| Dado | Unidade | Como é reconhecido |
|---|---|---|
| Estado do link | sem unidade | Chave com `status` ou `oper` |
| Download | `bps` | Chave com `in`, `rx` ou `inOctets` |
| Upload | `bps` | Chave com `out`, `tx` ou `outOctets` |
| Velocidade | `bps` | Chave com `speed` ou `bandwidth` |
| Potência RX | `dBm` | Chave ou nome com RX ou recepção |
| Potência TX | `dBm` | Chave ou nome com TX ou transmissão |

Itens de erro, descarte, limite e estado administrativo são ignorados. A potência é ligada à porta pelo índice ou pelo nome da porta no nome do item. Se não for achada, escolha o item na edição da rota.

## Regras de estado

O estado é consultado a cada 30 segundos. O dado em si é tão recente quanto a última coleta do Zabbix.

| Estado da porta | Condição |
|---|---|
| Caída | Estado do link com valor 2, 6 ou 7 (`down`, `notPresent` ou `lowerLayerDown`) |
| Alerta | Uso de 80% ou mais, alerta de gravidade Atenção ou maior em item de potência, ou RX abaixo da tolerância definida |
| No ar | Link com valor 1 e nenhuma condição acima |
| Sem dado | Última leitura com mais de 15 minutos, ou mais de 24 horas se a porta só tiver o estado do link |

A rota assume o pior estado entre as suas portas, nesta ordem: caída, alerta, sem dado, no ar. Um lado de host que o usuário não pode ver conta como sem dado.

Os pontos ligados a um host seguem os alertas dele: vermelho em gravidade Alta ou Desastre, amarelo em Atenção ou Média. Com mais de um equipamento, vale o pior estado entre eles.

## Disponibilidade

```
disponibilidade = 100 × (1 − tempo fora ÷ tempo com dado)
```

- A rota conta como caída quando **qualquer** porta vinculada fica sem link. Quedas de portas diferentes ao mesmo tempo contam como uma só.
- O enlace protegido só conta como caído quando todos os caminhos caem juntos, ou quando a porta do LAG cai.
- A fonte é o histórico do estado do link. No período em que ele já foi apagado, o módulo usa os alertas de link que o Zabbix guardou.
- Se não houver dado para o período inteiro, a conta começa no primeiro dado, e a tela avisa.
- A porcentagem é arredondada para baixo: 100% só aparece sem nenhuma queda.

Para resultados confiáveis em 90 dias, guarde o histórico do estado do link pelo mesmo tempo. O painel da rota relê esses números a cada 5 minutos, ou quando a rota cai ou volta.

## Potência esperada

```
RX esperado = TX − perda total

perda total = km × perda da fibra
            + emendas × perda por emenda
            + conectores × perda por conector
            + perda extra − ganho
```

| Parâmetro | Valor inicial |
|---|---|
| Fibra em 1310 nm | 0,35 dB/km |
| Fibra em 1550 nm | 0,22 dB/km |
| Emendas | Uma a cada 4 km, com 0,1 dB cada |
| Conectores | 2, com 0,5 dB cada |

Todos podem ser trocados em cada rota. O módulo só aponta diferença a partir de 3 dB, por causa do erro de leitura do próprio SFP.

## Equipamentos em 3D

| Fabricante | Modelos |
|---|---|
| Huawei | S6730-H24X6C, S6730-H48X6C, S6730-H24X4Y4C, S6730-S24X6Q, S6720-50L-HI-48S, S6720-54C-EI-48S-DC |
| Huawei (OLT) | SmartAX MA5800-X7 |
| Huawei (fonte -48 V) | ETP4890 (2U, até 3 retificadores de 30 A) |
| Datacom | DM4370, DM4050 24GX+6XS |
| MikroTik | RB4011iGS+RM (sem Wi-Fi) |
| ZTE | ZXESM R311 (bateria de lítio, 3U) |
| HPE | Instant On 1930 48G |

O modelo é reconhecido pelo inventário e pelos itens do host, ou escolhido à mão. O que aparece depende do que o template coleta: sem item de fonte ou ventilador, a peça fica sem estado.

### OLT Huawei MA5800-X7

O chassi é fixo e as placas entram conforme os itens do host. O módulo reconhece estas chaves, com o índice `quadro.slot` nas placas:

| Chave | Uso |
|---|---|
| `huawei.board.status[0.1]` | Placa no slot 1. O nome do item traz o tipo entre parênteses: `Placa 0/1 (H901GPHF 0123): status`. O valor 2 é normal e 1 é vazio |
| `huawei.board.mode[...]` | Controladora ativa (1) ou reserva (2) |
| `huawei.board.cpu`, `mem.pused`, `flash.pused`, `temp`, `power`, `power.input` | Leituras de cada placa e fonte |
| `huawei.pon.oper[...]`, `huawei.pon.tx.bps[...]`, `huawei.pon.rx.bps[...]` | Estado e tráfego da PON. O nome começa com `PON 0/1/0` |
| `huawei.pon.onu.online`, `total`, `los`, `power` | ONUs da PON |
| `huawei.pon.sfp.tx`, `temp`, `class` | Módulo óptico da PON |

A placa sai do desenho quando o estado dela fica mais de 3 minutos sem leitura enquanto o das outras continua chegando. Se a OLT inteira parar de responder, o desenho mantém as últimas placas.

### Fonte Huawei ETP4890

A controladora não informa o modelo da fonte por SNMP: o módulo a reconhece pelas chaves e pelo tamanho dos módulos.

| Leitura | Chaves aceitas |
|---|---|
| Tensão da rede | `huawei.ac.phase.a.voltage`, `system.ac` |
| Tensão e corrente de saída | `huawei.dc.voltage`, `huawei.dc.current`, `system.dc`, `system.corrente.dc` |
| Quantidade de retificadores | `huawei.rectifier.count`, `system.retificadores` |
| Capacidade e uso | `huawei.rectifier.group.capacity`, `huawei.rectifier.group.load`, `huawei.rectifier.group.load.n1` |
| Energia e baterias | `huawei.dc.power`, `huawei.ac.input.breaker.status`, `huawei.ac.availability.24h`, `huawei.battery.charge.status`, `huawei.battery.string.soc[...]`, `huawei.battery.runtime.estimated` (horas), `huawei.lvd.status[...]` |
| Cada retificador | `huawei.rectifier.status[...]`, `current`, `power`, `voltage`, `ac.voltage`, `temperature`, `efficiency`, `rated.current`, `serial`. O número vem do nome do item, como `Rectifier2` |
| Controladora | `huawei.monitor.status`, `huawei.monitor.software`, `huawei.site.alarm.status`, `huawei.alarms.active.count` |

Para ser lida como fonte, o host precisa ter `huawei.rectifier.count` e `huawei.dc.voltage`, ou as quatro chaves `system.`. Com a capacidade informada, o desenho da ETP4890 só entra sozinho com até 3 módulos de cerca de 30 A. Outras fontes da Huawei com as mesmas chaves podem receber o desenho à mão. Estado 255 (desconhecido) não é mostrado.

### Bateria ZTE ZXESM R311

A bateria não informa o modelo por SNMP: o módulo a reconhece pelas chaves. O prefixo `ztesm.` é aceito nas que começam com `battery.`.

| Leitura | Chaves aceitas |
|---|---|
| Carga | `status.carga`, `battery.soc` |
| Saúde | `status.saude_bateria`, `battery.soh` |
| Situação: 0 carregando, 1 descarregando, 2 online, 3 offline | `status.bateria`, `battery.status` |
| Corrente | `status.corrente`, `battery.current` |
| Tensão da bateria e de saída | `tensao.bateria`, `tensao.saida`, `battery.voltage`, `battery.output_voltage` |
| Temperatura | `status.temperatura`, `battery.temperature` |
| Alarmes e proteções: 1 é em alarme | `battery.alarm.low_soc`, `battery.alarm.overvoltage`, `battery.protection.undervoltage`... ou com `bateria.` no lugar de `battery.` |
| Rede elétrica: 0 é sem energia | `bateria.rede.presente`, `bateria.rede.quedas`, `bateria.rede.tempo`, `bateria.autonomia` |

Para ser reconhecida, o host precisa ter `status.saude_bateria` e `tensao.saida`, ou `battery.soh` e `battery.protection.undervoltage`. Com dois templates no mesmo host, vale a leitura mais nova de cada tipo.

A **autonomia** é a energia que resta (carga × saúde × 100 Ah) dividida pelo consumo. Com a bateria em uso, vale a corrente de agora. Na rede elétrica a corrente é zero: vale a mediana das 10 últimas horas com queda, nos últimos 90 dias, tirada das médias por hora (*trends*) da corrente. Sem nenhuma queda nesse período, o painel mostra "Sem estimativa".

## Permissões

| Ação | User | Admin | Super admin |
|---|:---:|:---:|:---:|
| Ver o mapa, os painéis e os relatórios | ✓ | ✓ | ✓ |
| Calcular rompimento e potência | ✓ | ✓ | ✓ |
| Exportar KMZ | ✓ | ✓ | ✓ |
| Criar, editar e apagar | | ✓ | ✓ |
| Fazer e restaurar backup | | ✓ | ✓ |
| Mudar opções que valem para todos | | ✓ | ✓ |

- Os dados dos hosts seguem as permissões do Zabbix: o que o usuário não pode ler não é enviado ao navegador.
- **Nomes, observações e traçado das rotas são visíveis para todos os usuários com acesso ao módulo.** Não há permissão por rota ou por camada.
- Todo Admin pode editar o mapa inteiro.

## Dados gravados

Ficam no banco do Zabbix, em três tabelas próprias, criadas no primeiro acesso:

| Tabela | Conteúdo |
|---|---|
| `bbmap_layer` | Camadas |
| `bbmap_object` | Rotas, pontos, áreas e serviços, com o traçado e as portas vinculadas |
| `bbmap_config` | Enlaces protegidos, dados extras das rotas e dos pontos, modelos dos equipamentos, animação e sons |

Inclua essas tabelas na rotina de backup do banco. As tabelas do Zabbix não são alteradas. As preferências que valem só para um navegador ficam no próprio navegador.

## Acessos externos

Quem acessa a internet é o navegador, para carregar o fundo do mapa. Os provedores recebem a região que está na tela, mas não os nomes, as portas nem o traçado das rotas.

| Fundo | Origem |
|---|---|
| Ruas, Claro, Escuro | Provedor configurado no Zabbix (OpenStreetMap por padrão) |
| Ruas suave, Cinza claro, Azul noite | `tiles.openfreemap.org` |
| Satélite, Satélite com nomes | `server.arcgisonline.com` (Esri) |
| Relevo | `tile.opentopomap.org` |

Se o OpenFreeMap falhar, o mapa volta para um fundo comum e tenta de novo a cada 10 minutos. O link do Google Maps, no rompimento, só envia as coordenadas quando alguém clica nele. Confira os termos de uso de cada provedor antes de usar em ambiente comercial.
