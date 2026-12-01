import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LearnerScreen, ls, Panel } from '@/components/learner-ui';
import { Pill } from '@/components/studio-ui';
import { Button, ErrorText, Field, Muted } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { redeemCode } from '@/lib/family';
import { findMyChildren, setMyPhone } from '@/lib/parent';
import { useParent } from '@/lib/parent-context';

export default function ParentMe() {
  const { kids, refreshKids } = useParent();
  const { signOut, refreshFamily } = useAuth();
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      setMessage(await fn());
      await Promise.all([refreshKids(), refreshFamily()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const found = (r: { linked: number; pending: number }) =>
    r.pending ? `Found ${r.pending} child${r.pending > 1 ? 'ren' : ''} waiting for the teacher to confirm.` : 'No new children found for this number yet.';

  return (
    <LearnerScreen kicker="ME" title="My children">
      <Panel>
        {kids?.children.map((c, i) => (
          <View key={c.id} style={[styles.row, i > 0 && ls.divider]}>
            <Text style={[ls.cardTitle, { flex: 1 }]}>{c.name}</Text>
            <Pill text="Linked" tone="good" />
          </View>
        ))}
        {kids?.waiting.map((n) => (
          <View key={n} style={[styles.row, ls.divider]}>
            <Text style={[ls.cardTitle, { flex: 1 }]}>{n}</Text>
            <Pill text="Teacher to confirm" tone="warn" />
          </View>
        ))}
        {kids && !kids.children.length && !kids.waiting.length && <Text style={ls.muted}>No children linked yet.</Text>}
      </Panel>

      <Text style={ls.section}>Find my child</Text>
      <Muted>
        We match your cellphone number with the number your child adds in their app (Me → My parent's number) or the number the school has for you.
      </Muted>
      <Field label="My cellphone number" value={phone ?? kids?.phone ?? ''} onChangeText={setPhone} keyboardType="phone-pad" placeholder="e.g. 082 000 0000" />
      <Button
        title="Check again"
        loading={busy === 'find'}
        onPress={() => run('find', async () => found(phone !== null && phone !== kids?.phone ? await setMyPhone(phone) : await findMyChildren()))}
      />

      <Text style={ls.section}>Have a parent code?</Text>
      <Muted>Your child can also send you the code from their app.</Muted>
      <Field label="Parent code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. K7QM-4PXR" />
      <Button
        title="Link with code"
        variant="secondary"
        loading={busy === 'code'}
        onPress={() =>
          run('code', async () => {
            const r = await redeemCode(code, 'parent');
            setCode('');
            return r.status === 'linked' ? `You're linked to ${r.name}.` : `Request sent. The teacher will confirm you as ${r.name}'s parent.`;
          })
        }
      />

      {error && <ErrorText>{error}</ErrorText>}
      {message && <Text style={styles.message}>{'✓'} {message}</Text>}

      <View style={{ height: 8 }} />
      <Button title="Log out" variant="secondary" onPress={signOut} />
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  message: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
});
