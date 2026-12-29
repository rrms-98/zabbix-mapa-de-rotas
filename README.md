# Mapa de rotas para Zabbix

Módulo de frontend para o Zabbix que mostra rotas de backbone no mapa, com o estado das portas ao vivo.

## O que faz

- **Importa KMZ/KML** do Google Earth: rotas, pontos, áreas, cores e pastas, com prévia antes de gravar.
- **Desenha rotas e pontos** no mapa, ajusta o traçado e calcula a distância.
- **Junta trechos** de um KMZ em uma rota só.
- **Vincula portas dos hosts** aos dois lados da rota, a partir dos itens que o Zabbix já coleta.
- **Mostra ao vivo** tráfego, velocidade, uso, potência óptica RX/TX (dBm) e alertas, a cada 30 segundos.
- **Gráfico no painel da rota:** clique na rota para ver download e upload em gradiente, com média e pico de 1 hora, 6 horas, 24 horas ou 7 dias. Embaixo, os hosts dos dois lados aparecem lado a lado, com tráfego, potência e uso. O painel pode ser amplo ou compacto, em cada navegador.
- **Anima as rotas** no ar e caídas, com efeito, velocidade, sentido, cor e tamanho configuráveis.
- **Zoom na queda:** quando uma rota cai, o mapa aproxima dela, apaga as outras e mostra a porta sem link. Dá para desligar em cada navegador.
- **Tour pelos enlaces:** passa sozinho por cada rota com porta vinculada, com o painel e o gráfico abertos. O tempo por enlace é configurável, de 5 segundos a 2 minutos, em cada navegador. Pode começar em tela cheia, só com o mapa, como no F11. Pausa quando alguém mexe no mapa e dá lugar ao zoom quando uma rota cai.
- **Localiza rompimentos:** digite a distância medida no OTDR e o módulo mostra o ponto na rota, com coordenadas e link para o Google Maps. Conta a sobra de cabo quando o comprimento da fibra é informado.
- **Calcula a potência esperada:** pelos km, emendas, conectores e TX, mostra quantos dBm devem chegar em cada lado e compara com o medido. Também serve para planejar um enlace novo.
- **Avisa quando o sinal piora:** guarda a potência RX normal de cada porta e deixa a rota amarela quando ela cai, por exemplo, 3 dB. O painel mostra a potência em gráfico de até 30 dias.
- **Serviços (L2VC, VPLS, L3VPN e transportes):** arcos por cima das rotas, com o número do serviço, porta vinculada, tráfego, estado e histórico. Dá para ligar e desligar todos, um tipo ou um só. VPLS e L3VPN aceitam vários locais, falando todos entre si ou só com o principal, e cada curva mostra o tráfego do destino dela. O VC ID é sugerido pelas VLANs dos hosts. Os que ligam os mesmos lugares podem ser agrupados numa linha só, que se abre no clique.
- **Equipamento em 3D:** clique no nome do host para ver o switch, girar e ver as portas no ar em verde, com os LEDs piscando conforme o tráfego. Nos S6730 e no S6720-50L-HI-48S, o conector da fonte muda para DC quando o Zabbix informa o tipo de alimentação. Se ele não informar, clique na fonte e escolha AC ou DC. Clique numa porta, fonte ou ventilador para ver os dados que o Zabbix tem. Por enquanto: Huawei S6730-H24X6C, S6730-H48X6C, S6730-H24X4Y4C, S6730-S24X6Q, S6720-50L-HI-48S e S6720-54C-EI-48S-DC, Datacom DM4370 e Instant On 1930 48G.
- **Tráfego no mapa:** escreve em cada rota e serviço a porta e quanto está passando.
- **Enlaces protegidos (LAG):** junta as rotas por onde uma entrega passa e diz se ela continua no ar quando uma cai. Avisa quando a capacidade que sobra não basta, quando os caminhos passam juntos pelo mesmo trecho e quando uma porta parece fora do LAG.
- **Disponibilidade no painel da rota:** clique na rota para ver a porcentagem no ar, as quedas e o tempo fora em 7, 30 e 90 dias, com a lista das últimas quedas.
- **Relatório de quedas:** disponibilidade, número de quedas e tempo fora de cada rota em 7, 30 ou 90 dias, com planilha. Usa o histórico e os alertas de link que o Zabbix já guarda.
- **Exporta KMZ e faz backup:** o backup leva tudo, inclusive os vínculos, e pode ser restaurado em outro Zabbix.
- **Rotas no mesmo caminho lado a lado:** cada uma na sua faixa, com cor e animação próprias. O clique abre a que está mais perto do mouse; só aparece uma lista quando estão uma em cima da outra.
- **Sons 8-bit:** dez sons gerados no navegador para queda, volta e uso alto, com repetição, volume e botão de silenciar.
- **Nove mapas de fundo:** ruas, ruas suave, cinza claro, claro, azul noite, escuro, satélite, satélite com nomes e relevo.
- **Lista em abas:** enlaces, serviços e enlaces protegidos, cada item com estado, tráfego e uso. O que está caído ou em alerta sobe para o topo, a busca olha as três abas de uma vez e as rotas podem ser recolhidas.
- **Configurações num painel só:** mapa de fundo, animação, sons e tour, cada um na sua aba. O que vale só para o seu navegador muda na hora; o que vale para todos pede para salvar.
- **Contorno nas rotas:** escuro nos mapas claros e branco nos escuros e no satélite, para o traçado não sumir no fundo.
- **Tela cheia** para NOC, com painel de rotas que recolhe.

## Telas

**Painel da rota,** com gráfico de download e upload, uso e potência óptica de cada ponta:

![Mapa com o painel da rota aberto](docs/painel-da-rota.png)

**Cartão ao passar o mouse** na rota:

![Cartão com estado, portas, potência e tráfego da rota](docs/cartao-ao-passar-o-mouse.png)

**Edição da rota:** ajuste do traçado e vínculo com as portas dos dois lados:

![Rota em edição, com os pontos do traçado e as portas vinculadas](docs/editar-rota.png)

**Equipamento em 3D** com o estado de cada porta (dados de exemplo):

![Switch em 3D com as portas no ar em verde](docs/equipamento-3d.png)

**Serviços** L2VC e VPLS desenhados por cima das rotas:

![Mapa com os arcos dos serviços e o número de cada um](docs/servicos.png)

**Rompimento:** a distância medida no OTDR vira um ponto no mapa:

![Rota com o ponto aproximado do rompimento marcado](docs/rompimento.png)

**Animação das rotas** no ar e caídas:

![Painel de configuração da animação das rotas](docs/animacao.png)

**Sons 8-bit** para queda, volta e uso alto:

![Painel de configuração dos sons](docs/sons.png)

## Cores da rota

| Cor | Significado |
|---|---|
| Verde | todas as portas no ar |
| Amarelo | uso de 80% ou mais, ou alerta aberto na potência óptica |
| Vermelho | alguma porta sem link |
| Cinza | sem dado recente, ou um dos lados é de um host que o usuário não pode ver |
| Cor do desenho | sem porta vinculada |

## Requisitos

- **Zabbix 7.0 ou mais novo.** A versão 1.32 foi testada no 8.0.1 com PostgreSQL, e a 1.14 também no 7.4.17 com PostgreSQL e MySQL 8.4. No 7.0.33, a última testada foi a 1.3.
- O usuário do banco usado pelo frontend precisa poder criar tabelas.
- O navegador precisa de internet para carregar os mapas de fundo.

## Instalação

### Com o instalador

O mesmo script serve para Docker e para Zabbix instalado direto na máquina. Ele descobre qual é o caso e pede confirmação antes de mudar algo.

```bash
curl -fsSL https://raw.githubusercontent.com/rrms-98/zabbix-mapa-de-rotas/main/install.sh | sudo bash
```

Ou, para ler o script antes:

```bash
git clone https://github.com/rrms-98/zabbix-mapa-de-rotas
cd zabbix-mapa-de-rotas
sudo ./install.sh
```

Depois, no Zabbix: **Administração > Geral > Módulos > Procurar diretório**, ative **Mapa de rotas** e abra **Monitoramento > Mapa de rotas**.

| Opção | Para que serve |
|---|---|
| `--docker` / `--native` | escolher, se a máquina tiver os dois |
| `--container NOME` | escolher o container web, se houver mais de um |
| `--path PASTA` | frontend fora da pasta padrão |
| `--uninstall` | remover o módulo (as rotas continuam no banco) |
| `--yes` | não pedir confirmação |

Para atualizar, rode o instalador de novo e recarregue a página com Ctrl+F5.

**No Docker Compose**, ele copia o módulo para `modules/backbone-map`, ao lado do seu compose, e monta a pasta por um arquivo `docker-compose.override.yml`. O seu arquivo não é alterado. O container web é recriado na primeira instalação, e o site fica fora por alguns segundos. Se já existir um override, ele não mexe: mostra a linha para você acrescentar.

**Em container sem Compose**, o módulo é copiado para dentro dele e some se o container for recriado.

### Manual

1. Copie a pasta `backbone-map` para dentro da pasta `modules` do frontend (em geral `/usr/share/zabbix/modules`).
2. No Zabbix, abra **Administração > Geral > Módulos** e clique em **Procurar diretório**.
3. Ative **Mapa de rotas**.
4. Abra **Monitoramento > Mapa de rotas**. As tabelas são criadas nesse primeiro acesso.

Com Docker, monte a pasta no container web:

```yaml
services:
  web:
    volumes:
      - ./modules/backbone-map:/usr/share/zabbix/modules/backbone-map:ro
```

Para atualizar à mão, substitua a pasta e recarregue a página com Ctrl+F5.

## Permissões

- **Editar:** usuários do tipo Admin e Super admin.
- **Ver:** os demais usuários. Dados de hosts sem permissão de leitura não são enviados ao navegador.
- Os nomes e o traçado das rotas são visíveis para todos os usuários do Zabbix.

## Som na TV do NOC

O navegador só libera som depois de um clique na página. Para uma TV que abre sozinha, permita o som do site nas configurações do Chrome ou abra-o com `--autoplay-policy=no-user-gesture-required`. Com a aba em segundo plano, o navegador pode atrasar o aviso.

## Como as portas são encontradas

O módulo agrupa os itens de cada interface pela etiqueta `interface` ou, na falta dela, pelo índice da chave (ex.: `net.if.in[ifHCInOctets.48]`). A potência óptica vem de itens em `dBm`. Quando ela não é achada sozinha, escolha o item ao editar a rota.

## Dados

Ficam no banco do Zabbix, em tabelas próprias: `bbmap_layer`, `bbmap_object` e `bbmap_config`. Inclua-as no backup.

## Mapas de fundo

"Ruas suave", "Cinza claro" e "Azul noite" vêm do [OpenFreeMap](https://openfreemap.org), gratuito e sem chave. São desenhados no navegador com o [MapLibre](https://maplibre.org), que vem junto com o módulo, então ficam nítidos em qualquer zoom, mas pedem um navegador com WebGL 2 e acesso a `tiles.openfreemap.org`. Se o serviço falhar, o mapa volta sozinho para um dos fundos comuns e tenta de novo a cada 10 minutos.

Ruas, claro e escuro usam o provedor configurado no Zabbix (OpenStreetMap por padrão). O satélite vem da Esri e o relevo do OpenTopoMap. Confira os termos de uso de cada um antes de usar em ambiente comercial.

## Licença

[AGPL-3.0](LICENSE), a mesma do Zabbix. Quem distribuir uma versão modificada, ou a oferecer pela rede, precisa disponibilizar o código dela. As bibliotecas em `backbone-map/assets/js/vendor` têm [licenças próprias](backbone-map/assets/js/vendor/LICENCAS.txt). Os modelos 3D em `backbone-map/assets/models` são da Huawei e não entram nesta licença.

## Apoie o projeto

O módulo é gratuito. Se ele te ajudou e você quiser pagar um café, o Pix é de valor livre:

<img src="docs/pix-gorjeta.png" alt="QR code do Pix para apoiar o projeto" width="320">

Pix Copia e Cola:

```
00020126580014br.gov.bcb.pix013627e99853-c2d7-46cd-b004-d3ea2b9dbad75204000053039865802BR5913MAPA DE ROTAS6006BRASIL62070503***6304E888
```
