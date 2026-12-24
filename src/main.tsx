import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
// the sprite moves for "All done" (Celebration.tsx, JrpgMoves.tsx)
import './celebrations.css';
// styled themes (THEMES in lib/theme.ts): the shared window layout, then each theme's own look
import './themes/windows.css';
import './themes/retro.css';
import './themes/steel.css';
import './themes/parchment.css';
import './themes/epoch.css';
import './themes/terra.css';
import './themes/lionheart.css';
import { applyTheme } from './lib/theme';
import { startShareReceiver } from './lib/share';
import { startNotificationActions } from './lib/notifyActions';
import { SharedListPage } from './components/SharedListPage';

// a share link (sharedList.ts) opens a read-only page that needs no vault and stores nothing
const sharedPage = location.pathname === '/shared';

applyTheme();
if (!sharedPage) {
  // opened by sharing to the app: collect the shared item before anything else (it waits for unlock)
  startShareReceiver();
  // a reminder's Done or Snooze button may have opened the app
  startNotificationActions();
}

// Ask the browser not to evict our local database under storage pressure.
if (!sharedPage) void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {sharedPage ? <SharedListPage /> : <App />}
  </StrictMode>,
);
