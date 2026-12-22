import { describe, expect, it } from 'vitest';
import { APP_VERSION, APP_BUILT, versionText } from './version';
import pkg from '../../package.json';

describe('versionText', () => {
  it('shows the version, short commit and build date', () => {
    expect(versionText('1.0.0', '1b4f150abcdef', '2026-12-21T12:00:00Z', 'en-GB')).toBe('Version 1.0.0 (1b4f150), built 21 Dec 2026');
  });

  it('leaves out a missing commit or an unreadable date', () => {
    expect(versionText('1.0.0', '', '')).toBe('Version 1.0.0');
    expect(versionText('1.0.0', '', 'not a date')).toBe('Version 1.0.0');
  });

  it('takes the version from package.json at build time', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(Number.isNaN(new Date(APP_BUILT).getTime())).toBe(false);
  });
});
