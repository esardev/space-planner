// Fails if anything private or secret-looking is committed: tokens, keys, server addresses,
// internal paths or personal e-mail. Runs in CI and before every release.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !/\.(png|jpe?g|gif|mp4|webm|glb|woff2?)$/i.test(f) && f !== 'package-lock.json');

const rules = [
  [/gh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/github_pat_[A-Za-z0-9_]{40,}/, 'GitHub token'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS key'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'IP address'],
  [/(?:\/srv\/|\/root\/|\/etc\/formion|\/home\/claudeweb)/, 'internal path'],
  [/[A-Za-z0-9._%+-]+@(?:gmail|outlook|yahoo|hotmail)\.com/i, 'personal e-mail'],
];
const allowIp = /^(?:127\.0\.0\.1|0\.0\.0\.0)$/;

let bad = 0;
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  text.split('\n').forEach((line, i) => {
    for (const [re, what] of rules) {
      const m = line.match(re);
      if (!m) continue;
      if (what === 'IP address' && (allowIp.test(m[0]) || /\d+\.\d+\.\d+\.\d+/.test(m[0]) === false))
        continue;
      if (what === 'IP address' && /version|"\^|node_modules|@\d/.test(line)) continue;
      if (what === 'personal e-mail' && /stanisic\.dev@gmail\.com/.test(m[0])) continue;
      console.error(`${f}:${i + 1}: ${what}`);
      bad++;
    }
  });
}
if (bad) {
  console.error(`\n${bad} private item(s) found`);
  process.exit(1);
}
console.log(`check-private: ${files.length} files clean`);
