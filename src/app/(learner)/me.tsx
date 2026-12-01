import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { JoinClassCard, LearnerScreen, ls, Panel } from '@/components/learner-ui';
import { Pill } from '@/components/studio-ui';
import { Button, ErrorText, Field } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { shareParentCode } from '@/lib/family';
import { setParentPhone } from '@/lib/parent';
import { useLearner } from '@/lib/learner-context';

export default function Me() {
  const { data } = useLearner();
  const { signOut } = useAuth();
  const [error, setError] = useState<string | null>(null);

  return (
    <LearnerScreen kicker="ME" title={data?.learner.name ?? 'Me'}>
      {data && (
        <>
          <Text style={ls.section}>My classes</Text>
          <Panel>
            {data.classes.length === 0 && <Text style={ls.muted}>Not in a class yet.</Text>}
            {data.classes.map((c, i) => (
              <View key={c.id} style={[{ paddingVertical: 8 }, i > 0 && ls.divider]}>
                <Text style={ls.cardTitle}>{c.name}</Text>
                <Text style={ls.muted}>{c.subject}</Text>
              </View>
            ))}
          </Panel>

          {data.parentCode !== null && <Text style={ls.section}>My parent code</Text>}
          {data.parentCode !== null && (
            <View style={styles.codeCard}>
              {data.parentJoined ? (
                <Pill text="Your parent has joined" tone="good" />
              ) : (
                <Text style={styles.codeHint}>Give this code to your parent or guardian so they can follow your progress.</Text>
              )}
              <Text style={styles.code} selectable>
                {data.parentCode ?? '—'}
              </Text>
              {data.parentCode && <Button title="Send to my parent" onPress={() => shareParentCode(data.learner.firstName, data.parentCode!).catch((e) => setError(e.message))} />}
            </View>
          )}
          {data.parentCode !== null && !data.parentJoined && <ParentPhone />}
          {error && <ErrorText>{error}</ErrorText>}

          <Text style={ls.section}>Join another class</Text>
          <JoinClassCard startOpen />

          <View style={{ height: 8 }} />
          <Button title="Log out" variant="secondary" onPress={signOut} />
        </>
      )}
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  codeCard: { backgroundColor: colors.primaryTint, borderRadius: 18, padding: 18, gap: 10, alignItems: 'center' },
  codeHint: { fontSize: 14, color: colors.primaryDark, textAlign: 'center' },
  code: { fontSize: 32, fontWeight: '800', letterSpacing: 4, color: colors.primaryDark, fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }) },
});

/** "My parent's number": the easiest way for a parent to find their child (no code). */
function ParentPhone() {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const n = await setParentPhone(phone);
      setMsg(n ? 'Found your parent. Your teacher will confirm the link.' : 'Saved. When your parent signs up with this number, they will find you.');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={ls.section}>My parent's number</Text>
      <Text style={ls.muted}>Add your parent or guardian's cellphone number. When they sign up with it, they find you without a code.</Text>
      <Field label="Cellphone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="e.g. 082 000 0000" />
      {err && <ErrorText>{err}</ErrorText>}
      {msg && <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primaryDark }}>{'\u2713'} {msg}</Text>}
      <Button title="Save number" variant="secondary" onPress={save} loading={busy} />
    </View>
  );
}
