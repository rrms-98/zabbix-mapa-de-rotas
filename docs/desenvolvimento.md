# Desenvolvimento

[← Voltar ao início](../README.md)

O módulo usa PHP no servidor e JavaScript puro no navegador, com o Leaflet que já vem no Zabbix. Não há etapa de compilação: o que está no repositório é o que roda.

## Estrutura

```
backbone-map/
├── manifest.json          identificação, versão e ações
├── Module.php             item no menu Monitoramento
├── actions/               ações chamadas pelo navegador
├── includes/Store.php     leitura, validação e gravação no banco
├── views/bbmap.view.php   página do mapa
└── assets/
    ├── css/bbmap.css
    ├── js/                código da interface
    │   └── vendor/        bibliotecas de terceiros
    └── models/            modelos 3D
docs/                      documentação e imagens
install.sh                 instalador
```

### Ações

| Ação | Classe | Função | Acesso |
|---|---|---|---|
| `bbmap.view` | `MapView` | Página do mapa | Todos |
| `bbmap.data` | `MapData` | Camadas, rotas, pontos e serviços | Todos |
| `bbmap.status` | `MapStatus` | Estado atual das portas e dos hosts | Todos |
| `bbmap.history` | `MapHistory` | Série do gráfico | Todos |
| `bbmap.links` | `MapLinks` | O que está ligado em cada porta de um host ou de vários, pelo LLDP | Todos |
| `bbmap.rack` | `MapRack` | Resumo do rack: tráfego somado e sensores do local | Todos |
| `bbmap.outages` | `MapOutages` | Quedas e disponibilidade | Todos |
| `bbmap.device` | `MapDevice` | Portas, peças e alertas de um equipamento | Todos |
| `bbmap.ports` | `MapPorts` | Busca de hosts e portas | Admin |
| `bbmap.edit` | `MapEdit` | Gravação | Admin |
| `bbmap.backup` | `MapBackup` | Backup | Admin |

São ações internas da interface e podem mudar entre versões. A leitura dos hosts passa pela API do Zabbix, com as permissões do usuário, e a gravação exige o token CSRF.

### Interface

| Arquivo | Responsabilidade |
|---|---|
| `bbmap.js` | Tela principal, importação, edição e painéis |
| `bblanes.js` | Separação das rotas que passam no mesmo lugar |
| `bbanim.js` | Animação das rotas |
| `bbchart.js` | Gráfico de tráfego e potência |
| `bbservice.js` | Curvas e etiquetas dos serviços |
| `bblag.js` | Estado dos enlaces protegidos |
| `bbdevice.js` | Equipamento em 3D |
| `bbfile.js` | KMZ, planilha, backup e distância na rota |
| `bbmenu.js` | Menus e controles |
| `bbsound.js` | Sons |

## Como contribuir

1. Abra uma issue antes de uma mudança grande, para combinar o caminho.
2. Crie um branch a partir de `main`.
3. Mantenha o estilo do código: tabulação, nomes em inglês, textos e comentários em português.
4. Teste em um Zabbix que não seja o de produção, com um usuário Admin e outro sem permissão de edição, nos temas claro e escuro.
5. Abra o pull request com o que mudou, por quê e em que versão do Zabbix foi testado.

### Ao publicar uma versão

- Atualize `version` em `backbone-map/manifest.json` e o selo de versão no `README.md`.
- Acrescente a mudança no `CHANGELOG.md`.
- Atualize a documentação e as imagens que mudaram.
- Use só dados fictícios nas imagens. O repositório é público.

As contribuições são distribuídas sob a [AGPL-3.0](../LICENSE).
