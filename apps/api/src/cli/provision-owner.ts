import 'reflect-metadata';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { Database } from '../db/database';
import { AccountsRepository } from '../repositories/accounts.repository';
import { AccountService } from '../services/account.service';
import { ownerInput } from '../validators/auth.input';
import { parse } from '../validators/common';

async function provision() {
  if (!stdin.isTTY) throw new Error('Run this command in an interactive terminal.');
  let masked = false;
  const output = new Writable({
    write(chunk, _encoding, next) {
      if (!masked) stdout.write(chunk);
      next();
    },
  });
  const prompt = createInterface({ input: stdin, output, terminal: true });
  const cancel = new AbortController();
  prompt.on('SIGINT', () => cancel.abort());
  const question = (label: string) => prompt.question(label, { signal: cancel.signal });

  let fields: ReturnType<typeof ownerInput.parse>;
  try {
    const name = await question('Owner name: ');
    const email = (await question('Owner email: ')).trim();
    stdout.write('Password (at least 10 characters): ');
    masked = true;
    const password = await question('');
    fields = parse(ownerInput, { name, email, password });
  } finally {
    prompt.close();
    if (masked) stdout.write('\n');
  }

  const db = new Database();
  try {
    await new AccountService(new AccountsRepository(db)).provisionOwner(fields);
    console.log('Owner account created. Sign in to create your workspace.');
  } finally {
    await db.$disconnect();
  }
}

void provision().catch(error => {
  console.error(error instanceof Error ? error.message : 'Owner setup failed.');
  process.exitCode = 1;
});
