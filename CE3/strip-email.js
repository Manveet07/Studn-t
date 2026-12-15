// One-off cleanup: remove frontend pieces that belonged to the mail flow.
const fs = require('fs');

const ROOT = 'Studn-t-main';

function edit(rel, transform) {
  const file = `${ROOT}/${rel}`;
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after === before) throw new Error(`No change applied to ${rel}`);
  fs.writeFileSync(file, after);
  console.log(`updated ${rel}`);
}

function removeBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start === -1) throw new Error(`start marker not found: ${startMarker.slice(0, 40)}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end === -1) throw new Error(`end marker not found: ${endMarker.slice(0, 40)}`);
  return source.slice(0, start) + source.slice(end);
}

// api.js — drop the verification / password-reset endpoints.
edit('frontend/js/api.js', (s) => removeBetween(
  s,
  '    // Email ownership:',
  '    // Notifications (stored in MongoDB)'
));

// login.js — drop the "email confirmed / reset done" banner.
edit('frontend/js/pages/login.js', (s) => {
  let out = removeBetween(s, '// EMAIL CONFIRMATION NOTICE', 'function init() {');
  // remove the stray divider left above the removed section
  out = out.replace(
    /\/\/ ═+\n\/\/ ═+\n\nfunction init\(\) \{/,
    'function init() {'
  );
  out = out.replace('  showVerifyNotice();\n', '');
  return out;
});

// login.html — no password-reset link without mail.
edit('frontend/login.html', (s) => s.replace(
  /\n\s*<a href="forgot-password\.html"[^>]*>Forgot password\?<\/a>/,
  ''
));

// signup.js — no "we mailed you" note on the success step.
edit('frontend/js/pages/signup.js', (s) => {
  let out = removeBetween(s, '// ── Email confirmation note ──', '\nfunction init() {');
  out = out.replace('      showVerificationNote();\n', '');
  return out;
});

// dashboard.js — drop the resend-confirmation strip and its mount call.
edit('frontend/js/pages/dashboard.js', (s) => {
  let out = removeBetween(s, '// ── Email confirmation strip ──', '// ── Duplicate doubt detection ──');
  out = out.replace('  initEmailVerificationNotice();\n', '');
  return out;
});

// CSS for the removed strip.
function dropCssBlock(rel, startMarker) {
  edit(rel, (s) => {
    const start = s.indexOf(startMarker);
    if (start === -1) throw new Error(`css marker not found in ${rel}`);
    const nextSection = s.indexOf('\n/* ', start + startMarker.length);
    const end = nextSection === -1 ? s.length : nextSection + 1;
    return s.slice(0, start) + s.slice(end);
  });
}

dropCssBlock('frontend/css/pages/dashboard-v3.css', '/* ── Email confirmation strip');
dropCssBlock('frontend/css/pages/doubt-management.css', '/* ── Live email banner ── */');

// .env.example — drop the mail configuration section.
edit('backend/.env.example', (s) => removeBetween(
  s,
  '# ── Email',
  '# ── Doubt expiry'
).replace(
  '# Public origin of this API, used inside verification emails (defaults to localhost).',
  '# Public origin of this API, used to build absolute media URLs (defaults to localhost).'
));

// backend/.env — remove credentials that no longer have a consumer.
const envPath = `${ROOT}/backend/.env`;
const envLines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
const envKept = envLines.filter((line) => !/^(MAIL_|GMAIL_|SMTP_|RESEND_|EMAIL_VERIFY_|PASSWORD_RESET_|FRONTEND_URL=)/.test(line));
if (envKept.length !== envLines.length) {
  fs.writeFileSync(envPath, envKept.join('\n'));
  console.log(`removed ${envLines.length - envKept.length} mail setting(s) from backend/.env`);
}

console.log('frontend mail UI removed');
