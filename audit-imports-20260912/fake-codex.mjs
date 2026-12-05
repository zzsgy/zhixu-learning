import fs from 'node:fs';
if (process.argv[2] === 'login') {
  process.stdout.write('Logged in to ChatGPT\n');
  process.exit(0);
}
for await (const ignored of process.stdin) void ignored;
fs.appendFileSync(process.env.ZHIXU_AUDIT_ATTEMPT_LOG, 'attempt\n');
process.stderr.write("You've hit your usage limit. Try again later.\n");
process.exit(1);
