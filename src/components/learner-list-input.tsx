import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Card, Chip } from '@/components/studio-ui';
import { Button, ErrorText, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { buildClassListTemplate, parseTypedList, readClassList, type ListResult, type NewLearner } from '@/lib/class-list';
import { pickSpreadsheet, shareSpreadsheet } from '@/lib/files';

type Mode = 'type' | 'excel';

/** Add learners by typing names (one per line) or from an Excel class list. */
export function LearnerListInput({ onChange }: { onChange: (learners: NewLearner[]) => void }) {
  const [mode, setMode] = useState<Mode>('type');
  const [text, setText] = useState('');
  const [result, setResult] = useState<ListResult>({ learners: [], issues: [] });
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function update(r: ListResult) {
    setResult(r);
    onChange(r.learners);
  }

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setFileName(null);
    update(m === 'type' ? parseTypedList(text) : { learners: [], issues: [] });
  }

  async function chooseFile() {
    setError(null);
    setBusy(true);
    try {
      const file = await pickSpreadsheet();
      if (!file) return;
      setFileName(file.name);
      update(readClassList(file.base64));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function template() {
    setError(null);
    try {
      await shareSpreadsheet(buildClassListTemplate(), 'Class list template.xlsx', 'Class list template');
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.wrap}>
        <Chip label="Type names" selected={mode === 'type'} onPress={() => switchMode('type')} />
        <Chip label="Excel class list" selected={mode === 'excel'} onPress={() => switchMode('excel')} />
      </View>

      {mode === 'type' ? (
        <>
          <Muted>One learner per line. "Ayanda Dlamini" or "Dlamini, Ayanda". Add a learner number at the start if you have it.</Muted>
          <TextInput
            multiline
            value={text}
            onChangeText={(t) => {
              setText(t);
              update(parseTypedList(t));
            }}
            placeholder={'9-001 Ayanda Dlamini\nBongani Khumalo\nMokoena, Lerato'}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            autoCorrect={false}
            style={styles.box}
            textAlignVertical="top"
          />
        </>
      ) : (
        <>
          <Muted>Use the template, or the school's own list with Surname and First name columns. A learner number column helps avoid duplicates.</Muted>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button title="Get template" variant="secondary" onPress={template} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={fileName ? 'Choose another' : 'Choose file'} onPress={chooseFile} loading={busy} />
            </View>
          </View>
          {fileName && <Muted>{fileName}</Muted>}
        </>
      )}

      {error && <ErrorText>{error}</ErrorText>}

      {result.learners.length > 0 && (
        <Card style={{ paddingVertical: 8 }}>
          <Text style={styles.ready}>
            {'✓'} {result.learners.length} learner{result.learners.length === 1 ? '' : 's'} ready
          </Text>
          {result.learners.slice(0, 8).map((l, i) => (
            <Text key={i} style={styles.item}>
              {l.firstName} {l.lastName}
              {l.learnerNumber ? `  ·  ${l.learnerNumber}` : ''}
            </Text>
          ))}
          {result.learners.length > 8 && <Muted>and {result.learners.length - 8} more</Muted>}
        </Card>
      )}
      {result.issues.map((m, i) => (
        <Text key={i} style={styles.issue}>
          {m}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  box: {
    minHeight: 160,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    backgroundColor: colors.card,
  },
  ready: { fontSize: 15, fontWeight: '700', color: colors.primaryDark, marginBottom: 4 },
  item: { fontSize: 14, color: colors.text, paddingVertical: 2 },
  issue: { fontSize: 13, color: colors.warning },
});
