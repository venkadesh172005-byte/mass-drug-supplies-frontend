import db from './db';

export interface ShortcutBinding {
  id: string;
  label: string;
  category: 'Navigation' | 'Actions';
  route?: string;
  keys: string; // e.g., "Alt+1", "Ctrl+S", "Escape"
}

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  { id: 'nav_dashboard', label: 'Dashboard', category: 'Navigation', route: '/', keys: 'Alt+1' },
  { id: 'nav_sales', label: 'New Sale', category: 'Navigation', route: '/sales', keys: 'Alt+2' },
  { id: 'nav_purchases', label: 'New Purchase', category: 'Navigation', route: '/purchases', keys: 'Alt+3' },
  { id: 'nav_customers', label: 'Customer Master', category: 'Navigation', route: '/customers', keys: 'Alt+4' },
  { id: 'nav_suppliers', label: 'Supplier Master', category: 'Navigation', route: '/suppliers', keys: 'Alt+5' },
  { id: 'nav_inventory', label: 'Inventory & Medicines', category: 'Navigation', route: '/inventory', keys: 'Alt+6' },
  { id: 'nav_masters', label: 'Central Masters', category: 'Navigation', route: '/masters', keys: 'Alt+7' },
  { id: 'nav_reports', label: 'Reports', category: 'Navigation', route: '/reports', keys: 'Alt+8' },
  { id: 'nav_settings', label: 'Settings', category: 'Navigation', route: '/settings', keys: 'Alt+9' },
  { id: 'act_save', label: 'Save Active Form', category: 'Actions', keys: 'Ctrl+S' },
  { id: 'act_search', label: 'Focus Search', category: 'Actions', keys: 'Ctrl+F' },
  { id: 'act_print', label: 'Print Document', category: 'Actions', keys: 'Ctrl+P' },
  { id: 'act_new', label: 'New Record (Click Primary Add)', category: 'Actions', keys: 'Alt+N' },
  { id: 'act_clear', label: 'Clear / Reset Form', category: 'Actions', keys: 'Ctrl+Shift+C' },
  { id: 'act_help', label: 'Keyboard Shortcut Help', category: 'Actions', keys: 'Shift+/' },
  { id: 'bill_customer', label: 'Billing: Select Customer', category: 'Actions', keys: 'F6' },
  { id: 'bill_product', label: 'Billing: Search Medicine / Batch', category: 'Actions', keys: 'F7' },
  { id: 'bill_add', label: 'Billing: Add Item to Invoice', category: 'Actions', keys: 'Alt+A' },
  { id: 'bill_paid', label: 'Billing: Focus Amount Received', category: 'Actions', keys: 'F8' },
  { id: 'bill_save', label: 'Billing: Save Invoice', category: 'Actions', keys: 'F9' },
  { id: 'bill_clear', label: 'Billing: Clear Current Cart', category: 'Actions', keys: 'Alt+R' },
];

const SHORTCUTS_KEY = 'medledger.shortcuts-v1';

function mergeWithDefaults(saved: ShortcutBinding[]): ShortcutBinding[] {
  const byId = new Map(saved.map((s) => [s.id, s]));
  for (const def of DEFAULT_SHORTCUTS) {
    if (!byId.has(def.id)) byId.set(def.id, { ...def });
  }
  return Array.from(byId.values());
}

export function getSavedShortcuts(): ShortcutBinding[] {
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShortcutBinding[];
      if (Array.isArray(parsed) && parsed.length > 0) return mergeWithDefaults(parsed);
    }
  } catch {
    // ignore
  }
  return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
}

export async function saveShortcuts(bindings: ShortcutBinding[]) {
  localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(bindings));
  await db.appSettings.put({
    key: 'keyboard_shortcuts',
    value: JSON.stringify(bindings),
    updated_at: new Date().toISOString(),
  });
}

export async function loadShortcutsFromDb(): Promise<ShortcutBinding[]> {
  try {
    const row = await db.appSettings.get('keyboard_shortcuts');
    if (row?.value) {
      const parsed = JSON.parse(row.value) as ShortcutBinding[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged = mergeWithDefaults(parsed);
        localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(merged));
        return merged;
      }
    }
  } catch {
    // ignore
  }
  return getSavedShortcuts();
}

export function formatKeyCombo(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  const key = event.key;
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(key)) return '';
  const normalized = key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalized);
  return parts.join('+');
}
