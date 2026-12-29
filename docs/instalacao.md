# Instalação

[← Voltar ao início](../README.md)

- [Requisitos](#requisitos)
- [Com o instalador](#com-o-instalador)
- [Instalação manual](#instalação-manual)
- [Ativar o módulo](#ativar-o-módulo)
- [Atualizar](#atualizar)
- [Remover](#remover)

## Requisitos

| Item | Necessário |
|---|---|
| Zabbix | 7.0 ou mais novo |
| Banco | PostgreSQL ou MySQL, o mesmo do Zabbix |
| Permissão no banco | O usuário usado pelo frontend precisa poder criar tabelas |
| Navegador | Versão atual, com acesso à internet para os mapas de fundo |
| WebGL 2 | Para o equipamento em 3D e para os fundos "Ruas suave", "Cinza claro" e "Azul noite" |

### Compatibilidade verificada

O módulo muda com frequência e nem toda versão é testada em todos os ambientes. Esta é a última versão conferida em cada um:

| Zabbix | Banco | Última versão conferida |
|---|---|---|
| 8.0.1 | PostgreSQL | 1.45 |
| 7.4.17 | PostgreSQL e MySQL 8.4 | 1.14 |
| 7.0.33 | PostgreSQL | 1.3 |

Se possível, teste primeiro em um ambiente que não seja o de produção.

## Com o instalador

O mesmo script serve para Docker e para Zabbix instalado direto na máquina. Ele descobre qual é o caso e pede confirmação antes de mudar algo.

```bash
git clone https://github.com/rrms-98/zabbix-mapa-de-rotas
cd zabbix-mapa-de-rotas
sudo ./install.sh
```

Ou direto, sem baixar o repositório:

```bash
curl -fsSL https://raw.githubusercontent.com/rrms-98/zabbix-mapa-de-rotas/main/install.sh | sudo bash
```

### Opções

| Opção | Para que serve |
|---|---|
| `--docker` | Instalar no container web do Zabbix |
| `--native` | Instalar no Zabbix desta máquina |
| `--container NOME` | Escolher o container web, se houver mais de um |
| `--path PASTA` | Informar a pasta do frontend, se não for a padrão |
| `--uninstall` | Remover o módulo |
| `-y`, `--yes` | Não pedir confirmação |
| `-h`, `--help` | Mostrar a ajuda |

### O que ele faz em cada caso

| Ambiente | Comportamento |
|---|---|
| Direto na máquina | Copia o módulo para `modules/backbone-map`, dentro do frontend. |
| Docker Compose | Copia para `modules/backbone-map`, ao lado do seu compose, e monta a pasta por um `docker-compose.override.yml`. O seu arquivo não é alterado. O container web é recriado e o site fica fora por alguns segundos. |
| Compose que já tem override | Copia os arquivos e mostra a linha que você deve acrescentar. |
| Módulo já montado | Só troca os arquivos, sem reiniciar o container. |
| Container sem Compose | Copia para dentro do container. **O módulo some se o container for recriado.** |

## Instalação manual

Copie a pasta `backbone-map` para a pasta `modules` do frontend, em geral `/usr/share/zabbix/modules` ou `/usr/share/zabbix/ui/modules`. O servidor web precisa conseguir ler os arquivos.

Em Docker, monte a pasta no container web:

```yaml
services:
  web:
    volumes:
      - ./modules/backbone-map:/usr/share/zabbix/modules/backbone-map:ro
```

O caminho dentro do container muda conforme a imagem: use a pasta em que está o arquivo `zabbix.php`.

## Ativar o módulo

Com um usuário **Super admin**:

1. Abra **Administração > Geral > Módulos**.
2. Clique em **Procurar diretório**.
3. Ative **Mapa de rotas**.
4. Abra **Monitoramento > Mapa de rotas**. As tabelas são criadas nesse primeiro acesso.

## Atualizar

1. No mapa, abra **Exportar** e baixe um backup.
2. Rode o instalador de novo ou substitua a pasta `backbone-map`.
3. Recarregue a página com **Ctrl+F5**.

As rotas ficam no banco e não são alteradas pela troca dos arquivos. Veja o que mudou no [histórico de versões](../CHANGELOG.md).

## Remover

```bash
sudo ./install.sh --uninstall
```

As rotas continuam no banco, para o caso de você reinstalar. Para apagar também os dados, **sem volta**, rode no banco do Zabbix:

```sql
DROP TABLE bbmap_object;
DROP TABLE bbmap_layer;
DROP TABLE bbmap_config;
```
