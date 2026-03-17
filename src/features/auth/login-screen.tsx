import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';

export function LoginScreen() {
  const { isLoaded, signIn, setActive } = useSignIn();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const canSubmit = useMemo(
    () =>
      Boolean(isLoaded && identifier.trim().length > 0 && password.length > 0 && !isSubmitting),
    [isLoaded, identifier, password, isSubmitting],
  );

  const parseClerkError = (error: unknown): string => {
    const errors = (error as { errors?: Array<{ message?: string }> })?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return errors[0]?.message || 'Unable to sign in. Please try again.';
    }

    return error instanceof Error ? error.message : 'Unable to sign in. Please try again.';
  };

  const onSignIn = async () => {
    if (!isLoaded || !signIn || !setActive || !canSubmit) {
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const normalizedIdentifier = identifier.trim();
      const firstAttempt = await signIn.create({ identifier: normalizedIdentifier, password });

      const secondAttempt =
        firstAttempt.status === 'needs_first_factor'
          ? await signIn.attemptFirstFactor({ strategy: 'password', password })
          : firstAttempt;

      if (secondAttempt?.createdSessionId) {
        await setActive({ session: secondAttempt.createdSessionId });
        return;
      }

      setErrorMessage('Additional verification is required. This flow is not yet configured in v1.');
    } catch (error) {
      const message = parseClerkError(error);
      setErrorMessage(message);
      Alert.alert('Sign in error', message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome to Tecora</Text>
      <Text style={styles.subtitle}>Sign in with your work email to continue</Text>

      <Text style={styles.label}>Email</Text>
      <TextInput
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="technician@yourcompany.com"
        value={identifier}
        onChangeText={setIdentifier}
      />

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        secureTextEntry
        placeholder="••••••••"
        value={password}
        onChangeText={setPassword}
      />

      {!!errorMessage && <Text style={styles.error}>{errorMessage}</Text>}

      <Pressable
        disabled={!canSubmit}
        onPress={onSignIn}
        style={[styles.button, !canSubmit && styles.buttonDisabled]}
      >
        {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign In</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f6f8fb',
    padding: 24,
    justifyContent: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 8,
    color: '#0b1a2f',
  },
  subtitle: {
    color: '#5b6472',
    marginBottom: 24,
    fontSize: 16,
  },
  label: {
    color: '#334155',
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: '#d7deea',
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
  },
  error: {
    color: '#c026d3',
    marginTop: 12,
    fontSize: 14,
  },
  button: {
    marginTop: 24,
    backgroundColor: '#2563eb',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonDisabled: {
    backgroundColor: '#93c5fd',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
});
