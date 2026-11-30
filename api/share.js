import { readFile } from 'node:fs/promises';
import { firebaseConfig } from '../public/firebase-config.js';

const template = readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const escapeAttribute = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

// Return real HTML metadata: link preview crawlers do not run the app's JS.
export default async function share(request, response) {
  let html = await template;
  let personalized = false;
  const url = new URL(request.url, 'https://merrychristmas-psi.vercel.app');
  const id = url.searchParams.get('tree');
  if (id && /^[a-zA-Z0-9_-]{1,128}$/.test(id) && !url.searchParams.has('demo')) {
    try {
      // Public document read uses the same Firestore rules as the website.
      // No service account or private credentials are needed.
      const result = await fetch(
        `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/trees/${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (result.ok) {
        const { fields } = await result.json();
        const name = fields?.name?.stringValue;
        if (typeof name === 'string' && name.trim() && !fields?.deleting) {
          const title = escapeAttribute(name.trim().slice(0, 80) + '의 크리스마스 트리를 꾸며주세요!');
          html = html
            .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${title}">`)
            .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${title}">`)
            .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
          personalized = true;
        }
      }
    } catch {
      // An unavailable/deleted tree must not prevent the app from loading.
    }
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', personalized ? 'public, max-age=0, s-maxage=60' : 'no-store');
  response.statusCode = 200;
  response.end(html);
}
