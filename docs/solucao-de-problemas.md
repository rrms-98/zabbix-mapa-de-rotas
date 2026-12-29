# Solução de problemas

[← Voltar ao início](../README.md)

## Instalação

| Sintoma | O que conferir |
|---|---|
| O módulo não aparece na lista | Clique em **Procurar diretório** em **Administração > Geral > Módulos**. A pasta deve ser `modules/backbone-map`, com o `manifest.json` direto dentro dela, e o servidor web precisa conseguir lê-la. |
| O menu **Mapa de rotas** não aparece | O módulo está ativo? O papel do usuário permite acesso a módulos? Confira em **Usuários > Papéis de usuário**. |
| Erro de banco no primeiro acesso | O usuário do banco usado pelo frontend precisa poder criar tabelas. |
| A tela ficou estranha depois de atualizar | Recarregue com **Ctrl+F5**. |
| O módulo sumiu em Docker | O container foi recriado sem o volume. Monte a pasta como mostra a [instalação manual](instalacao.md#instalação-manual). |

## Mapa

| Sintoma | O que conferir |
|---|---|
| Fundo vazio | O navegador precisa acessar os [servidores de mapa](referencia.md#acessos-externos). Teste outro fundo em **Configurações > Mapa**. |
| O fundo mudou sozinho | O OpenFreeMap não respondeu e o módulo usou um fundo comum. Ele tenta de novo a cada 10 minutos. |
| O 3D não abre | O navegador precisa de WebGL com aceleração de vídeo. Os dados continuam nas outras abas. |
| Animação lenta | Desligue **Animar as rotas** em **Configurações > Animação**. Vale só para aquele navegador. |

## Portas e estado

| Sintoma | O que conferir |
|---|---|
| A porta não aparece na busca | O host tem itens numéricos de estado ou de tráfego dela? Veja os [itens reconhecidos](referencia.md#itens-reconhecidos). |
| A potência não aparece | O item precisa ter a unidade `dBm`. Escolha-o na edição da rota. |
| Rota cinza | O item parou de coletar, está sem dado recente ou o usuário não tem acesso a um dos hosts. Confira em **Monitoramento > Dados recentes**. |
| Rota amarela sem uso alto | A potência está abaixo da normal gravada ou há um alerta aberto no item de potência. |
| Tráfego zerado ou em dobro, alternando | O intervalo de coleta pode ser menor do que o tempo que o equipamento leva para atualizar os contadores SNMP. Aumente o intervalo do item. |

## Disponibilidade

| Sintoma | O que conferir |
|---|---|
| "Sem histórico do estado do link" | A porta foi vinculada sem o item de estado, ou ele não guarda histórico. |
| "Só há dados desde…" | O Zabbix guarda menos dias do que o período. Aumente o tempo de histórico do item de estado. |
| Porcentagem diferente do esperado | A rota conta como caída quando **qualquer** porta dela cai. Abra **Ver quedas** para conferir cada horário. |

## Som

| Sintoma | O que conferir |
|---|---|
| Não toca | Clique uma vez na página, porque o navegador bloqueia som antes disso. Confira também o volume e o som escolhido. |
| Toca atrasado | A aba está em segundo plano. Deixe-a visível. |

## Ainda com problema?

[Abra uma issue](https://github.com/rrms-98/zabbix-mapa-de-rotas/issues) com:

- versão do módulo, do Zabbix e do banco;
- navegador e forma de instalação (Docker ou direto na máquina);
- o que você fez, o que esperava e o que aconteceu;
- mensagens do console do navegador (**F12**) e do log do PHP, se houver.

As issues são públicas. Esconda nomes de clientes, endereços IP, coordenadas e senhas, e nunca anexe o arquivo de backup.
