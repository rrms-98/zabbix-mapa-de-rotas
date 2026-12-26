# Mapa de rotas para Zabbix

Módulo de frontend para o Zabbix que mostra rotas de backbone no mapa, com o estado das portas ao vivo.

## O que faz

- **Importa KMZ/KML** do Google Earth: rotas, pontos, áreas, cores e pastas, com prévia antes de gravar.
- **Desenha rotas e pontos** no mapa, ajusta o traçado e calcula a distância.
- **Junta trechos** de um KMZ em uma rota só.
- **Vincula portas dos hosts** aos dois lados da rota, a partir dos itens que o Zabbix já coleta.
- **Mostra ao vivo** tráfego, velocidade, uso, potência óptica RX/TX (dBm) e alertas, a cada 30 segundos.
- **Anima as rotas** no ar e caídas, com efeito, velocidade, sentido, cor e tamanho configuráveis.
- **Seis mapas de fundo:** ruas, claro, escuro, satélite, satélite com nomes e relevo.
- **Tela cheia** para NOC.

## Cores da rota

| Cor | Significado |
|---|---|
| Verde | todas as portas no ar |
| Amarelo | uso de 80% ou mais, ou alerta aberto na potência óptica |
| Vermelho | alguma porta sem link |
| Cinza | sem dado recente, ou um dos lados é de um host que o usuário não pode ver |
| Cor do desenho | sem porta vinculada |

## Requisitos

- Testado no **Zabbix 8.0.1 com PostgreSQL**. Ainda não foi testado no 7.4 nem com MySQL.
- O usuário do banco usado pelo frontend precisa poder criar tabelas.
- O navegador precisa de internet para carregar os mapas de fundo.

## Instalação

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

Para atualizar, substitua a pasta e recarregue a página com Ctrl+F5.

## Permissões

- **Editar:** usuários do tipo Admin e Super admin.
- **Ver:** os demais usuários. Dados de hosts sem permissão de leitura não são enviados ao navegador.
- Os nomes e o traçado das rotas são visíveis para todos os usuários do Zabbix.

## Como as portas são encontradas

O módulo agrupa os itens de cada interface pela etiqueta `interface` ou, na falta dela, pelo índice da chave (ex.: `net.if.in[ifHCInOctets.48]`). A potência óptica vem de itens em `dBm`. Quando ela não é achada sozinha, escolha o item ao editar a rota.

## Dados

Ficam no banco do Zabbix, em tabelas próprias: `bbmap_layer`, `bbmap_object` e `bbmap_config`. Inclua-as no backup.

## Mapas de fundo

Ruas, claro e escuro usam o provedor configurado no Zabbix (OpenStreetMap por padrão). O satélite vem da Esri e o relevo do OpenTopoMap. Confira os termos de uso de cada um antes de usar em ambiente comercial.

## Licença

[AGPL-3.0](LICENSE), a mesma do Zabbix. Quem distribuir uma versão modificada, ou a oferecer pela rede, precisa disponibilizar o código dela.
