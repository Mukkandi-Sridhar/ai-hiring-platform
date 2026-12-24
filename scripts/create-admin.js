// Creates an admin, or resets the password of an existing one.
// Usage: npm run admin:create -- you@company.com "Your Name"
import { createInterface } from 'node:readline';
import { hashPassword } from '../server/auth.js';
import { createDb } from '../server/db.js';

const [email, name] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!email?.includes('@') || !name) fail('Usage: npm run admin:create -- you@company.com "Your Name"');
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) fail('Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.');

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const password = await new Promise(resolve => {
  prompt.question('Password (12 or more characters): ', resolve);
  prompt._writeToOutput = () => {}; // hide what is typed
});
prompt.close();
console.log();
if (password.length < 12) fail('That password is too short.');

const db = createDb({ url: SUPABASE_URL, secretKey: SUPABASE_SECRET_KEY });
await db('admin_save', { email, name, passwordHash: await hashPassword(password) });
console.log(`${email} can now sign in at /admin.`);
