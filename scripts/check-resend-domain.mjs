/**
 * scripts/check-resend-domain.mjs — consulta el estado del dominio en Resend.
 *
 * Uso: node scripts/check-resend-domain.mjs
 * Lee RESEND_API_KEY y RESEND_FROM_EMAIL de .env.local (o del entorno).
 * No imprime la API key.
 */
import { readFileSync } from 'node:fs';

function loadEnvLocal() {
  let raw = '';
  try {
    raw = readFileSync('.env.local', 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (process.env[key]) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvLocal();

const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
const from = (process.env.RESEND_FROM_EMAIL ?? '').trim();

if (!apiKey) {
  console.error('Falta RESEND_API_KEY');
  process.exit(1);
}

console.log('Remitente configurado (RESEND_FROM_EMAIL):', from || '(vacío → usa onboarding@resend.dev)');
const fromDomain = (from.match(/@([^\s>]+)/)?.[1] ?? '').toLowerCase();
console.log('Dominio del remitente:', fromDomain || '(ninguno)');

const response = await fetch('https://api.resend.com/domains', {
  headers: { Authorization: `Bearer ${apiKey}` },
});

if (!response.ok) {
  console.error('Resend respondió', response.status, (await response.text()).slice(0, 300));
  process.exit(1);
}

const body = await response.json();
const domains = Array.isArray(body?.data) ? body.data : [];

if (domains.length === 0) {
  console.log('\nNo hay dominios en la cuenta de Resend.');
  process.exit(0);
}

console.log('\nDominios de la cuenta:');
for (const domain of domains) {
  console.log(
    `- ${domain.name} · status=${domain.status} · region=${domain.region ?? 'n/a'} · id=${domain.id}`,
  );
}

if (fromDomain) {
  const match = domains.find((d) => String(d.name).toLowerCase() === fromDomain);
  if (!match) {
    console.log(`\n⚠️  ${fromDomain} NO está en la cuenta de Resend.`);
  } else if (match.status === 'verified') {
    console.log(`\n✅ ${fromDomain} está verificado.`);
  } else {
    console.log(`\n⚠️  ${fromDomain} existe pero su estado es "${match.status}".`);
  }
}
