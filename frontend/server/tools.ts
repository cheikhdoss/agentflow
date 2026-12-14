import fs from 'node:fs';
import path from 'node:path';
import { Type, type FunctionDeclaration } from '@google/genai';
import * as XLSX from 'xlsx';

function readWorkbook(filePath: string): XLSX.WorkBook {
  const buf = fs.readFileSync(filePath);
  return XLSX.read(buf, { type: 'buffer' });
}

function writeWorkbook(wb: XLSX.WorkBook, filePath: string): void {
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  fs.writeFileSync(filePath, buf);
}

export interface ExcelConfig {
  root: string;
  allow_write?: boolean;
  human_review?: boolean;
}

export interface FsConfig {
  root: string;
  extensions?: string[];
  allow_write?: boolean;
  allow_delete?: boolean;
  human_review?: boolean;
}

export interface CompiledTool {
  declaration: FunctionDeclaration;
  isWrite: boolean;
  requiresHumanReview: boolean;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export const WRITE_TOOL_NAMES = new Set([
  'excel_ecrire_cellules',
  'excel_ajouter_feuille',
  'excel_creer_classeur',
  'fs_ecrire_texte',
  'fs_creer_dossier',
  'fs_deplacer',
  'fs_supprimer',
]);

const MAX_READ_BYTES = 20 * 1024;
const MAX_EXCEL_ROWS = 500;

export function resolveSafePath(rootDir: string, relativePath: string): string {
  const absRoot = path.resolve(process.cwd(), rootDir);
  const cleaned = (relativePath || '.').replace(/^\/+/, '');
  const resolved = path.resolve(absRoot, cleaned);
  if (resolved !== absRoot && !resolved.startsWith(absRoot + path.sep)) {
    throw new Error(`Accès interdit hors du dossier racine : ${relativePath}`);
  }
  return resolved;
}

function checkExtension(filePath: string, allowed: string[]): void {
  if (!allowed || allowed.length === 0) return;
  const ext = path.extname(filePath).toLowerCase();
  const normalized = allowed.map((e) => e.toLowerCase());
  if (!normalized.includes(ext)) {
    throw new Error(
      `Extension '${ext || '(aucune)'}' non autorisée (autorisées : ${normalized.join(', ')}).`
    );
  }
}

export function ensureSeedWorkspace(workspaceDir = 'workspace'): void {
  const absDir = path.resolve(process.cwd(), workspaceDir);
  fs.mkdirSync(absDir, { recursive: true });

  const notesPath = path.join(absDir, 'notes_M2GL.xlsx');
  if (!fs.existsSync(notesPath)) {
    writeSeedNotesWorkbook(notesPath);
  }

  const readmePath = path.join(absDir, 'reglement_M2GL.txt');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      [
        'Scolarité ISI M2GL — Règles de délibération',
        '- Moyenne calculée sur les 3 matières : Maths, Agents_IA, Genie_Logiciel.',
        '- Classement décroissant par moyenne générale.',
        '- Présenter les résultats clairement en tableau Markdown dans le chat.',
      ].join('\n'),
      'utf-8'
    );
  }
}

export function resetSeedWorkspace(workspaceDir = 'workspace'): void {
  const absDir = path.resolve(process.cwd(), workspaceDir);
  if (fs.existsSync(absDir)) {
    fs.rmSync(absDir, { recursive: true, force: true });
  }
  ensureSeedWorkspace(workspaceDir);
}

function writeSeedNotesWorkbook(targetPath: string): void {
  const wb = XLSX.utils.book_new();
  const maths = XLSX.utils.aoa_to_sheet([
    ['Etudiant', 'Note'],
    ['Awa Diop', 16],
    ['Moussa Ndiaye', 13],
    ['Fatou Fall', 18],
  ]);
  const ia = XLSX.utils.aoa_to_sheet([
    ['Etudiant', 'Note'],
    ['Awa Diop', 17],
    ['Moussa Ndiaye', 15],
    ['Fatou Fall', 19],
  ]);
  const gl = XLSX.utils.aoa_to_sheet([
    ['Etudiant', 'Note'],
    ['Awa Diop', 15],
    ['Moussa Ndiaye', 14],
    ['Fatou Fall', 17],
  ]);

  XLSX.utils.book_append_sheet(wb, maths, 'Maths');
  XLSX.utils.book_append_sheet(wb, ia, 'Agents_IA');
  XLSX.utils.book_append_sheet(wb, gl, 'Genie_Logiciel');
  writeWorkbook(wb, targetPath);
}

export interface WorkspaceEntry {
  name: string;
  relativePath: string;
  type: 'file' | 'directory';
  size: number;
  updatedAt: string;
}

export function listWorkspaceRecursive(workspaceDir = 'workspace'): WorkspaceEntry[] {
  const absRoot = path.resolve(process.cwd(), workspaceDir);
  if (!fs.existsSync(absRoot)) return [];

  const entries: WorkspaceEntry[] = [];
  const walk = (dir: string) => {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const full = path.join(dir, item.name);
      const rel = path.relative(absRoot, full).replace(/\\/g, '/');
      const stat = fs.statSync(full);
      entries.push({
        name: item.name,
        relativePath: rel,
        type: item.isDirectory() ? 'directory' : 'file',
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
      if (item.isDirectory()) {
        walk(full);
      }
    }
  };
  walk(absRoot);
  return entries;
}

export function buildExcelTools(config: ExcelConfig): CompiledTool[] {
  const root = config.root;
  const allowWrite = Boolean(config.allow_write);
  const humanReview = Boolean(config.human_review);

  const tools: CompiledTool[] = [
    {
      declaration: {
        name: 'excel_lister_feuilles',
        description:
          "Liste les feuilles d'un classeur Excel .xlsx et leurs dimensions (lignes, colonnes).",
        parameters: {
          type: Type.OBJECT,
          properties: {
            fichier: {
              type: Type.STRING,
              description: "Nom ou chemin relatif du fichier .xlsx (ex: 'notes_M2GL.xlsx').",
            },
          },
          required: ['fichier'],
        },
      },
      isWrite: false,
      requiresHumanReview: false,
      execute: async (args) => {
        const fichier = String(args.fichier ?? '');
        const target = resolveSafePath(root, fichier);
        checkExtension(target, ['.xlsx']);
        if (!fs.existsSync(target)) {
          throw new Error(`Fichier Excel introuvable : ${fichier}`);
        }
        const wb = readWorkbook(target);
        const infos = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const ref = ws?.['!ref'];
          const decoded = ref ? XLSX.utils.decode_range(ref) : null;
          return {
            feuille: name,
            lignes: decoded ? decoded.e.r - decoded.s.r + 1 : 0,
            colonnes: decoded ? decoded.e.c - decoded.s.c + 1 : 0,
          };
        });
        return JSON.stringify(infos);
      },
    },
    {
      declaration: {
        name: 'excel_lire_plage',
        description:
          "Lit une plage de cellules d'une feuille Excel (ex: 'A1:F40'). Si plage est omise, lit toute la feuille.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            fichier: {
              type: Type.STRING,
              description: "Chemin relatif du fichier .xlsx (ex: 'notes_M2GL.xlsx').",
            },
            feuille: {
              type: Type.STRING,
              description: "Nom exact de la feuille (ex: 'Maths').",
            },
            plage: {
              type: Type.STRING,
              description: "Plage A1 optionnelle (ex: 'A1:D20').",
            },
          },
          required: ['fichier', 'feuille'],
        },
      },
      isWrite: false,
      requiresHumanReview: false,
      execute: async (args) => {
        const fichier = String(args.fichier ?? '');
        const feuille = String(args.feuille ?? '');
        const plage = typeof args.plage === 'string' && args.plage.trim() ? args.plage.trim() : undefined;

        const target = resolveSafePath(root, fichier);
        checkExtension(target, ['.xlsx']);
        if (!fs.existsSync(target)) {
          throw new Error(`Fichier Excel introuvable : ${fichier}`);
        }
        const wb = readWorkbook(target);
        const ws = wb.Sheets[feuille];
        if (!ws) {
          throw new Error(
            `Feuille inconnue : '${feuille}'. Feuilles disponibles : ${wb.SheetNames.join(', ')}`
          );
        }
        const rows = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          range: plage,
          defval: null,
        }) as unknown[][];
        return JSON.stringify(rows.slice(0, MAX_EXCEL_ROWS));
      },
    },
  ];

  if (allowWrite) {
    tools.push(
      {
        declaration: {
          name: 'excel_ecrire_cellules',
          description:
            "Écrit des valeurs dans des cellules précises d'une feuille Excel existante (ex: cellules: { 'C1': 'Moyenne', 'C2': 16 }).",
          parameters: {
            type: Type.OBJECT,
            properties: {
              fichier: {
                type: Type.STRING,
                description: 'Chemin relatif du classeur .xlsx.',
              },
              feuille: {
                type: Type.STRING,
                description: 'Nom exact de la feuille cible.',
              },
              cellules_json: {
                type: Type.STRING,
                description:
                  'Objet JSON des cellules à écrire, ex: {"C1":"Moyenne","C2":16.5,"C3":14}.',
              },
            },
            required: ['fichier', 'feuille', 'cellules_json'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const fichier = String(args.fichier ?? '');
          const feuille = String(args.feuille ?? '');
          const rawCells = args.cellules ?? args.cellules_json;
          const cellsObj: Record<string, unknown> =
            typeof rawCells === 'string'
              ? (JSON.parse(rawCells) as Record<string, unknown>)
              : ((rawCells ?? {}) as Record<string, unknown>);

          const target = resolveSafePath(root, fichier);
          checkExtension(target, ['.xlsx']);
          if (!fs.existsSync(target)) {
            throw new Error(`Fichier Excel introuvable : ${fichier}`);
          }
          const wb = readWorkbook(target);
          const ws = wb.Sheets[feuille];
          if (!ws) {
            throw new Error(`Feuille inconnue : ${feuille}`);
          }

          let maxR = 0;
          let maxC = 0;
          if (ws['!ref']) {
            const d = XLSX.utils.decode_range(ws['!ref']);
            maxR = d.e.r;
            maxC = d.e.c;
          }

          const entries = Object.entries(cellsObj);
          for (const [ref, val] of entries) {
            const cell = XLSX.utils.decode_cell(ref);
            if (cell.r > maxR) maxR = cell.r;
            if (cell.c > maxC) maxC = cell.c;
            if (typeof val === 'number') {
              ws[ref] = { t: 'n', v: val };
            } else if (typeof val === 'boolean') {
              ws[ref] = { t: 'b', v: val };
            } else {
              ws[ref] = { t: 's', v: String(val ?? '') };
            }
          }
          ws['!ref'] = XLSX.utils.encode_range({
            s: { r: 0, c: 0 },
            e: { r: maxR, c: maxC },
          });
          writeWorkbook(wb, target);
          return `${entries.length} cellule(s) écrite(s) dans ${fichier} (${feuille}).`;
        },
      },
      {
        declaration: {
          name: 'excel_ajouter_feuille',
          description:
            "Ajoute une nouvelle feuille avec ses en-têtes dans un classeur Excel existant.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              fichier: {
                type: Type.STRING,
                description: 'Chemin relatif du classeur .xlsx.',
              },
              nom: {
                type: Type.STRING,
                description: 'Nom de la nouvelle feuille.',
              },
              en_tetes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Liste optionnelle des colonnes en-têtes.',
              },
            },
            required: ['fichier', 'nom'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const fichier = String(args.fichier ?? '');
          const nom = String(args.nom ?? '');
          const enTetes = Array.isArray(args.en_tetes)
            ? args.en_tetes.map(String)
            : [];
          const target = resolveSafePath(root, fichier);
          checkExtension(target, ['.xlsx']);
          if (!fs.existsSync(target)) {
            throw new Error(`Fichier Excel introuvable : ${fichier}`);
          }
          const wb = readWorkbook(target);
          if (wb.SheetNames.includes(nom)) {
            throw new Error(`La feuille '${nom}' existe déjà dans ${fichier}.`);
          }
          const ws = XLSX.utils.aoa_to_sheet(enTetes.length ? [enTetes] : []);
          XLSX.utils.book_append_sheet(wb, ws, nom);
          writeWorkbook(wb, target);
          return `Feuille '${nom}' ajoutée dans ${fichier}.`;
        },
      },
      {
        declaration: {
          name: 'excel_creer_classeur',
          description:
            "Crée un nouveau classeur .xlsx avec une feuille et des lignes (en-têtes + données).",
          parameters: {
            type: Type.OBJECT,
            properties: {
              fichier: {
                type: Type.STRING,
                description: "Nom du nouveau fichier .xlsx (ex: 'resultats.xlsx').",
              },
              feuille: {
                type: Type.STRING,
                description: "Nom de la feuille principale (ex: 'Classement').",
              },
              lignes_json: {
                type: Type.STRING,
                description:
                  'Tableau JSON 2D des lignes (en-têtes + données), ex: [["Rang","Etudiant","Moyenne"],[1,"Fatou Fall",18]].',
              },
            },
            required: ['fichier', 'feuille', 'lignes_json'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const fichier = String(args.fichier ?? '');
          const feuille = String(args.feuille ?? 'Feuille1');
          const rawRows = args.lignes ?? args.lignes_json;
          const rows: unknown[][] =
            typeof rawRows === 'string'
              ? (JSON.parse(rawRows) as unknown[][])
              : Array.isArray(rawRows)
                ? (rawRows as unknown[][])
                : [];

          const target = resolveSafePath(root, fichier);
          checkExtension(target, ['.xlsx']);
          fs.mkdirSync(path.dirname(target), { recursive: true });

          const wb = XLSX.utils.book_new();
          const ws = XLSX.utils.aoa_to_sheet(rows);
          XLSX.utils.book_append_sheet(wb, ws, feuille);
          writeWorkbook(wb, target);
          return `Classeur créé : ${fichier} (feuille '${feuille}', ${rows.length} ligne(s)).`;
        },
      }
    );
  }

  return tools;
}

function globMatch(name: string, pattern: string): boolean {
  if (!pattern || pattern === '*') return true;
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, 'i').test(name);
}

export function buildFsTools(config: FsConfig): CompiledTool[] {
  const root = config.root;
  const extensions = config.extensions ?? ['.xlsx', '.csv', '.txt'];
  const allowWrite = Boolean(config.allow_write);
  const allowDelete = Boolean(config.allow_delete);
  const humanReview = Boolean(config.human_review);

  const tools: CompiledTool[] = [
    {
      declaration: {
        name: 'fs_lister',
        description:
          "Liste les fichiers et dossiers dans un sous-dossier du workspace selon un motif (ex: '*' ou '*.xlsx').",
        parameters: {
          type: Type.OBJECT,
          properties: {
            dossier: {
              type: Type.STRING,
              description: "Sous-dossier relatif ('.' par défaut).",
            },
            motif: {
              type: Type.STRING,
              description: "Motif glob optionnel (ex: '*.xlsx').",
            },
          },
        },
      },
      isWrite: false,
      requiresHumanReview: false,
      execute: async (args) => {
        const dossier = typeof args.dossier === 'string' && args.dossier.trim() ? args.dossier : '.';
        const motif = typeof args.motif === 'string' && args.motif.trim() ? args.motif : '*';
        const target = resolveSafePath(root, dossier);
        if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
          throw new Error(`Dossier introuvable : ${dossier}`);
        }
        const items = fs
          .readdirSync(target, { withFileTypes: true })
          .filter((item) => globMatch(item.name, motif))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((item) => {
            const stat = fs.statSync(path.join(target, item.name));
            return {
              nom: item.name,
              type: item.isDirectory() ? 'dossier' : 'fichier',
              taille: stat.size,
              modifie_le: stat.mtime.toISOString(),
            };
          });
        return JSON.stringify(items);
      },
    },
    {
      declaration: {
        name: 'fs_lire_texte',
        description: 'Lit un fichier texte autorisé dans le workspace (max 20 Ko).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            fichier: {
              type: Type.STRING,
              description: 'Chemin relatif du fichier texte.',
            },
          },
          required: ['fichier'],
        },
      },
      isWrite: false,
      requiresHumanReview: false,
      execute: async (args) => {
        const fichier = String(args.fichier ?? '');
        const target = resolveSafePath(root, fichier);
        checkExtension(target, extensions);
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
          throw new Error(`Fichier introuvable : ${fichier}`);
        }
        const buf = fs.readFileSync(target);
        const truncated = buf.length > MAX_READ_BYTES;
        const text = buf.subarray(0, MAX_READ_BYTES).toString('utf-8');
        return truncated ? `${text}\n... [contenu tronqué à 20 Ko]` : text;
      },
    },
  ];

  if (allowWrite) {
    tools.push(
      {
        declaration: {
          name: 'fs_ecrire_texte',
          description: 'Écrit du contenu texte dans un fichier autorisé du workspace.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              fichier: {
                type: Type.STRING,
                description: 'Chemin relatif du fichier cible.',
              },
              contenu: {
                type: Type.STRING,
                description: 'Texte à écrire dans le fichier.',
              },
            },
            required: ['fichier', 'contenu'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const fichier = String(args.fichier ?? '');
          const contenu = String(args.contenu ?? '');
          const target = resolveSafePath(root, fichier);
          checkExtension(target, extensions);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, contenu, 'utf-8');
          return `Fichier écrit : ${fichier}`;
        },
      },
      {
        declaration: {
          name: 'fs_creer_dossier',
          description: 'Crée un dossier (et ses parents) dans le workspace.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              dossier: {
                type: Type.STRING,
                description: "Chemin relatif du dossier à créer (ex: 'archives').",
              },
            },
            required: ['dossier'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const dossier = String(args.dossier ?? '');
          const target = resolveSafePath(root, dossier);
          fs.mkdirSync(target, { recursive: true });
          return `Dossier créé : ${dossier}`;
        },
      },
      {
        declaration: {
          name: 'fs_deplacer',
          description: 'Déplace un fichier ou dossier vers une destination dans le workspace.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              source: {
                type: Type.STRING,
                description: "Chemin source relatif (ex: 'notes_M2GL.xlsx').",
              },
              destination: {
                type: Type.STRING,
                description: "Chemin destination relatif (ex: 'archives/notes_M2GL.xlsx').",
              },
            },
            required: ['source', 'destination'],
          },
        },
        isWrite: true,
        requiresHumanReview: humanReview,
        execute: async (args) => {
          const source = String(args.source ?? '');
          const destination = String(args.destination ?? '');
          const src = resolveSafePath(root, source);
          const dst = resolveSafePath(root, destination);
          if (!fs.existsSync(src)) {
            throw new Error(`Source introuvable : ${source}`);
          }
          if (fs.statSync(src).isFile()) {
            checkExtension(src, extensions);
            checkExtension(dst, extensions);
          }
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.renameSync(src, dst);
          return `Déplacé : ${source} -> ${destination}`;
        },
      }
    );
  }

  if (allowDelete) {
    tools.push({
      declaration: {
        name: 'fs_supprimer',
        description: 'Supprime un fichier autorisé dans le workspace.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            fichier: {
              type: Type.STRING,
              description: 'Chemin relatif du fichier à supprimer.',
            },
          },
          required: ['fichier'],
        },
      },
      isWrite: true,
      requiresHumanReview: humanReview,
      execute: async (args) => {
        const fichier = String(args.fichier ?? '');
        const target = resolveSafePath(root, fichier);
        checkExtension(target, extensions);
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
          throw new Error(`Fichier introuvable : ${fichier}`);
        }
        fs.unlinkSync(target);
        return `Fichier supprimé : ${fichier}`;
      },
    });
  }

  return tools;
}
