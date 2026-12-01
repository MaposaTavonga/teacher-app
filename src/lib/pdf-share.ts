// Make a PDF from HTML and open the share sheet (WhatsApp, email, print…).
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { prettyDate } from './dates';
import { analyseResults, analysisDocHtml } from './results-analysis';
import { loadResultsSource, recordReport } from './studio-home';

export async function sharePdf(html: string, title: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ uri });
    return;
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

/** The HOD "Analysis of Results" for one assessment (all its classes, or one class). */
export async function shareAnalysisOfResults(assessmentId: string, schoolName: string | null, classId?: string | null): Promise<void> {
  const src = await loadResultsSource(assessmentId);
  const chosen = classId ? src.classes.filter((c) => c.classId === classId) : src.classes;
  const result = analyseResults(chosen.flatMap((c) => c.percents), src.passPercent, chosen.reduce((n, c) => n + c.absent, 0));
  if (!result.total) throw new Error('No marks captured yet.');
  await sharePdf(
    analysisDocHtml({
      schoolName,
      subjectGrade: src.subjectGrade,
      termLabel: src.termLabel,
      assessmentTitle: src.title,
      scopeLabel: chosen.length > 1 ? `All classes (${chosen.map((c) => c.className).join(', ')})` : chosen[0]?.className ?? '',
      dateLabel: prettyDate(src.date),
      totalMarks: src.totalMarks,
      result,
    }),
    'Analysis of Results'
  );
  await Promise.all(chosen.map((c) => recordReport(c.classId, 'assessment', assessmentId)));
}
