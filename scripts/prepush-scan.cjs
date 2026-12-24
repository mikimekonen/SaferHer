// Inspect the proposed Git file set without printing secret values.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\0').filter(Boolean);
const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['aws-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['credential-url', /(?:postgres(?:ql)?|redis|mongodb(?:\+srv)?):\/\/[^\s/:]+:[^\s@/]+@/i],
  ['secret-assignment', /(?:JWT_[A-Z_]*SECRET|(?:API|PRIVATE|ENCRYPTION|SESSION|STORAGE|SMS|PAYMENT)[A-Z_]*(?:KEY|SECRET|TOKEN)|PASSWORD)\s*[:=]\s*['"]?([^\s'"#,;]{12,})/i],
  ['email-review', /\b[A-Z0-9._%+-]+@(?!(?:example\.(?:com|org|net)|safeher\.local|users\.noreply\.github\.com)\b)[A-Z0-9.-]+\.[A-Z]{2,}\b/i],
];
let findings = 0;
for (const path of paths) {
  if (!fs.existsSync(path) || !fs.statSync(path).isFile()) continue;
  if (/(^|\/)(?:\.env(?:\..*)?|[^/]*\.(?:pem|key|p12|pfx|sql|dump|bak|sqlite|db))$/i.test(path) && !/\.example$/i.test(path)) {
    console.log(JSON.stringify({ path, category: 'sensitive-filename' })); findings++;
  }
  const data = fs.readFileSync(path);
  if (data.includes(0) || data.length > 5 * 1024 * 1024) continue;
  for (const [index, line] of data.toString('utf8').split(/\r?\n/).entries()) {
    for (const [category, pattern] of patterns) {
      if (pattern.test(line)) {
        console.log(JSON.stringify({ path, line: index + 1, category })); findings++;
      }
    }
  }
}
console.log(JSON.stringify({ files: paths.length, findings, note: 'Review findings manually; this heuristic does not certify absence of secrets.' }));
