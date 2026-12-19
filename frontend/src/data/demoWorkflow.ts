import type {
  AgentNodeData,
  BlockNodeData,
  BlockType,
  ExcelToolNodeData,
  FsToolNodeData,
  InputNodeData,
  OutputNodeData,
  WorkflowPayload,
} from '../types/workflow';

export const DEMO_PROMPT =
  'Calcule la moyenne de chaque étudiant dans notes_M2GL.xlsx, ajoute une colonne Moyenne, crée resultats.xlsx avec le classement, puis range les anciens fichiers dans un dossier archives.';

export const DEMO_WORKFLOW: WorkflowPayload = {
  id: 'wf-notes',
  name: 'Rapport de notes M2GL',
  nodes: [
    {
      id: 'in',
      type: 'input',
      position: { x: 40, y: 150 },
      data: {
        welcome_message: 'Prêt pour traiter notes_M2GL.xlsx',
      },
    },
    {
      id: 'agent',
      type: 'agent',
      position: { x: 350, y: 110 },
      data: {
        model: 'nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b',
        temperature: 0,
        system_prompt:
          "Tu es l'assistant de la scolarité M2GL. Utilise les outils Excel et Fichiers sur workspace/ pour accomplir toute la demande (lecture des feuilles, calcul des moyennes, écriture de la colonne Moyenne, création de resultats.xlsx et archivage dans archives/ quand demandé). Termine toujours par un résumé clair des résultats et des fichiers créés ou déplacés.",
        max_iterations: 12,
        memory: true,
      },
    },
    {
      id: 'excel',
      type: 'excel_tool',
      position: { x: 200, y: 390 },
      data: {
        root: 'workspace',
        allow_write: true,
        human_review: true,
      },
    },
    {
      id: 'fs',
      type: 'fs_tool',
      position: { x: 510, y: 390 },
      data: {
        root: 'workspace',
        extensions: ['.xlsx', '.csv', '.txt', '.pdf', '.docx', '.md', '.json'],
        allow_write: true,
        allow_delete: false,
        human_review: true,
      },
    },
    {
      id: 'out',
      type: 'output',
      position: { x: 720, y: 150 },
      data: {
        format: 'markdown',
      },
    },
  ],
  edges: [
    { source: 'in', target: 'agent' },
    { source: 'excel', target: 'agent', targetHandle: 'tools' },
    { source: 'fs', target: 'agent', targetHandle: 'tools' },
    { source: 'agent', target: 'out' },
  ],
};

export function createDefaultNodeData(type: BlockType): BlockNodeData {
  switch (type) {
    case 'input':
      return {
        welcome_message: '',
      } satisfies InputNodeData;
    case 'agent':
      return {
        model: 'nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b',
        temperature: 0,
        system_prompt: 'Tu es un assistant utile.',
        max_iterations: 10,
        memory: true,
      } satisfies AgentNodeData;
    case 'excel_tool':
      return {
        root: 'workspace',
        allow_write: false,
        human_review: true,
      } satisfies ExcelToolNodeData;
    case 'fs_tool':
      return {
        root: 'workspace',
        extensions: ['.xlsx', '.csv', '.txt', '.pdf', '.docx', '.md', '.json'],
        allow_write: false,
        allow_delete: false,
        human_review: true,
      } satisfies FsToolNodeData;
    case 'output':
      return {
        format: 'markdown',
      } satisfies OutputNodeData;
  }
}

export const MODEL_PRESETS = [
  'nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia:nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia:nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia:nvidia/nemotron-3.5-bolt-e4b',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
];
