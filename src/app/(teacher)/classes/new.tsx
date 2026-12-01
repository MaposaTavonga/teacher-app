import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/back-header';
import { LearnerListInput } from '@/components/learner-list-input';
import { Chip, SectionTitle } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import type { NewLearner } from '@/lib/class-list';
import { createClass, loadSubjects } from '@/lib/classes';

const GRADES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const gradeLabel = (g: number) => (g === 0 ? 'Grade R' : `Grade ${g}`);

export default function NewClassScreen() {
  const { memberships } = useAuth();
  const school = memberships.find((m) => m.status === 'approved');

  const [subjects, setSubjects] = useState<string[]>([]);
  const [subject, setSubject] = useState<string | null>(null);
  const [otherSubject, setOtherSubject] = useState('');
  const [grade, setGrade] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [learners, setLearners] = useState<NewLearner[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadSubjects()
      .then(setSubjects)
      .catch((e) => setError(e.message));
  }, []);

  const subjectName = subject === 'other' ? otherSubject.trim() : subject;

  // Suggest a name until the teacher types their own.
  useEffect(() => {
    if (nameEdited) return;
    if (grade !== null && subjectName) setName(`${gradeLabel(grade)} ${subjectName}`);
  }, [grade, subjectName, nameEdited]);

  async function save() {
    setError(null);
    if (!school) return setError('You need to be approved at a school first.');
    if (!subjectName) return setError('Choose a subject.');
    if (grade === null) return setError('Choose a grade.');
    if (!name.trim()) return setError('Give the class a name.');
    setSaving(true);
    try {
      const id = await createClass({ schoolId: school.schoolId, subject: subjectName, grade, name: name.trim(), learners });
      router.replace({ pathname: '/classes/[classId]', params: { classId: id } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BackHeader title="New class" subtitle={school?.schoolName ?? undefined} />

        <SectionTitle>Subject</SectionTitle>
        <View style={styles.wrap}>
          {subjects.map((s) => (
            <Chip key={s} label={s} selected={subject === s} onPress={() => setSubject(s)} />
          ))}
          <Chip label="Other subject" selected={subject === 'other'} onPress={() => setSubject('other')} />
        </View>
        {subject === 'other' && <Field label="Subject name" value={otherSubject} onChangeText={setOtherSubject} placeholder="e.g. Natural Sciences" autoCapitalize="words" />}

        <SectionTitle>Grade</SectionTitle>
        <View style={styles.wrap}>
          {GRADES.map((g) => (
            <Chip key={g} label={g === 0 ? 'R' : String(g)} selected={grade === g} onPress={() => setGrade(g)} />
          ))}
        </View>

        <Field
          label="Class name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            setNameEdited(true);
          }}
          placeholder="e.g. Grade 9B Mathematics"
        />

        <SectionTitle>Learners</SectionTitle>
        <Muted>You can also add learners later from the class page.</Muted>
        <LearnerListInput onChange={setLearners} />

        {error && <ErrorText>{error}</ErrorText>}
        <Button
          title={learners.length ? `Create class with ${learners.length} learner${learners.length === 1 ? '' : 's'}` : 'Create class'}
          onPress={save}
          loading={saving}
        />
        <Text style={styles.note}>If your school's ATP for this subject and grade is in the app, the weekly topic is linked automatically.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
});
