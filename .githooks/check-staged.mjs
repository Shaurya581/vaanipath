// Key signatures from pre-commit/pre-commit-hooks (see LICENSE.pre-commit).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const markers = [
  ...['RSA ', 'DSA ', 'EC ', 'OPENSSH ', '', 'SSH2 ENCRYPTED ', 'ENCRYPTED '].map(
    (kind) => 'BEGIN ' + kind + 'PRIVATE KEY'
  ),
  'PuTTY-User-Key-' + 'File-2',
  'BEGIN PGP ' + 'PRIVATE KEY BLOCK',
  'BEGIN OpenVPN ' + 'Static key V1',
];
for (const file of readFileSync(0, 'utf8').split('\0').filter(Boolean)) {
  if (
    /(^|\/)(\.env(?:\..*)?|.*(?:serviceAccount|firebase-adminsdk).*\.json)$/i.test(file) &&
    !file.endsWith('.env.example')
  ) {
    console.error('Refusing to commit a local environment or credential file.');
    process.exit(1);
  }
  const check = spawnSync(
    'git',
    [
      '--literal-pathspecs',
      'grep',
      '--cached',
      '--no-textconv',
      '-q',
      '-F',
      ...markers.flatMap((marker) => ['-e', marker]),
      '--',
      file,
    ],
    { stdio: 'ignore' }
  );
  if (check.status !== 1) {
    console.error(
      check.status === 0 ? 'Private key detected in staged changes.' : 'Staged key check failed.'
    );
    process.exit(1);
  }
}
