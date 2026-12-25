// Translation key of a label kept in a module-level table, where t() is not
// available yet: the component translates it with t(uiKey(label), label)
export const uiKey = (label: string): string =>
  `ui_${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48)}`;
