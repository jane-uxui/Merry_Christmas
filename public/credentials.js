// Versioned, stable credential derivation. The public UI never asks for email.
// Duplicate names are supported; the complete name/password pair is unique.
// Do not change this algorithm after accounts have been created.
export async function deriveCredentials(username, password) {
  const name = username.normalize('NFC').trim();
  if (!name || [...name].length > 32) throw new Error('아이디는 1~32자로 입력해 주세요.');
  if ([...password].length < 4 || password.length > 128) throw new Error('비밀번호는 4~128자로 입력해 주세요.');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000,
    salt: encoder.encode(JSON.stringify(['sobok-login-v1', name])),
  }, key, 512));
  const hex = bytes => [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return { email: hex(bits.slice(0, 32)) + '@accounts.sobok.invalid', password: 'Sb1!' + hex(bits.slice(32)) };
}
