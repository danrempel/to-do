// Set at build time by vite.config.ts (`define`): the version in package.json, the commit the
// build came from (empty when git isn't available), and when it was built.
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
declare const __APP_BUILT__: string;

export const APP_VERSION = __APP_VERSION__;
export const APP_COMMIT = __APP_COMMIT__;
export const APP_BUILT = __APP_BUILT__;

/** "Version 1.0.0 (1b4f150), built 21 Dec 2026": enough to tell which deploy a device is running. */
export function versionText(version: string, commit: string, built: string, locale?: string): string {
  let text = `Version ${version}`;
  if (commit) text += ` (${commit.slice(0, 7)})`;
  const date = new Date(built);
  if (built && !Number.isNaN(date.getTime())) {
    text += `, built ${date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  return text;
}
