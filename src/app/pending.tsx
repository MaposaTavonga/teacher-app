import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { redeemCode } from '@/lib/family';

/**
 * Shown to signed-in users with no role yet. One code box for everyone:
 * a school invite code (teachers), a class code (learners) or a parent code.
 */
export default function Pending() {
  const { memberships, refreshMemberships, refreshFamily, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const waiting = memberships.some((m) => m.status === 'pending');
  const suspended = memberships.length > 0 && memberships.every((m) => m.status === 'suspended');

  async function join() {
    if (!code.trim()) {
      setError('Enter your code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await redeemCode(code);
      if (result.kind === 'school') await refreshMemberships();
      else await refreshFamily(); // opens the learner / parent home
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
        <Muted>
          Learner marks are confidential, so a school administrator confirms you before real learner data appears.
        </Muted>
        <View style={{ gap: 12, marginTop: 'auto' }}>
          <Button title="Check again" onPress={refreshMemberships} />
          <Button title="Log out" variant="secondary" onPress={signOut} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Enter your code</Title>
      <Muted>
        Learners: the class code from your teacher.{'\n'}Parents: the parent code from your child.{'\n'}Teachers: the invite code from your school.
      </Muted>
      <Field label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. K7QM4P" />
      {error && <ErrorText>{error}</ErrorText>}
      <Button title="Continue" onPress={join} loading={busy} />
      <Button title="Log out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
