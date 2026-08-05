import { writeFile } from "node:fs/promises";

const COMMON_ROLES = [
  ["presentation", "content-presentation"],
  ["attempts", "attempt-control"],
  ["evaluation", "evaluation"],
  ["feedback", "feedback"],
  ["score", "score"],
  ["progression", "progression"],
];

function mechanics(unitId, specificRoles = []) {
  return [...specificRoles, ...COMMON_ROLES].map(
    ([role, pluginId]) => ({
      id: `${unitId}-${role}`,
      role,
      pluginId,
      configuration: {},
    }),
  );
}

function sceneMechanics(unitId) {
  return [
    {
      id: `${unitId}-presentation`,
      role: "presentation",
      pluginId: "content-presentation",
      configuration: {},
    },
    {
      id: `${unitId}-progression`,
      role: "progression",
      pluginId: "progression",
      configuration: {},
    },
  ];
}

function baseActivity({
  id,
  templateId,
  name,
  maximumAttempts = 2,
  retryOnIncorrect = true,
}) {
  return {
    id,
    kind: templateId === "scene" ? "scene" : "game",
    templateId,
    name,
    configuration: templateId === "scene"
      ? {}
      : {
          maximumAttempts,
          retryOnIncorrect,
          correctPoints: 10,
          incorrectPoints: 0,
          retryPenalty: 2,
        },
    interactionUnits: [],
  };
}

function scene({
  id,
  name,
  title,
  body,
  continueLabel = "Continuar",
}) {
  const activity = baseActivity({
    id,
    templateId: "scene",
    name,
  });
  const unitId = `${id}-content`;
  activity.interactionUnits.push({
    id: unitId,
    name: "Conteúdo da cena",
    type: "scene-content",
    content: {
      title,
      body,
      mediaUrl: "",
      continueLabel,
    },
    mechanics: sceneMechanics(unitId),
  });
  return activity;
}

function quiz({
  id,
  name,
  questions,
  maximumAttempts = 1,
  retryOnIncorrect = false,
}) {
  const activity = baseActivity({
    id,
    templateId: "quiz",
    name,
    maximumAttempts,
    retryOnIncorrect,
  });
  activity.interactionUnits = questions.map((question) => ({
    id: question.id,
    name: question.name,
    type: "question",
    content: {
      prompt: question.prompt,
      options: question.options.map(([optionId, text]) => ({
        id: optionId,
        text,
      })),
      correctOptionId: question.correctOptionId,
      feedback: {
        correct: question.correctFeedback,
        incorrect: question.incorrectFeedback,
      },
    },
    mechanics: mechanics(question.id, [
      ["selection", "single-selection"],
    ]),
  }));
  return activity;
}

function memory({
  id,
  name,
  unitId,
  instructions,
  pairs,
}) {
  const activity = baseActivity({
    id,
    templateId: "memory",
    name,
  });
  activity.interactionUnits.push({
    id: unitId,
    name: name,
    type: "memory-board",
    content: {
      instructions,
      pairs: pairs.map(([pairId, left, right]) => ({
        id: pairId,
        left,
        right,
      })),
      feedback: {
        correct: "Par encontrado.",
        incorrect: "Esses conceitos não formam um par. Observe-os novamente.",
      },
    },
    mechanics: mechanics(unitId, [
      ["reveal", "pair-reveal"],
    ]),
  });
  return activity;
}

function sequencing({
  id,
  name,
  unitId,
  prompt,
  items,
  maximumAttempts = 2,
}) {
  const activity = baseActivity({
    id,
    templateId: "sequencing",
    name,
    maximumAttempts,
    retryOnIncorrect: maximumAttempts > 1,
  });
  activity.interactionUnits.push({
    id: unitId,
    name,
    type: "sequence",
    content: {
      prompt,
      items: items.map(([itemId, text]) => ({
        id: itemId,
        text,
      })),
      correctOrder: items.map(([itemId]) => itemId),
      feedback: {
        correct: "A sequência está correta.",
        incorrect: "A ordem ainda não representa o processo esperado.",
      },
    },
    mechanics: mechanics(unitId, [
      ["reorder", "reorder"],
    ]),
  });
  return activity;
}

function dragDrop({
  id,
  name,
  unitId,
  prompt,
  zones,
  items,
  maximumAttempts = 2,
}) {
  const activity = baseActivity({
    id,
    templateId: "drag-drop",
    name,
    maximumAttempts,
    retryOnIncorrect: maximumAttempts > 1,
  });
  activity.interactionUnits.push({
    id: unitId,
    name,
    type: "placement",
    content: {
      prompt,
      zones: zones.map(([zoneId, label]) => ({
        id: zoneId,
        label,
      })),
      items: items.map(([itemId, text]) => ({
        id: itemId,
        text,
      })),
      expectedPlacements: Object.fromEntries(
        items.map(([itemId, , zoneId]) => [itemId, zoneId]),
      ),
      feedback: {
        correct: "Classificação correta.",
        incorrect: "Revise o propósito de cada categoria.",
      },
    },
    mechanics: mechanics(unitId, [
      ["placement", "drag-and-drop"],
    ]),
  });
  return activity;
}

function node(id, activityId, x, y, label = "") {
  return {
    id,
    activityId,
    ...(label ? { label } : {}),
    position: { x, y },
  };
}

function transition(id, fromNodeId, toNodeId, eventType) {
  return {
    id,
    fromNodeId,
    toNodeId,
    trigger: {
      type: "gameplay_event",
      eventType,
    },
  };
}

function learningLink({
  id,
  objectiveId,
  activityId,
  unitId,
  role = "evaluation",
  eventType = "evaluation_completed",
  strategyId = "accuracy",
  minimum = 0.8,
  weight = 1,
}) {
  const definitionId = `learning-definition-${id}`;
  const ruleId = `evidence-rule-${id}`;
  return {
    definition: {
      id: definitionId,
      objectiveId,
      source: {
        activityId,
        interactionUnitId: unitId,
        mechanicId: `${unitId}-${role}`,
        eventType,
      },
      eventFilter: {},
      weight,
      evidenceRuleId: ruleId,
    },
    rule: {
      id: ruleId,
      learningEventDefinitionId: definitionId,
      objectiveId,
      strategyId,
      parameters: {
        minimum,
        attemptPolicy: "first",
      },
      enabled: true,
    },
  };
}

function documentBase({
  id,
  title,
  description,
  domain,
  audience,
  objectives,
  activities,
  experienceFlow,
  links,
}) {
  return {
    schemaVersion: "5.0",
    game: {
      id,
      title,
      description,
      version: "1.0.0",
      language: "pt-BR",
      author: {
        name: "Exemplo da prova de conceito",
      },
      domain,
      audience,
    },
    transversalConfiguration: {
      interactionProfiles:
        "Leitura em tela, teclado/mouse e ritmo autônomo.",
      accessibility:
        "Navegação por teclado, linguagem direta e feedback textual.",
      udl:
        "Múltiplas formas de representação, ação e engajamento.",
      usability:
        "Instruções curtas e consistência entre as atividades.",
    },
    learningObjectives: objectives,
    experienceFlow,
    activities,
    learningEventDefinitions: links.map((link) => link.definition),
    evidenceRules: links.map((link) => link.rule),
    analyticsConfiguration: {
      groupBy: [
        "player",
        "group",
        "objective",
        "activity",
        "interactionUnit",
        "flowNode",
      ],
      preserveFullEventLog: true,
    },
  };
}

function buildSoftwareEngineeringExample() {
  const activities = [
    scene({
      id: "activity-scene-intro",
      name: "Abertura: missão de manutenção",
      title: "Uma decisão antes da próxima versão",
      body:
        "Você entrou na equipe responsável por um sistema acadêmico em produção. Analise o cenário, escolha a estratégia de manutenção e organize o trabalho sem perder a rastreabilidade das decisões.",
      continueLabel: "Iniciar diagnóstico",
    }),
    quiz({
      id: "activity-quiz-diagnostic",
      name: "Quiz diagnóstico de manutenção",
      questions: [
        {
          id: "question-corrective",
          name: "Classificação de correção",
          prompt:
            "Um erro impede o cálculo correto da média final. Qual tipo de manutenção é prioritário?",
          options: [
            ["option-corrective", "Corretiva"],
            ["option-adaptive", "Adaptativa"],
            ["option-perfective", "Perfectiva"],
          ],
          correctOptionId: "option-corrective",
          correctFeedback:
            "Correto: a manutenção corretiva remove uma falha observada.",
          incorrectFeedback:
            "Uma falha já observada aponta para manutenção corretiva.",
        },
        {
          id: "question-adaptive",
          name: "Classificação de adaptação",
          prompt:
            "A instituição adotará um novo provedor de identidade. Qual manutenção responde à mudança de ambiente?",
          options: [
            ["option-adaptive-2", "Adaptativa"],
            ["option-corrective-2", "Corretiva"],
            ["option-preventive-2", "Preventiva"],
          ],
          correctOptionId: "option-adaptive-2",
          correctFeedback:
            "Correto: a manutenção adaptativa acompanha mudanças externas.",
          incorrectFeedback:
            "Considere que o sistema precisa se adaptar a um novo ambiente.",
        },
      ],
    }),
    scene({
      id: "activity-scene-remediation",
      name: "Apoio: quatro tipos de manutenção",
      title: "Pista antes de reorganizar o processo",
      body:
        "Corretiva remove defeitos; adaptativa responde ao ambiente; perfectiva melhora valor ou desempenho; preventiva reduz riscos futuros. Agora use essa distinção para organizar o trabalho.",
      continueLabel: "Tentar o próximo desafio",
    }),
    sequencing({
      id: "activity-sequencing-change",
      name: "Sequência da mudança controlada",
      unitId: "sequence-change-control",
      prompt:
        "Organize um fluxo mínimo de manutenção com rastreabilidade.",
      items: [
        ["step-understand", "Compreender e registrar a solicitação"],
        ["step-impact", "Analisar impacto e riscos"],
        ["step-implement", "Implementar a alteração"],
        ["step-test", "Testar e revisar"],
        ["step-release", "Liberar e documentar a versão"],
      ],
    }),
    memory({
      id: "activity-memory-maintenance",
      name: "Memória: tipo e finalidade",
      unitId: "memory-maintenance-types",
      instructions:
        "Associe cada tipo de manutenção à sua finalidade principal.",
      pairs: [
        ["pair-corrective", "Corretiva", "Remover uma falha observada"],
        ["pair-adaptive", "Adaptativa", "Responder a uma mudança externa"],
        ["pair-perfective", "Perfectiva", "Aprimorar valor ou desempenho"],
        ["pair-preventive", "Preventiva", "Reduzir riscos futuros"],
      ],
    }),
    dragDrop({
      id: "activity-dragdrop-maintenance",
      name: "Classificação de solicitações",
      unitId: "placement-maintenance-cases",
      prompt:
        "Leve cada solicitação para o tipo de manutenção mais adequado.",
      zones: [
        ["zone-corrective", "Corretiva"],
        ["zone-adaptive", "Adaptativa"],
        ["zone-perfective", "Perfectiva"],
        ["zone-preventive", "Preventiva"],
      ],
      items: [
        ["case-bug", "Corrigir cálculo incorreto", "zone-corrective"],
        ["case-api", "Migrar para nova API", "zone-adaptive"],
        ["case-speed", "Reduzir tempo de resposta", "zone-perfective"],
        ["case-refactor", "Eliminar duplicação arriscada", "zone-preventive"],
      ],
    }),
    scene({
      id: "activity-scene-finish",
      name: "Encerramento da missão",
      title: "Mudança pronta para seguir",
      body:
        "Você percorreu diagnóstico, processo, associação e classificação. O traço da sessão preservou os eventos que podem ser relacionados aos objetivos e transformados em evidências.",
      continueLabel: "Concluir experiência",
    }),
  ];

  const links = [
    learningLink({
      id: "question-corrective",
      objectiveId: "objective-classify-maintenance",
      activityId: "activity-quiz-diagnostic",
      unitId: "question-corrective",
    }),
    learningLink({
      id: "question-adaptive",
      objectiveId: "objective-classify-maintenance",
      activityId: "activity-quiz-diagnostic",
      unitId: "question-adaptive",
    }),
    learningLink({
      id: "sequence-change-control",
      objectiveId: "objective-order-maintenance-process",
      activityId: "activity-sequencing-change",
      unitId: "sequence-change-control",
    }),
    learningLink({
      id: "memory-maintenance-types",
      objectiveId: "objective-associate-maintenance",
      activityId: "activity-memory-maintenance",
      unitId: "memory-maintenance-types",
    }),
    learningLink({
      id: "placement-maintenance-cases",
      objectiveId: "objective-classify-maintenance",
      activityId: "activity-dragdrop-maintenance",
      unitId: "placement-maintenance-cases",
    }),
  ];

  return documentBase({
    id: "software-maintenance-branching",
    title: "Missão Manutenção de Software",
    description:
      "Experiência ramificada sobre tipos e processo de manutenção de software.",
    domain: "Engenharia de Software",
    audience: "Estudantes de cursos superiores de Computação",
    objectives: [
      {
        id: "objective-classify-maintenance",
        statement:
          "Classificar solicitações segundo tipos de manutenção de software.",
        verb: "Classificar",
        knowledgeObject: "Tipos de manutenção",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
      {
        id: "objective-order-maintenance-process",
        statement:
          "Ordenar etapas de um processo de mudança controlada.",
        verb: "Ordenar",
        knowledgeObject: "Processo de manutenção",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
      {
        id: "objective-associate-maintenance",
        statement:
          "Associar tipos de manutenção às suas finalidades.",
        verb: "Associar",
        knowledgeObject: "Finalidades da manutenção",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
    ],
    activities,
    experienceFlow: {
      startNodeId: "flow-intro",
      nodes: [
        node("flow-intro", "activity-scene-intro", -620, 0),
        node("flow-diagnostic", "activity-quiz-diagnostic", -380, 0),
        node(
          "flow-sequence-direct",
          "activity-sequencing-change",
          -80,
          -160,
          "Sequência (caminho direto)",
        ),
        node("flow-remediation", "activity-scene-remediation", -120, 180),
        node(
          "flow-sequence-supported",
          "activity-sequencing-change",
          140,
          180,
          "Sequência (após apoio)",
        ),
        node("flow-memory", "activity-memory-maintenance", 350, 0),
        node("flow-classification", "activity-dragdrop-maintenance", 590, 0),
        node("flow-finish", "activity-scene-finish", 820, 0),
      ],
      transitions: [
        transition(
          "transition-intro-diagnostic",
          "flow-intro",
          "flow-diagnostic",
          "cena_concluida",
        ),
        transition(
          "transition-diagnostic-direct",
          "flow-diagnostic",
          "flow-sequence-direct",
          "quiz_completo_correto",
        ),
        transition(
          "transition-diagnostic-support",
          "flow-diagnostic",
          "flow-remediation",
          "quiz_completo_errado",
        ),
        transition(
          "transition-support-sequence",
          "flow-remediation",
          "flow-sequence-supported",
          "cena_concluida",
        ),
        transition(
          "transition-direct-memory-correct",
          "flow-sequence-direct",
          "flow-memory",
          "sequenciamento_completo_correto",
        ),
        transition(
          "transition-direct-memory-wrong",
          "flow-sequence-direct",
          "flow-memory",
          "sequenciamento_completo_errado",
        ),
        transition(
          "transition-supported-memory-correct",
          "flow-sequence-supported",
          "flow-memory",
          "sequenciamento_completo_correto",
        ),
        transition(
          "transition-supported-memory-wrong",
          "flow-sequence-supported",
          "flow-memory",
          "sequenciamento_completo_errado",
        ),
        transition(
          "transition-memory-classification",
          "flow-memory",
          "flow-classification",
          "memoria_completa",
        ),
        transition(
          "transition-classification-finish-correct",
          "flow-classification",
          "flow-finish",
          "encaixe_completo_correto",
        ),
        transition(
          "transition-classification-finish-wrong",
          "flow-classification",
          "flow-finish",
          "encaixe_completo_errado",
        ),
      ],
    },
    links,
  });
}

function buildBiologyExample() {
  const activities = [
    scene({
      id: "bio-scene-intro",
      name: "Entrada no laboratório celular",
      title: "Uma viagem pela célula eucariótica",
      body:
        "Você observará estruturas celulares, suas funções e a trajetória de produção de uma proteína. O diagnóstico inicial define se uma breve revisão aparecerá no caminho.",
      continueLabel: "Entrar no laboratório",
    }),
    quiz({
      id: "bio-quiz-diagnostic",
      name: "Quiz diagnóstico de biologia celular",
      questions: [
        {
          id: "bio-question-mitochondria",
          name: "Função da mitocôndria",
          prompt:
            "Qual organela está diretamente relacionada à maior parte da produção de ATP em células eucarióticas?",
          options: [
            ["bio-option-mito", "Mitocôndria"],
            ["bio-option-lysosome", "Lisossomo"],
            ["bio-option-golgi", "Complexo golgiense"],
          ],
          correctOptionId: "bio-option-mito",
          correctFeedback:
            "Correto: a respiração celular aeróbia ocorre principalmente nas mitocôndrias.",
          incorrectFeedback:
            "Procure a organela associada à respiração celular aeróbia.",
        },
      ],
    }),
    scene({
      id: "bio-scene-review",
      name: "Revisão guiada de organelas",
      title: "Mapa rápido das organelas",
      body:
        "Mitocôndrias participam da produção de ATP; ribossomos sintetizam proteínas; o complexo golgiense modifica e direciona moléculas; lisossomos atuam na digestão intracelular.",
      continueLabel: "Aplicar a revisão",
    }),
    memory({
      id: "bio-memory-organelles",
      name: "Memória: organelas e funções",
      unitId: "bio-memory-board",
      instructions:
        "Encontre os pares entre cada organela e sua função predominante.",
      pairs: [
        ["bio-pair-mito", "Mitocôndria", "Produção de ATP"],
        ["bio-pair-ribosome", "Ribossomo", "Síntese de proteínas"],
        ["bio-pair-golgi", "Complexo golgiense", "Modificação e distribuição"],
        ["bio-pair-lysosome", "Lisossomo", "Digestão intracelular"],
      ],
    }),
    dragDrop({
      id: "bio-dragdrop-functions",
      name: "Classificação de processos celulares",
      unitId: "bio-placement-processes",
      prompt:
        "Associe cada processo ao compartimento celular mais diretamente envolvido.",
      zones: [
        ["bio-zone-nucleus", "Núcleo"],
        ["bio-zone-ribosome", "Ribossomo"],
        ["bio-zone-golgi", "Complexo golgiense"],
      ],
      items: [
        ["bio-item-transcription", "Transcrição de DNA em RNA", "bio-zone-nucleus"],
        ["bio-item-translation", "Tradução de RNA em proteína", "bio-zone-ribosome"],
        ["bio-item-packaging", "Modificação e empacotamento", "bio-zone-golgi"],
      ],
    }),
    sequencing({
      id: "bio-sequencing-protein",
      name: "Trajetória de uma proteína secretada",
      unitId: "bio-sequence-protein",
      prompt:
        "Ordene o caminho simplificado de produção e secreção de uma proteína.",
      items: [
        ["bio-step-transcription", "Transcrição no núcleo"],
        ["bio-step-ribosome", "Tradução em ribossomos do retículo endoplasmático"],
        ["bio-step-er", "Dobramento e transporte pelo retículo"],
        ["bio-step-golgi", "Modificação no complexo golgiense"],
        ["bio-step-vesicle", "Secreção por vesículas"],
      ],
    }),
    scene({
      id: "bio-scene-finish",
      name: "Síntese da investigação",
      title: "A célula como sistema integrado",
      body:
        "As estruturas celulares operam de forma coordenada. Os eventos registrados durante a experiência permitem analisar não apenas o resultado final, mas as interações que sustentam evidências para cada objetivo.",
      continueLabel: "Concluir investigação",
    }),
  ];

  const links = [
    learningLink({
      id: "bio-question-mitochondria",
      objectiveId: "bio-objective-identify",
      activityId: "bio-quiz-diagnostic",
      unitId: "bio-question-mitochondria",
    }),
    learningLink({
      id: "bio-memory-board",
      objectiveId: "bio-objective-associate",
      activityId: "bio-memory-organelles",
      unitId: "bio-memory-board",
    }),
    learningLink({
      id: "bio-placement-processes",
      objectiveId: "bio-objective-associate",
      activityId: "bio-dragdrop-functions",
      unitId: "bio-placement-processes",
    }),
    learningLink({
      id: "bio-sequence-protein",
      objectiveId: "bio-objective-sequence",
      activityId: "bio-sequencing-protein",
      unitId: "bio-sequence-protein",
    }),
  ];

  return documentBase({
    id: "cell-biology-branching",
    title: "Laboratório da Célula",
    description:
      "Experiência ramificada sobre organelas e síntese de proteínas.",
    domain: "Biologia celular",
    audience: "Estudantes do Ensino Médio",
    objectives: [
      {
        id: "bio-objective-identify",
        statement:
          "Identificar organelas celulares a partir de suas funções.",
        verb: "Identificar",
        knowledgeObject: "Organelas celulares",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
      {
        id: "bio-objective-associate",
        statement:
          "Associar estruturas celulares aos processos que realizam.",
        verb: "Associar",
        knowledgeObject: "Estruturas e processos celulares",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
      {
        id: "bio-objective-sequence",
        statement:
          "Ordenar etapas da produção de uma proteína secretada.",
        verb: "Ordenar",
        knowledgeObject: "Síntese e secreção de proteínas",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
    ],
    activities,
    experienceFlow: {
      startNodeId: "bio-flow-intro",
      nodes: [
        node("bio-flow-intro", "bio-scene-intro", -600, 0),
        node("bio-flow-diagnostic", "bio-quiz-diagnostic", -350, 0),
        node(
          "bio-flow-memory-direct",
          "bio-memory-organelles",
          -40,
          -150,
          "Organelas (caminho direto)",
        ),
        node("bio-flow-review", "bio-scene-review", -90, 180),
        node(
          "bio-flow-memory-supported",
          "bio-memory-organelles",
          180,
          180,
          "Organelas (após revisão)",
        ),
        node("bio-flow-functions", "bio-dragdrop-functions", 370, 0),
        node("bio-flow-protein", "bio-sequencing-protein", 620, 0),
        node("bio-flow-finish", "bio-scene-finish", 860, 0),
      ],
      transitions: [
        transition(
          "bio-transition-intro-diagnostic",
          "bio-flow-intro",
          "bio-flow-diagnostic",
          "cena_concluida",
        ),
        transition(
          "bio-transition-diagnostic-direct",
          "bio-flow-diagnostic",
          "bio-flow-memory-direct",
          "quiz_completo_correto",
        ),
        transition(
          "bio-transition-diagnostic-review",
          "bio-flow-diagnostic",
          "bio-flow-review",
          "quiz_completo_errado",
        ),
        transition(
          "bio-transition-review-memory",
          "bio-flow-review",
          "bio-flow-memory-supported",
          "cena_concluida",
        ),
        transition(
          "bio-transition-direct-functions",
          "bio-flow-memory-direct",
          "bio-flow-functions",
          "memoria_completa",
        ),
        transition(
          "bio-transition-supported-functions",
          "bio-flow-memory-supported",
          "bio-flow-functions",
          "memoria_completa",
        ),
        transition(
          "bio-transition-functions-protein-correct",
          "bio-flow-functions",
          "bio-flow-protein",
          "encaixe_completo_correto",
        ),
        transition(
          "bio-transition-functions-protein-wrong",
          "bio-flow-functions",
          "bio-flow-protein",
          "encaixe_completo_errado",
        ),
        transition(
          "bio-transition-protein-finish-correct",
          "bio-flow-protein",
          "bio-flow-finish",
          "sequenciamento_completo_correto",
        ),
        transition(
          "bio-transition-protein-finish-wrong",
          "bio-flow-protein",
          "bio-flow-finish",
          "sequenciamento_completo_errado",
        ),
      ],
    },
    links,
  });
}

function buildEmptyDefinition() {
  return documentBase({
    id: "new-educational-experience",
    title: "Nova experiência educacional",
    description: "",
    domain: "",
    audience: "",
    objectives: [
      {
        id: "objective-new",
        statement: "",
        verb: "",
        knowledgeObject: "",
        successCriteria: [
          {
            metric: "accuracy",
            operator: ">=",
            value: 0.8,
            unit: "ratio",
          },
        ],
      },
    ],
    activities: [
      scene({
        id: "activity-opening-scene",
        name: "Cena de abertura",
        title: "Início da experiência",
        body: "Apresente aqui o contexto da experiência.",
        continueLabel: "Começar",
      }),
    ],
    experienceFlow: {
      startNodeId: "flow-opening-scene",
      nodes: [
        node(
          "flow-opening-scene",
          "activity-opening-scene",
          0,
          0,
        ),
      ],
      transitions: [],
    },
    links: [],
  });
}

const outputs = [
  [
    "../examples/game-empty.json",
    buildEmptyDefinition(),
  ],
  [
    "../examples/game-mixed-software-maintenance.json",
    buildSoftwareEngineeringExample(),
  ],
  [
    "../examples/game-biology-cell.json",
    buildBiologyExample(),
  ],
];

for (const [path, data] of outputs) {
  await writeFile(
    new URL(path, import.meta.url),
    `${JSON.stringify(data, null, 2)}\n`,
    "utf8",
  );
}

console.log(`${outputs.length} definições de exemplo geradas.`);
