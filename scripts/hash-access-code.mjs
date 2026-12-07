import crypto from 'node:crypto';

const HASH_PEPPER = 'kaelnichijou-v1-vault';
const rawCode = process.argv.slice(2).join(' ').trim();

if (!rawCode) {
  console.error('Pemakaian: node scripts/hash-access-code.mjs "<kode-akses-kamu>"');
  process.exit(1);
}

const hash = crypto
  .createHash('sha256')
  .update(`${HASH_PEPPER}:${rawCode}`, 'utf8')
  .digest('hex');

console.log(`VITE_ACCESS_CODE_HASH=${hash}`);
