// Class lists: read learners from typed lines or from an Excel class list.
import * as XLSX from 'xlsx';

export type NewLearner = { firstName: string; lastName: string; learnerNumber: string | null };
export type ListResult = { learners: NewLearner[]; issues: string[] };

const clean = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ');
const hasDigit = (s: string) => /\d/.test(s);
const title = (s: string) => (s === s.toUpperCase() || s === s.toLowerCase() ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : s);

function finish(list: NewLearner[], issues: string[]): ListResult {
  // Drop exact repeats (same number, or same name with no number).
  const seen = new Set<string>();
  const learners: NewLearner[] = [];
  for (const l of list) {
    const key = l.learnerNumber ? `#${l.learnerNumber.toLowerCase()}` : `${l.firstName} ${l.lastName}`.toLowerCase();
    if (seen.has(key)) {
      issues.push(`${l.firstName} ${l.lastName} is in the list twice, so it was added once.`);
      continue;
    }
    seen.add(key);
    learners.push({ ...l, firstName: title(l.firstName), lastName: title(l.lastName) });
  }
  return { learners, issues };
}

/**
 * One learner per line. Accepted:
 *   Ayanda Dlamini            (last word is the surname)
 *   Dlamini, Ayanda           (comma = surname first, like SA-SAMS lists)
 *   9-001 Ayanda Dlamini      (a learner number at the start or end)
 */
export function parseTypedList(text: string): ListResult {
  const issues: string[] = [];
  const list: NewLearner[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    let line = clean(raw.replace(/^\s*\d+[.)]\s+/, '')); // "1. Ayanda" numbering
    if (!line) return;

    let learnerNumber: string | null = null;
    const parts = line.split(/[\t;]+/).map(clean).filter(Boolean);
    if (parts.length > 1) {
      // Pasted from a spreadsheet: pull out the column that is a number.
      const numIdx = parts.findIndex(hasDigit);
      if (numIdx !== -1) learnerNumber = parts.splice(numIdx, 1)[0];
      // Columns are taken as "first name, surname".
      line = parts.length === 2 ? `${parts[1]}, ${parts[0]}` : parts.join(' ');
    } else {
      const words = line.split(' ');
      if (words.length > 1 && hasDigit(words[0])) learnerNumber = words.shift()!;
      else if (words.length > 1 && hasDigit(words[words.length - 1])) learnerNumber = words.pop()!;
      line = words.join(' ');
    }

    let firstName = '';
    let lastName = '';
    if (line.includes(',')) {
      const [sur, ...rest] = line.split(',');
      lastName = clean(sur);
      firstName = clean(rest.join(' '));
    } else {
      const words = line.split(' ');
      lastName = words.pop() ?? '';
      firstName = words.join(' ');
    }

    if (!firstName || !lastName || hasDigit(firstName + lastName)) {
      issues.push(`Line ${i + 1} ("${clean(raw)}") needs a first name and a surname.`);
      return;
    }
    list.push({ firstName, lastName, learnerNumber });
  });
  return finish(list, issues);
}

const NUMBER_HEADS = ['learner number', 'learner no', 'learner no.', 'admission number', 'admission no', 'accession number', 'number', 'no', 'no.'];
const FIRST_HEADS = ['first name', 'first names', 'firstname', 'name', 'names', 'given name', 'given names'];
const SURNAME_HEADS = ['surname', 'last name', 'lastname', 'family name'];

/** The class list template teachers fill in. Returns .xlsx as base64. */
export function buildClassListTemplate(): string {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Learner number', 'First name', 'Surname'],
    ['9-001', 'Ayanda', 'Dlamini'],
  ]);
  ws['!cols'] = [{ wch: 16 }, { wch: 22 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Class list');
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
}

/** Read an Excel or CSV class list (the template, or the school's own export). */
export function readClassList(base64: string): ListResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(base64, { type: 'base64' });
  } catch {
    return { learners: [], issues: ['This file couldn’t be read. Save it as an Excel (.xlsx) file and try again.'] };
  }
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: false });
  const norm = (v: unknown) => clean(v).toLowerCase();

  const headerIndex = rows.slice(0, 20).findIndex((r) => (r ?? []).some((c) => SURNAME_HEADS.includes(norm(c))));
  if (headerIndex === -1) {
    return { learners: [], issues: ['Couldn’t find a "Surname" column. Use the class list template, or add headings: Learner number, First name, Surname.'] };
  }
  const header = (rows[headerIndex] ?? []).map(norm);
  const surCol = header.findIndex((h) => SURNAME_HEADS.includes(h));
  const firstCol = header.findIndex((h) => FIRST_HEADS.includes(h));
  const numCol = header.findIndex((h) => NUMBER_HEADS.includes(h));
  if (firstCol === -1) return { learners: [], issues: ['Couldn’t find a "First name" column next to the surnames.'] };

  const issues: string[] = [];
  const list: NewLearner[] = [];
  rows.slice(headerIndex + 1).forEach((r, i) => {
    const firstName = clean(r?.[firstCol]);
    const lastName = clean(r?.[surCol]);
    const learnerNumber = numCol === -1 ? null : clean(r?.[numCol]) || null;
    if (!firstName && !lastName) return;
    if (!firstName || !lastName) {
      issues.push(`Row ${headerIndex + i + 2} needs both a first name and a surname.`);
      return;
    }
    list.push({ firstName, lastName, learnerNumber });
  });
  return finish(list, issues);
}
