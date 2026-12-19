import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  loadAccount,
  LOGIN_MAX_LENGTH,
  LOGIN_MIN_LENGTH,
  normalizeLogin,
  PASSWORD_MIN_LENGTH,
  validateLogin,
  validatePassword,
} from '@/store/account';
import { useApp } from '@/store/AppContext';

type Mode = 'signIn' | 'signUp';

const MODES: { value: Mode; label: string }[] = [
  { value: 'signIn', label: 'Вход' },
  { value: 'signUp', label: 'Регистрация' },
];

export default function AuthScreen() {
  const theme = useTheme();
  const { profile, isAuthed, signIn, register, resetAccount } = useApp();
  const pathname = usePathname();

  const [mode, setMode] = useState<Mode>('signIn');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Сохранённый на устройстве логин: сравниваем с введённым, но сами его не показываем. */
  const [registeredLogin, setRegisteredLogin] = useState<string | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);

  /** Печатаем предупреждение только когда введённый логин реально уже зарегистрирован. */
  const loginTaken = Boolean(login) && normalizeLogin(login) === registeredLogin;

  useEffect(() => {
    let cancelled = false;
    void loadAccount().then((account) => {
      if (!cancelled) setRegisteredLogin(account?.login ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Смена guard сама уводит с этого экрана; явный переход — подстраховка на случай,
  // если роутер не перенаправит сам.
  useEffect(() => {
    if (isAuthed && pathname === '/auth') {
      router.replace(profile ? '/(tabs)' : '/onboarding');
    }
  }, [isAuthed, pathname, profile]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setResetConfirm(false);
  };

  const submit = async () => {
    if (busy) return;

    const loginError = validateLogin(login);
    if (loginError) {
      setError(loginError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setBusy(true);
    setError(null);
    const result =
      mode === 'signIn' ? await signIn(login, password) : await register(login, password);
    setBusy(false);

    if (!result.ok) setError(result.error);
  };

  const reset = async () => {
    if (!resetConfirm) {
      setResetConfirm(true);
      return;
    }
    setResetConfirm(false);
    setBusy(true);
    await resetAccount();
    setBusy(false);
    setRegisteredLogin(null);
    setLogin('');
    setPassword('');
    setError(null);
    setMode('signUp');
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            bounces={false}>
            <View style={styles.hero}>
              <ThemedText type="subtitle" style={styles.emoji}>
                🎲
              </ThemedText>
              <ThemedText type="subtitle" style={styles.title}>
                {mode === 'signIn' ? 'С возвращением' : 'Заведи аккаунт'}
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.subtitle}>
                {mode === 'signIn'
                  ? 'Войди по логину и паролю — приключения ждут'
                  : 'Придумай логин и пароль, чтобы прогресс не пропал'}
              </ThemedText>
            </View>

            <View style={styles.tabs}>
              {MODES.map((item) => {
                const active = item.value === mode;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => switchMode(item.value)}
                    style={({ pressed }) => [
                      styles.tab,
                      { backgroundColor: active ? theme.primary : theme.backgroundSelected },
                      pressed && styles.pressed,
                    ]}>
                    <ThemedText
                      type="smallBold"
                      style={{ color: active ? '#ffffff' : theme.textSecondary }}>
                      {item.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <ThemedView type="backgroundElement" style={styles.section}>
              <ThemedText type="smallBold">Логин</ThemedText>
              <TextInput
                value={login}
                onChangeText={setLogin}
                placeholder="Например, adventure_fan"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { backgroundColor: theme.background, color: theme.text },
                ]}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                maxLength={LOGIN_MAX_LENGTH}
                returnKeyType="next"
              />
              {loginTaken && (
                <ThemedText type="small" themeColor="warning">
                  Этот пользователь уже зарегистрирован
                </ThemedText>
              )}
            </ThemedView>

            <ThemedView type="backgroundElement" style={styles.section}>
              <ThemedText type="smallBold">Пароль</ThemedText>
              <View style={styles.passwordRow}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Минимум 6 символов"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    styles.passwordInput,
                    { backgroundColor: theme.background, color: theme.text },
                  ]}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={mode === 'signIn' ? 'password' : 'new-password'}
                  textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
                  maxLength={72}
                  returnKeyType="done"
                  onSubmitEditing={submit}
                />
                <Pressable
                  onPress={() => setShowPassword((value) => !value)}
                  style={({ pressed }) => [
                    styles.reveal,
                    { backgroundColor: theme.backgroundSelected },
                    pressed && styles.pressed,
                  ]}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {showPassword ? 'Скрыть' : 'Показать'}
                  </ThemedText>
                </Pressable>
              </View>
            </ThemedView>

            {error && (
              <ThemedText type="small" style={[styles.error, { color: theme.danger }]}>
                {error}
              </ThemedText>
            )}

            <Pressable
              onPress={submit}
              disabled={busy}
              style={({ pressed }) => [
                styles.cta,
                { backgroundColor: theme.accent },
                busy && styles.ctaDisabled,
                pressed && styles.ctaPressed,
              ]}>
              <ThemedText style={styles.ctaLabel}>
                {busy ? 'Подождите…' : mode === 'signIn' ? 'Войти' : 'Создать аккаунт'}
              </ThemedText>
            </Pressable>

            <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
              {`Логин: ${LOGIN_MIN_LENGTH}–${LOGIN_MAX_LENGTH} символов, латиница, цифры и . _ -. Пароль: от ${PASSWORD_MIN_LENGTH} символов. Аккаунт и прогресс синхронизируются через Supabase.`}
            </ThemedText>

            {registeredLogin && (
              <Pressable
                onPress={reset}
                disabled={busy}
                style={({ pressed }) => [
                  styles.reset,
                  busy && styles.ctaDisabled,
                  pressed && styles.ctaPressed,
                ]}>
                <ThemedText type="small" style={{ color: theme.danger, textAlign: 'center' }}>
                  {resetConfirm
                    ? 'Точно сбросить? Нажми ещё раз'
                    : 'Не помнишь пароль? Сбросить аккаунт'}
                </ThemedText>
              </Pressable>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
  },
  emoji: {
    fontSize: 56,
    lineHeight: 64,
  },
  title: {
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
  },
  tabs: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two + Spacing.one,
    borderRadius: Spacing.three,
  },
  section: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.four,
  },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
    fontWeight: 500,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  passwordInput: {
    flex: 1,
    minWidth: 0,
  },
  reveal: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderRadius: Spacing.three,
  },
  error: {
    marginTop: -Spacing.two,
  },
  reset: {
    alignItems: 'center',
    paddingVertical: Spacing.two,
  },
  cta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.five,
    marginTop: Spacing.two,
  },
  ctaDisabled: {
    opacity: 0.5,
  },
  ctaPressed: {
    opacity: 0.85,
  },
  ctaLabel: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 700,
  },
  hint: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
