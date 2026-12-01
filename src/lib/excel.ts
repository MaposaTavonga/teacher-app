// Assessment Studio: Excel mark sheets.
// 1. buildMarkSheet: a template already filled in with the class list.
// 2. readMarkSheet: reads a filled-in sheet back, matches learners and checks every mark.
import * as XLSX from 'xlsx';

export type SheetQuestion = { id: string; label: string; maxMarks: number };
export type SheetLearner = { id: string; firstName: string; lastName: string; learnerNumber: string | null };

export type SheetTask = {
  taskId: string;
  assessmentTitle: string;
  className: string;
  totalMarks: number;
  questions: SheetQuestion[];
  learners: SheetLearner[];
};

export type MarkEntry = {
  learnerId: string;
  absent: boolean;
  total: number | null;
  questions: Record<string, number | null>;
};

export type SheetIssue = {
  kind: 'unknown-learner' | 'invalid' | 'too-high' | 'duplicate' | 'wrong-sheet';
  row: number | null; // spreadsheet row number, as the teacher sees it
  message: string;
};

export type SheetReadResult = {
  entries: MarkEntry[]; // only rows with no problems
  matched: number;
  issues: SheetIssue[];
  missing: string[]; // learners in the class with no marks in the sheet
};

const ABOUT_SHEET = 'About';
const ABSENT_WORDS = new Set(['a', 'ab', 'abs', 'absent', 'y', 'yes', 'x', '1', 'true']);

function norm(v: unknown): string {
  return String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** Create the mark sheet for one class. Returns the .xlsx file as base64. */
export function buildMarkSheet(task: SheetTask): string {
  const hasQuestions = task.questions.length > 0;
  const header = [
    'Learner number',
    'Surname',
    'First name',
    ...(hasQuestions ? task.questions.map((q) => `${q.label} (${fmt(q.maxMarks)})`) : [`Total (${fmt(task.totalMarks)})`]),
    'Absent (Y)',
  ];
  const rows = task.learners.map((l) => [l.learnerNumber ?? '', l.lastName, l.firstName]);
  const marks = XLSX.utils.aoa_to_sheet([header, ...rows]);
  marks['!cols'] = header.map((h, i) => ({ wch: i < 3 ? 16 : Math.max(10, h.length + 2) }));

  const about = XLSX.utils.aoa_to_sheet([
    ['Assessment', task.assessmentTitle],
    ['Class', task.className],
    ['Total marks', task.totalMarks],
    ['Task ID', task.taskId],
    [],
    ['How to fill in'],
    ['1. Enter each learner’s marks in the Marks sheet. Leave a cell empty if it isn’t marked yet.'],
    ['2. For an absent learner, type Y in "Absent (Y)". Absent is never counted as 0.'],
    ['3. Don’t change the learner numbers, the column headings, or this sheet.'],
    ['4. Save the file, then upload it in the app.'],
  ]);
  about['!cols'] = [{ wch: 18 }, { wch: 60 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, marks, 'Marks');
  XLSX.utils.book_append_sheet(wb, about, ABOUT_SHEET);
  return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
}

type Cell = { kind: 'empty' } | { kind: 'absent' } | { kind: 'number'; value: number } | { kind: 'invalid'; raw: string };

function readCell(v: unknown): Cell {
  if (v === null || v === undefined) return { kind: 'empty' };
  if (typeof v === 'number') return Number.isFinite(v) ? { kind: 'number', value: v } : { kind: 'invalid', raw: String(v) };
  const s = String(v).trim();
  if (s === '' || s === '-') return { kind: 'empty' };
  if (['a', 'ab', 'abs', 'absent'].includes(s.toLowerCase())) return { kind: 'absent' };
  const n = Number(s.replace(',', '.')); // "12,5" (South African decimal comma) → 12.5
  return Number.isFinite(n) ? { kind: 'number', value: n } : { kind: 'invalid', raw: s };
}

/** Read a filled-in mark sheet (base64 .xlsx, .xls or .csv) and check it against the class. */
export function readMarkSheet(base64: string, task: SheetTask): SheetReadResult {
  const issues: SheetIssue[] = [];
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(base64, { type: 'base64' });
  } catch {
    return { entries: [], matched: 0, missing: [], issues: [{ kind: 'invalid', row: null, message: 'This file couldn’t be read. Save it as an Excel (.xlsx) file and try again.' }] };
  }

  // Was this sheet made for a different class or assessment?
  const about = wb.Sheets[ABOUT_SHEET];
  if (about) {
    const aboutRows = XLSX.utils.sheet_to_json<unknown[]>(about, { header: 1, defval: null });
    const idRow = aboutRows.find((r) => norm(r?.[0]) === 'task id');
    const sheetTaskId = idRow ? String(idRow[1] ?? '').trim() : '';
    if (sheetTaskId && sheetTaskId !== task.taskId) {
      const classRow = aboutRows.find((r) => norm(r?.[0]) === 'class');
      const other = classRow?.[1] ? ` (${classRow[1]})` : '';
      return {
        entries: [],
        matched: 0,
        missing: [],
        issues: [{ kind: 'wrong-sheet', row: null, message: `This mark sheet was made for a different class or assessment${other}. Upload the sheet for ${task.className}.` }],
      };
    }
  }

  const sheetName = wb.SheetNames.find((n) => n !== ABOUT_SHEET) ?? wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });

  // Find the heading row (it may not be the first row in a teacher's own sheet).
  const headerIndex = rows.slice(0, 15).findIndex((r) => (r ?? []).some((c) => norm(c) === 'learner number'));
  if (headerIndex === -1) {
    return { entries: [], matched: 0, missing: [], issues: [{ kind: 'invalid', row: null, message: 'Couldn’t find a "Learner number" column. Use the mark sheet downloaded from the app.' }] };
  }
  const header = (rows[headerIndex] ?? []).map(norm);
  const col = (test: (h: string) => boolean) => header.findIndex(test);

  const numberCol = col((h) => h === 'learner number');
  const surnameCol = col((h) => h === 'surname' || h === 'last name');
  const firstCol = col((h) => h === 'first name' || h === 'name');
  const absentCol = col((h) => h.startsWith('absent'));
  const totalCol = col((h) => h.startsWith('total'));
  const qCols = task.questions.map((q) => ({
    q,
    index: col((h) => {
      const label = q.label.toLowerCase();
      return h === label || h.startsWith(label + ' ') || h.startsWith(label + '(');
    }),
  }));
  const useQuestions = qCols.some((c) => c.index !== -1);

  if (!useQuestions && totalCol === -1) {
    return { entries: [], matched: 0, missing: [], issues: [{ kind: 'invalid', row: null, message: 'Couldn’t find any mark columns. Use the mark sheet downloaded from the app.' }] };
  }

  const byNumber = new Map(task.learners.filter((l) => l.learnerNumber).map((l) => [norm(l.learnerNumber), l]));
  const byName = new Map(task.learners.map((l) => [`${norm(l.lastName)}|${norm(l.firstName)}`, l]));
  const seen = new Set<string>();
  const problemIds = new Set<string>(); // learners whose row has an issue (already reported)
  const entries: MarkEntry[] = [];
  let matched = 0;

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const rowNo = i + 1;
    if (r.every((c) => readCell(c).kind === 'empty')) continue;

    const number = norm(r[numberCol]);
    const surname = surnameCol >= 0 ? norm(r[surnameCol]) : '';
    const first = firstCol >= 0 ? norm(r[firstCol]) : '';
    const learner = (number && byNumber.get(number)) || byName.get(`${surname}|${first}`);
    const who = [r[surnameCol], r[firstCol]].filter(Boolean).join(', ') || r[numberCol] || `row ${rowNo}`;

    if (!learner) {
      issues.push({ kind: 'unknown-learner', row: rowNo, message: `Row ${rowNo}: "${who}" isn’t in ${task.className}.` });
      continue;
    }
    if (seen.has(learner.id)) {
      issues.push({ kind: 'duplicate', row: rowNo, message: `Row ${rowNo}: ${learner.firstName} ${learner.lastName} appears more than once.` });
      continue;
    }
    seen.add(learner.id);
    matched++;

    const name = `${learner.firstName} ${learner.lastName}`;
    const absentFlag = absentCol >= 0 && ABSENT_WORDS.has(norm(r[absentCol]));
    let rowAbsent = absentFlag;
    let rowOk = true;
    const questions: Record<string, number | null> = {};
    let total: number | null = null;
    let anyMark = false;

    const check = (raw: unknown, max: number, what: string): number | null => {
      const cell = readCell(raw);
      if (cell.kind === 'empty') return null;
      if (cell.kind === 'absent') {
        rowAbsent = true;
        return null;
      }
      if (cell.kind === 'invalid') {
        issues.push({ kind: 'invalid', row: rowNo, message: `Row ${rowNo}: ${name}, ${what} "${cell.raw}" isn’t a number.` });
        rowOk = false;
        return null;
      }
      if (cell.value < 0 || cell.value > max) {
        issues.push({ kind: 'too-high', row: rowNo, message: `Row ${rowNo}: ${name}, ${what} is ${fmt(cell.value)} but the maximum is ${fmt(max)}.` });
        rowOk = false;
        return null;
      }
      anyMark = true;
      return cell.value;
    };

    if (useQuestions) {
      for (const { q, index } of qCols) {
        questions[q.id] = index >= 0 ? check(r[index], q.maxMarks, q.label) : null;
      }
    } else {
      total = check(r[totalCol], task.totalMarks, 'the total');
    }

    if (!rowOk) {
      problemIds.add(learner.id);
      continue;
    }
    if (rowAbsent) {
      entries.push({ learnerId: learner.id, absent: true, total: null, questions: {} });
    } else if (anyMark) {
      entries.push({ learnerId: learner.id, absent: false, total, questions });
    }
  }

  const withMarks = new Set(entries.map((e) => e.learnerId));
  const missing = task.learners
    .filter((l) => !withMarks.has(l.id) && !problemIds.has(l.id))
    .map((l) => `${l.firstName} ${l.lastName}`);

  return { entries, matched, issues, missing };
}
