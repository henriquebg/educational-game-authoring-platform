# Plataforma de Autoria de Jogos Educacionais — PoC 5.0

Implementação de referência do modelo conceitual proposto na qualificação. A
PoC demonstra autoria sem código, execução e analytics de experiências
educacionais compostas por jogos e cenas reutilizáveis, conectados por eventos
em um fluxo visual ramificado.

O objetivo não é oferecer uma plataforma pronta para produção, mas
operacionalizar as principais relações do modelo:

- Objetivos de Aprendizagem;
- Eventos de Gameplay Relevantes à Aprendizagem;
- Evidências de Aprendizagem;
- Fluxo da Experiência;
- templates e mecânicas extensíveis;
- registros de sessão rastreáveis;
- processamento analítico separado do runtime.

## Execução

É necessário Node.js 20 ou superior.

No PowerShell:

```powershell
npm.cmd install
npm.cmd run serve
```

No Linux ou macOS:

```bash
npm install
npm run serve
```

Acesse:

- `http://localhost:8080/authoring.html`
- `http://localhost:8080/runtime.html`
- `http://localhost:8080/analytics.html`

O `vis-network` também está incluído em `vendor/`, portanto o editor visual
continua funcionando depois da instalação inicial e sem depender de CDN em
tempo de execução.

## Alteração arquitetural central

Uma atividade configurada e um nó do fluxo são entidades diferentes.

- `activities` contém jogos e cenas configurados.
- `experienceFlow.nodes` contém ocorrências que referenciam essas atividades.
- mais de um nó pode referenciar a mesma atividade;
- cada ocorrência possui identidade e posição próprias;
- as transições conectam nós, não atividades;
- cada transição é ativada por um evento declarado pelo template de origem.

Essa separação permite configurar um jogo uma única vez e reutilizá-lo em
vários pontos da experiência, inclusive em caminhos alternativos que depois
convergem.

## Contrato 5.0

Estrutura resumida:

```json
{
  "schemaVersion": "5.0",
  "game": {},
  "transversalConfiguration": {},
  "learningObjectives": [],
  "activities": [],
  "experienceFlow": {
    "startNodeId": "flow-intro",
    "nodes": [
      {
        "id": "flow-diagnostic",
        "activityId": "activity-quiz-diagnostic",
        "position": {
          "x": -380,
          "y": 0
        }
      }
    ],
    "transitions": [
      {
        "id": "transition-diagnostic-direct",
        "fromNodeId": "flow-diagnostic",
        "toNodeId": "flow-sequence-direct",
        "trigger": {
          "type": "gameplay_event",
          "eventType": "quiz_completo_correto"
        }
      }
    ]
  },
  "learningEventDefinitions": [],
  "evidenceRules": [],
  "analyticsConfiguration": {}
}
```

### Atividades

Uma atividade representa um jogo ou uma cena configurada:

```json
{
  "id": "activity-quiz-diagnostic",
  "kind": "game",
  "templateId": "quiz",
  "name": "Quiz diagnóstico",
  "configuration": {},
  "interactionUnits": []
}
```

`kind` distingue:

- `game`: atividade com interação de gameplay;
- `scene`: apresentação narrativa, contextualização, apoio ou encerramento.

### Eventos de saída

Cada template declara os eventos que podem controlar o fluxo:

| Template | Eventos |
| --- | --- |
| Cena | `cena_concluida` |
| Quiz | `quiz_completo_correto`, `quiz_completo_errado` |
| Memória | `memoria_completa` |
| Sequenciamento | `sequenciamento_completo_correto`, `sequenciamento_completo_errado` |
| Encaixe | `encaixe_completo_correto`, `encaixe_completo_errado` |

O runtime mantém `activity_completed` como evento técnico e também registra o
evento de saída específico. Em seguida, o motor de fluxo procura uma transição
cuja origem seja o nó atual e cujo `eventType` corresponda ao evento emitido.
Se não houver transição correspondente, a experiência termina.

## Interface de autoria

A autoria foi reorganizada em três abas.

### 1. Projeto e objetivos

Permite:

- editar identificação, domínio, público e descrição;
- cadastrar objetivos de aprendizagem;
- registrar critérios mínimos de sucesso;
- documentar Perfis de Interação, Acessibilidade, UDL e Usabilidade;
- validar o contrato completo;
- inspecionar e exportar o JSON.

### 2. Jogos e cenas

Os itens aparecem como cartões colapsados e empilhados. Cada cartão permite:

- configurar o nome e os parâmetros da atividade;
- editar questões, pares, sequências, itens e zonas;
- editar título, texto, mídia e ação de continuidade de cenas;
- visualizar as mecânicas compostas;
- visualizar os eventos de saída declarados;
- relacionar eventos observáveis a objetivos e regras de evidência;
- conferir quantas ocorrências do item existem no fluxo.

### 3. Fluxo da experiência

O editor visual usa `vis-network` e permite:

- adicionar nós a partir dos nomes dos jogos e cenas;
- adicionar várias ocorrências do mesmo item;
- arrastar nós e persistir suas posições;
- organizar automaticamente o grafo;
- definir o nó inicial;
- criar transições por evento;
- editar ou excluir transições;
- excluir um nó sem excluir sua atividade configurada;
- identificar visualmente nós iniciais e terminais;
- usar menu de contexto e atalhos de teclado.

O validador detecta:

- referências inexistentes;
- posições inválidas;
- eventos não declarados pelo template;
- dois destinos para o mesmo evento de um nó;
- nós inalcançáveis;
- atividades configuradas que não aparecem no fluxo.

## Runtime

O runtime:

- inicia pelo `startNodeId`;
- resolve a atividade referenciada pelo nó;
- instancia o controlador do template;
- registra eventos com `flowNodeId`, `activityId`, unidade e mecânica;
- calcula o evento de saída do controlador;
- seleciona a transição correspondente;
- finaliza quando o nó não possui uma saída aplicável.

Cada evento preserva:

- identificador e sequência global;
- timestamp;
- jogo, versão, sessão e jogador;
- nó do fluxo;
- atividade;
- unidade de interação;
- mecânica;
- tipo e payload.

O `flowNodeId` distingue ocorrências diferentes da mesma atividade sem alterar
o vínculo pedagógico, que continua podendo ser definido no nível da atividade,
unidade e mecânica.

## Eventos, aprendizagem e evidências

A implementação mantém separadas quatro abstrações:

1. `Gameplay Event`: registro bruto e imutável produzido no runtime.
2. `Learning Event Definition`: mapeamento autorado entre um objetivo e uma
   origem observável.
3. `Learning Event`: ocorrência reconhecida pelo processador como
   pedagogicamente relevante.
4. `Learning Evidence`: resultado derivado pela aplicação de uma regra.

Uma definição de evento de aprendizagem:

```json
{
  "id": "learning-definition-question-corrective",
  "objectiveId": "objective-classify-maintenance",
  "source": {
    "activityId": "activity-quiz-diagnostic",
    "interactionUnitId": "question-corrective",
    "mechanicId": "question-corrective-evaluation",
    "eventType": "evaluation_completed"
  },
  "eventFilter": {},
  "weight": 1,
  "evidenceRuleId": "evidence-rule-question-corrective"
}
```

Estratégias implementadas:

- acurácia;
- conclusão;
- tentativas;
- contagem.

Políticas de tentativas:

- primeira;
- última;
- todas.

## Analytics

A interface de analytics aceita múltiplas sessões e apresenta:

- resumo da turma;
- resultados por objetivo;
- desempenho por atividade;
- dificuldade por unidade de interação;
- jogadores e múltiplas sessões;
- evolução individual;
- traço integral da sessão;
- erros e correções após feedback;
- quantidade de feedbacks;
- tempo inicial médio de resposta.

Ao analisar atividades reutilizadas em vários nós, o pipeline preserva
`flowNodeId` para distinguir ocorrências e agrega os resultados pelo
`activityId` quando a visualização pede uma visão consolidada.

## Templates e pontos de extensão

Templates incluídos:

- `scene`;
- `quiz`;
- `memory`;
- `sequencing`;
- `drag-drop`.

Plugins de mecânicas incluídos:

- `content-presentation`;
- `single-selection`;
- `pair-reveal`;
- `reorder`;
- `drag-and-drop`;
- `attempt-control`;
- `evaluation`;
- `feedback`;
- `score`;
- `progression`.

Um template declara:

- identificador, nome e tipo;
- criação da configuração inicial;
- criação de unidades;
- validação;
- eventos de saída;
- resolução do evento de saída a partir do estado final do controlador.

## Exemplos

Dois exemplos completos podem ser carregados nas três interfaces:

- `examples/game-mixed-software-maintenance.json`
- `examples/game-biology-cell.json`

Ambos demonstram:

- cena inicial;
- quiz diagnóstico com dois caminhos;
- cena de apoio para o caminho incorreto;
- duas ocorrências de uma mesma atividade configurada;
- convergência posterior;
- jogos heterogêneos;
- cena terminal;
- objetivos, definições de eventos e regras de evidência.

As definições são geradas de modo reproduzível:

```powershell
npm.cmd run build:examples
```

As quatro sessões do exemplo de Engenharia de Software podem ser regeneradas:

```powershell
npm.cmd run generate:sessions
```

## Verificação

```powershell
npm.cmd test
npm.cmd run validate:examples
npm.cmd run validate:schemas
npm.cmd run demo:runtime
npm.cmd run check:browser-js
```

A suíte cobre:

- validação dos contratos;
- reutilização de atividades em nós distintos;
- ramificação correta e incorreta do quiz;
- execução de cenas e quatro templates de jogo;
- rastreabilidade do `flowNodeId`;
- processamento de eventos de aprendizagem;
- geração de evidências;
- analytics individual e coletivo.

## Delimitações

- As transições são acionadas por eventos de conclusão declarados pelos
  templates. Transições disparadas durante uma unidade ainda não foram
  implementadas.
- Condições compostas baseadas em evidências acumuladas ou perfil do aprendiz
  permanecem como extensão futura.
- Os templates usam HTML/DOM e não pretendem demonstrar fidelidade visual de
  um jogo de produção.
- A persistência atual usa JSON e armazenamento do navegador.
- A PoC não possui autenticação, backend ou sincronização remota.
- O modelo conceitual continua mais amplo do que esta instanciação técnica.
