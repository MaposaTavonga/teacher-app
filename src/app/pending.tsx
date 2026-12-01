import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { RolePicker, roleInfo } from '@/components/role-picker';
import { Button, ErrorText, Muted, Screen, Title } from '@/components/ui';
import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth';
import { redeemCode, type JoinRole } from '@/lib/family';
import { findMyChildren, setMyPhone } from '@/lib/parent';
import { supabase } from '@/lib/supabase';

const HELP: Record<JoinRole, { title: string; where: string; placeholder: string }> = {
  learner: { title: 'Join your class', where: 'Your teacher shares it in class, on WhatsApp or on a poster. It has 6 letters and numbers.', placeholder: 'K7QM4P' },
  parent: { title: "Link to your child", where: 'Your child finds it on the Me tab of their app, or sends it to you with "Send to my parent".', placeholder: 'K7QM-4PXR' },
  teacher: { title: 'Join your school', where: 'Your school administrator gives it to staff.', placeholder: 'ABCD-2026' },
};

/** Signed in but no role yet: choose who you are (if not chosen at sign-up), then enter the matching code. */
export default function Pending() {
  const { session, memberships, refreshMemberships, refreshFamily, signOut } = useAuth();
  const saved = (session?.user.user_metadata?.role ?? null) as JoinRole | null;
  const [role, setRole] = useState<JoinRole | null>(roleInfo(saved) ? saved : null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const waiting = memberships.some((m) => m.status === 'pending');
  const suspended = memberships.length > 0 && memberships.every((m) => m.status === 'suspended');

  async function pick(r: JoinRole | null) {
    setRole(r);
    setError(null);
    setCode('');
    // Remember the choice so the right screen shows next time (wording only; the code decides access).
    supabase.auth.updateUser({ data: { role: r } }).catch(() => undefined);
  }

  async function join() {
    if (!role) return;
    if (!code.trim()) return setError('Enter your code.');
    setBusy(true);
    setError(null);
    try {
      const result = await redeemCode(code, role);
      if (result.kind === 'school') await refreshMemberships();
      else await refreshFamily(); // opens the learner / parent screens
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (suspended) {
    return (
      <Screen>
        <Title>Access paused</Title>
        <Muted>Your school has paused your access. Please speak to your school administrator.</Muted>
        <Button title="Log out" variant="secondary" onPress={signOut} />
      </Screen>
    );
  }

  if (waiting) {
    return (
      <Screen>
        <Title>Your school is checking your account</Title>
        <Muted>Learner marks are confidential, so a school administrator confirms you before real learner data appears.</Muted>
        <View style={{ gap: 12, marginTop: 'auto' }}>
          <Button title="Check again" onPress={refreshMemberships} />
          <Button title="Log out" variant="secondary" onPress={signOut} />
        </View>
      </Screen>
    );
  }

  if (role === 'parent') {
    return <FindChild onChangeRole={() => setRole(null)} />;
  }

  if (!role) {
    return (
      <Screen>
        <Title>Who are you?</Title>
        <Muted>This decides which code you'll enter next.</Muted>
        <RolePicker onPick={pick} />
        <Button title="Log out" variant="secondary" onPress={signOut} />
      </Screen>
    );
  }

  const info = roleInfo(role)!;
  const help = HELP[role];

  return (
    <Screen>
      <Title>{help.title}</Title>
      <Muted>Enter {info.code}.</Muted>

      <TextInput
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={join}
        placeholder={help.placeholder}
        placeholderTextColor="#B7BFB9"
        accessibilityLabel="Code"
        style={styles.code}
      />
      <Text style={styles.where}>{help.where}</Text>

      {error && <ErrorText>{error}</ErrorText>}
      <Button title={role === 'learner' ? 'Join class' : 'Continue'} onPress={join} loading={busy} />

      {role === 'learner' && (
        <Text
          style={styles.change}
          accessibilityRole="button"
          onPress={() => supabase.auth.updateUser({ data: { skip_join: true } }).catch((e) => setError(e.message))}>
          Skip for now, I'll join a class later
        </Text>
      )}
      <Text style={styles.change} onPress={() => pick(null)} accessibilityRole="button">
        Not {info.title.replace("I'm ", '').replace(/^a /, 'a ')}? Change
      </Text>
      <Button title="Log out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: {
    minHeight: 72,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 18,
    backgroundColor: colors.card,
    textAlign: 'center',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.text,
    fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }),
    marginTop: 8,
  },
  where: { fontSize: 13.5, color: colors.textMuted, textAlign: 'center', lineHeight: 19 },
  change: { fontSize: 14, fontWeight: '700', color: colors.primary, textAlign: 'center', paddingVertical: 12 },
});

/** Parents: no code needed. We look for their child by cellphone number. */
function FindChild({ onChangeRole }: { onChangeRole: () => void }) {
  const { session, refreshFamily, signOut } = useAuth();
  const [phone, setPhone] = useState<string>(session?.user.user_metadata?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [useCode, setUseCode] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function check(newPhone?: string) {
    setBusy(true);
    setError(null);
    try {
      const r = newPhone ? await setMyPhone(newPhone) : await findMyChildren();
      setChecked(true);
      if (r.linked || r.pending) await refreshFamily(); // opens the parent screens
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function linkWithCode() {
    setBusy(true);
    setError(null);
    try {
      await redeemCode(code, 'parent');
      await refreshFamily();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Finding your child</Title>
      <Muted>We look for your child using your cellphone number. You don't need a code.</Muted>
      <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="082 000 0000" placeholderTextColor="#B7BFB9" accessibilityLabel="Cellphone number" style={styles.code} />
      <Button title="Find my child" onPress={() => check(phone)} loading={busy} />
      {checked && !busy && !error && (
        <Text style={styles.where}>
          No child found for this number yet. Ask your child to open their app and add your number under Me → My parent's number. Then tap Find my child again.
        </Text>
      )}
      {error && <ErrorText>{error}</ErrorText>}

      {useCode ? (
        <>
          <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="K7QM-4PXR" placeholderTextColor="#B7BFB9" accessibilityLabel="Parent code" style={styles.code} />
          <Button title="Link with code" variant="secondary" onPress={linkWithCode} loading={busy} />
        </>
      ) : (
        <Text style={styles.change} onPress={() => setUseCode(true)} accessibilityRole="button">
          Have a parent code from your child? Use it instead
        </Text>
      )}
      <Text style={styles.change} onPress={() => supabase.auth.updateUser({ data: { role: null } }).then(onChangeRole)} accessibilityRole="button">
        Not a parent? Change
      </Text>
      <Button title="Log out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
