export type ThemeMode = 'light' | 'dark';

// The app ships the light theme only. A `mode` cookie left over from the old
// theme switch is deliberately not read, so it cannot bring the dark one back.
export const useThemeMode = (): ThemeMode => 'light';
