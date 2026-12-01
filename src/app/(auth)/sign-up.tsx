import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { colors } from '@/constants/colors';

import { Button, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { roleInfo } from '@/components/role-picker';
import type { JoinRole } from '@/lib/family';
import { supabase } from '@/lib/supabase';

export default function SignUp() {
  const params = useLocalSearchParams<{ role?: JoinRole }>();
  const role = roleInfo(params.role);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signUp() {
    if (!fullName.trim() || !email.trim()) {
      setError('Enter your full name and email.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    // full_name and phone are saved to your profile by a database trigger.
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName.trim(), phone: phone.trim() || null, role: role?.role ?? null } },
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (!data.session) {
      setNotice('Check your email to confirm your account, then log in.');
    }
    // With a session, the root layout moves to the school-code screen.
  }

  return (
    <Screen>
      <Title>Create your account</Title>
      {role ? (
        <Muted>
          {role.title}.{' '}
          <Text style={{ color: colors.primary, fontWeight: '700' }} onPress={() => router.replace('/')}>
            Change
          </Text>
          {'\n'}Next, you'll enter {role.code}.
        </Muted>
      ) : (
        <Muted>Next, you'll enter the code from your school, teacher or child.</Muted>
      )}
      <Field label="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" placeholder={role?.role === 'learner' ? 'Your first name and surname' : 'e.g. Nomsa Khumalo'} />
      <Field label="Email address" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder={role?.role === 'teacher' ? 'you@school.co.za' : 'you@example.com'} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="At least 8 characters" />
      <Field label={role?.role === 'parent' ? 'Cellphone number (helps the school confirm you)' : 'Phone number (optional)'} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="e.g. 082 000 0000" />
      {error && <ErrorText>{error}</ErrorText>}
      {notice && <Muted>{notice}</Muted>}
      <Button title="Create account" onPress={signUp} loading={busy} />
      <Muted>
        Already registered? <Link href="/sign-in">Log in</Link>
      </Muted>
    </Screen>
  );
}
