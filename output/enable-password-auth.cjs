const path = require('node:path');
const auth = require(path.join(process.env.APPDATA, 'npm/node_modules/firebase-tools/lib/auth.js'));
(async () => {
  const account = auth.getGlobalDefaultAccount();
  if (!account) throw new Error('Firebase CLI login required');
  const token = await auth.getAccessToken(account.tokens.refresh_token, ['https://www.googleapis.com/auth/cloud-platform']);
  const response = await fetch('https://identitytoolkit.googleapis.com/admin/v2/projects/x-mas-tree-4557e/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ signIn: { email: { enabled: true, passwordRequired: true } } }),
  });
  if (!response.ok) throw new Error('Auth configuration failed: HTTP ' + response.status);
  const config = await response.json();
  console.log(JSON.stringify({ emailPassword: config.signIn.email, anonymousEnabled: config.signIn.anonymous?.enabled }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
