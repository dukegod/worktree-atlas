import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildPickerCommands, pickDirectory, PickerError } from '../src/picker.mjs';

function tempDir() {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-picker-')));
}

function commandError(code, { stderr = '', stdout = '' } = {}) {
  return Object.assign(new Error(`Command failed with exit code ${code}`), {
    code,
    stderr,
    stdout,
  });
}

test('macOS picker script passes initial directory as argv without shell interpolation', () => {
  const commands = buildPickerCommands('darwin', '/tmp/a "quoted" dir');
  assert.equal(commands.length, 1);
  const [first] = commands;
  assert.equal(first.command, 'osascript');
  assert.deepEqual(first.args.slice(-2), ['--', '/tmp/a "quoted" dir']);
  assert.ok(first.args.some((arg) => arg.includes('choose folder')));
});

test('Linux picker tries zenity then kdialog with directory selection flags', () => {
  const commands = buildPickerCommands('linux', '/tmp/code');
  assert.deepEqual(
    commands.map((item) => item.command),
    ['zenity', 'kdialog'],
  );
  assert.ok(commands[0].args.includes('--directory'));
  assert.ok(commands[0].args.includes('--filename=/tmp/code/'));
  assert.deepEqual(commands[1].args.slice(0, 2), ['--getexistingdirectory', '/tmp/code']);
});

test('Windows picker uses FolderBrowserDialog and escapes single quotes', () => {
  const commands = buildPickerCommands('win32', "C:\\Users\\o'neil\\code");
  assert.equal(commands[0].command, 'powershell.exe');
  const script = commands[0].args.at(-1);
  assert.match(script, /FolderBrowserDialog/);
  assert.ok(script.includes("$dialog.SelectedPath = 'C:\\Users\\o''neil\\code';"));
});

test('pickDirectory returns the chosen directory normalized', async () => {
  const dir = tempDir();
  try {
    let called = null;
    const result = await pickDirectory({
      platform: 'darwin',
      initialDir: dir,
      run: async (command, args) => {
        called = { command, args };
        return { stdout: `${dir}/\n`, stderr: '' };
      },
    });
    assert.equal(called.command, 'osascript');
    assert.deepEqual(result, { canceled: false, path: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pickDirectory returns the chosen Linux directory and falls back to kdialog', async () => {
  const dir = tempDir();
  try {
    const calls = [];
    const result = await pickDirectory({
      platform: 'linux',
      env: { DISPLAY: ':0' },
      run: async (command, args) => {
        calls.push(command);
        if (command === 'zenity') throw commandError('ENOENT');
        assert.equal(command, 'kdialog');
        assert.equal(args[0], '--getexistingdirectory');
        return { stdout: dir, stderr: '' };
      },
    });
    assert.deepEqual(calls, ['zenity', 'kdialog']);
    assert.deepEqual(result, { canceled: false, path: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pickDirectory treats dialog cancellation as a normal result', async () => {
  const macCancel = await pickDirectory({
    platform: 'darwin',
    run: async () => {
      throw commandError(1, { stderr: 'execution error: User canceled. (-128)' });
    },
  });
  assert.deepEqual(macCancel, { canceled: true, path: null });

  const linuxCancel = await pickDirectory({
    platform: 'linux',
    env: { DISPLAY: ':0' },
    run: async () => {
      throw commandError(1, { stderr: 'something failed' });
    },
  });
  assert.deepEqual(linuxCancel, { canceled: true, path: null });
});

test('pickDirectory ignores a non-directory initial path and reports missing picker binaries', async () => {
  let seenArgs = null;
  const result = await pickDirectory({
    platform: 'darwin',
    initialDir: '/definitely/not/a/real/directory',
    run: async (command, args) => {
      seenArgs = args;
      return { stdout: '', stderr: '' };
    },
  });
  assert.deepEqual(result, { canceled: true, path: null });
  assert.equal(seenArgs.at(-1), '');

  await assert.rejects(
    () =>
      pickDirectory({
        platform: 'linux',
        env: { DISPLAY: ':0' },
        run: async () => {
          throw commandError('ENOENT');
        },
      }),
    (error) => error instanceof PickerError && /zenity 或 kdialog/.test(error.message),
  );
});

test('pickDirectory fails clearly when Linux has no graphical desktop', async () => {
  await assert.rejects(
    () => pickDirectory({ platform: 'linux', env: {}, run: async () => ({ stdout: '' }) }),
    (error) => error instanceof PickerError && /图形桌面/.test(error.message),
  );
});
