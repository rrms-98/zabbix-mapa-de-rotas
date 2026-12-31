<div align="center">

# Mapa de rotas para Zabbix

**A rede óptica no mapa, com o estado das portas ao vivo, dentro do próprio Zabbix.**

[![Versão](https://img.shields.io/badge/vers%C3%A3o-2.04-0275b8)](CHANGELOG.md)
[![Zabbix](https://img.shields.io/badge/Zabbix-7.0%20ou%20mais%20novo-d40000)](docs/instalacao.md#requisitos)
[![Banco](https://img.shields.io/badge/banco-PostgreSQL%20%7C%20MySQL-336791)](docs/instalacao.md#requisitos)
[![Licença](https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-2ea44f)](LICENSE)

[Instalação](docs/instalacao.md) ·
[Guia de uso](docs/guia-de-uso.md) ·
[Referência técnica](docs/referencia.md) ·
[Solução de problemas](docs/solucao-de-problemas.md) ·
[Histórico de versões](CHANGELOG.md)

</div>

![Mapa com as rotas do backbone, uma delas caída, e a lista de enlaces](docs/imagens/visao-geral.webp)

Módulo de frontend para provedores e equipes de NOC. Ele desenha o traçado real dos cabos, liga cada rota às portas que o Zabbix já monitora e mostra tráfego, potência óptica, alertas e disponibilidade no mesmo lugar. Não precisa de agente, serviço externo nem de mudar os seus templates, desde que eles já coletem os itens das interfaces.

> As telas desta documentação usam uma rede fictícia.

## Principais recursos

| Área | O que oferece |
|---|---|
| **Mapa da rede** | Importa KMZ/KML, desenha rotas e pontos, separa rotas que passam no mesmo caminho e oferece nove mapas de fundo. |
| **Estado ao vivo** | Tráfego, uso, potência RX/TX e alertas dos dois lados, atualizados a cada 30 segundos. |
| **Resposta à queda** | Zoom automático na rota que caiu, aviso sonoro e localização do rompimento pela distância do OTDR. |
| **Fibra** | Aviso quando o sinal piora e cálculo da potência esperada, também para enlaces em projeto. |
| **Disponibilidade** | Porcentagem no ar, quedas e tempo fora em 7, 30 e 90 dias, por rota e em relatório com planilha. |
| **Serviços** | L2VC, VPLS, L3VPN e transportes sobre as rotas, com estado e tráfego de cada local. |
| **Redundância** | Enlaces protegidos (LAG): diz se a entrega continua no ar e avisa quando os caminhos dividem o mesmo trecho. |
| **Equipamento em 3D** | Portas, fontes e ventiladores com o estado atual, nos [modelos suportados](docs/referencia.md#equipamentos-em-3d). |
| **Operação em NOC** | Tela cheia e tour automático pelos enlaces, com o gráfico de cada um. |
| **Portabilidade** | Exporta KMZ e faz backup completo, que pode ser restaurado em outro Zabbix. |

## Telas

### Painel da rota

Tráfego, disponibilidade e os dois lados do enlace, abertos com um clique na rota.

![Painel da rota com gráfico de tráfego e disponibilidade em 7, 30 e 90 dias](docs/imagens/painel-da-rota.webp)

### Queda e localização do rompimento

A distância medida no OTDR vira um ponto no mapa, com coordenadas e link para o Google Maps.

![Ponto aproximado do rompimento marcado na rota caída](docs/imagens/rompimento.webp)

### Equipamento em 3D

![Switch em 3D com as portas no ar em verde, CPU, memória e temperatura](docs/imagens/equipamento-3d.webp)

<details>
<summary><b>Ver mais telas</b></summary>

#### Serviços

![VPLS com vários locais desenhada sobre as rotas](docs/imagens/servicos.webp)

#### Enlace protegido

![Enlace protegido com dois caminhos e aviso de trecho em comum](docs/imagens/enlace-protegido.webp)

#### Relatório de quedas

![Relatório com a disponibilidade de cada rota em 30 dias](docs/imagens/relatorio.webp)

#### Potência esperada

![Cálculo da potência esperada comparado com a medida](docs/imagens/potencia.webp)

</details>

## Instalação rápida

No servidor do frontend do Zabbix, seja em Docker ou instalado direto na máquina:

```bash
git clone https://github.com/rrms-98/zabbix-mapa-de-rotas
cd zabbix-mapa-de-rotas
sudo ./install.sh
```

O instalador descobre qual é o caso e pede confirmação antes de mudar algo. Depois, com um usuário Super admin:

1. Abra **Administração > Geral > Módulos** e clique em **Procurar diretório**.
2. Ative **Mapa de rotas**.
3. Abra **Monitoramento > Mapa de rotas**.

Requisitos, instalação manual, Docker Compose, atualização e remoção estão no [guia de instalação](docs/instalacao.md).

## Primeiros passos

1. **Traga as rotas:** use **Importar KMZ** ou **Desenhar rota**.
2. **Vincule as portas:** clique na rota, depois em **Editar**, e escolha o host e a porta de cada lado.
3. **Acompanhe:** a rota passa a mostrar o estado das portas.

| Cor da rota | Significado |
|---|---|
| 🟢 Verde | Todas as portas no ar |
| 🟡 Amarelo | Uso de 80% ou mais, ou problema na potência óptica |
| 🔴 Vermelho | Alguma porta sem link |
| ⚪ Cinza | Sem dado recente, ou host que o usuário não pode ver |
| Cor do desenho | Sem porta vinculada |

O passo a passo de cada recurso está no [guia de uso](docs/guia-de-uso.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Instalação](docs/instalacao.md) | Requisitos, compatibilidade, instalação, atualização e remoção |
| [Guia de uso](docs/guia-de-uso.md) | Como usar cada recurso |
| [Referência técnica](docs/referencia.md) | Itens reconhecidos, regras de estado, cálculos, permissões, dados e acessos externos |
| [Solução de problemas](docs/solucao-de-problemas.md) | Sintomas comuns e o que conferir |
| [Desenvolvimento](docs/desenvolvimento.md) | Estrutura do código e como contribuir |
| [Histórico de versões](CHANGELOG.md) | O que mudou em cada versão |

## Suporte

Encontrou um erro ou tem uma sugestão? [Abra uma issue](https://github.com/rrms-98/zabbix-mapa-de-rotas/issues) com a versão do módulo, a do Zabbix e o que aconteceu. As issues são públicas: esconda nomes de clientes, endereços IP e coordenadas nos prints.

## Licença

Distribuído sob a [AGPL-3.0](LICENSE), a mesma licença do Zabbix. Quem distribuir uma versão modificada, ou a oferecer pela rede, precisa disponibilizar o código dela.

- As bibliotecas em `backbone-map/assets/js/vendor` têm [licenças próprias](backbone-map/assets/js/vendor/LICENCAS.txt).
- Os modelos 3D em `backbone-map/assets/models` são da Huawei e [não entram nesta licença](backbone-map/assets/models/LEIA-ME.txt).

Este é um projeto independente, sem vínculo com a Zabbix SIA nem com os fabricantes citados. As marcas pertencem aos seus donos.

## Apoie o projeto

O módulo é gratuito. Se ele te ajudou, você pode contribuir com qualquer valor pelo Pix.

<details>
<summary><b>Mostrar QR code e código Pix</b></summary>

<img src="docs/imagens/pix-gorjeta.png" alt="QR code do Pix para apoiar o projeto" width="280">

```
00020126580014br.gov.bcb.pix013627e99853-c2d7-46cd-b004-d3ea2b9dbad75204000053039865802BR5913MAPA DE ROTAS6006BRASIL62070503***6304E888
```

</details>
