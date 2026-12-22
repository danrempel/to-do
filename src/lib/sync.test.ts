import { describe, expect, it } from 'vitest';
import { normalizeSyncConfig, sameSyncConfig } from './sync';

const cfg = (url: string, anonKey: string) => ({ url, anonKey });

describe('sync config comparison (so saving unchanged details does not sign you out)', () => {
  it('treats identical details as the same', () => {
    expect(sameSyncConfig(cfg('https://a.supabase.co', 'sb_publishable_x'), cfg('https://a.supabase.co', 'sb_publishable_x'))).toBe(true);
  });

  it('ignores surrounding spaces and trailing slashes', () => {
    expect(sameSyncConfig(cfg(' https://a.supabase.co/ ', ' sb_publishable_x '), cfg('https://a.supabase.co', 'sb_publishable_x'))).toBe(true);
  });

  it('detects a different project or key', () => {
    expect(sameSyncConfig(cfg('https://a.supabase.co', 'k'), cfg('https://b.supabase.co', 'k'))).toBe(false);
    expect(sameSyncConfig(cfg('https://a.supabase.co', 'k1'), cfg('https://a.supabase.co', 'k2'))).toBe(false);
  });

  it('handles "no config" on either side', () => {
    expect(sameSyncConfig(null, null)).toBe(true);
    expect(sameSyncConfig(cfg('https://a.supabase.co', 'k'), null)).toBe(false);
    expect(sameSyncConfig(null, cfg('https://a.supabase.co', 'k'))).toBe(false);
  });

  it('normalizes what gets stored', () => {
    expect(normalizeSyncConfig(cfg(' https://a.supabase.co// ', ' k '))).toEqual(cfg('https://a.supabase.co', 'k'));
  });
});
