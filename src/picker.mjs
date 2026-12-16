import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export class PickerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'PickerError';
    this.status = status;
  }
}

async function existingDirectory(dir) {
  if (typeof dir !== 'string' || !dir.trim()) return '';
  const resolved = path.resolve(dir.trim());
  try {
    const stat = await fs.stat(resolved);
    return stat.isDirectory() ? resolved : '';
  } catch {
    return '';
  }
}

export function buildPickerCommands(platform, initialDir = '') {
  if (platform === 'darwin') {
    const script = [
      'on run argv',
      'set startDir to item 1 of argv',
      'if startDir is "" then',
      'return POSIX path of (choose folder with prompt "选择扫描根目录")',
      'else',
      'return POSIX path of (choose folder with prompt "选择扫描根目录" default location (POSIX file startDir))',
      'end if',
      'end run',
    ];
    const args = [];
    for (const line of script) args.push('-e', line);
    args.push('--', initialDir || '');
    return [{ command: 'osascript', args }];
  }
  if (platform === 'win32') {
    const escaped = String(initialDir || '').replace(/'/g, "''");
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms;',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog;',
      '$dialog.Description = "选择扫描根目录";',
      escaped ? `$dialog.SelectedPath = '${escaped}';` : '',
      'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }',
    ]
      .filter(Boolean)
      .join(' ');
    return [{ command: 'powershell.exe', args: ['-NoProfile', '-STA', '-Command', script] }];
  }
  if (platform === 'linux') {
    const zenityArgs = ['--file-selection', '--directory', '--title=选择扫描根目录'];
    if (initialDir) zenityArgs.push(`--filename=${initialDir}${path.sep}`);
    return [
      { command: 'zenity', args: zenityArgs },
      {
        command: 'kdialog',
        args: ['--getexistingdirectory', initialDir || os.homedir(), '--title', '选择扫描根目录'],
      },
    ];
  }
  throw new PickerError(`当前平台（${platform}）暂不支持打开系统文件夹选择器，请手动输入绝对路径`, 501);
}

function isPickerCancel(error) {
  const stderr = String(error?.stderr || '');
  const message = `${stderr} ${error?.message || ''}`;
  return /user cancel/i.test(message) || /\(-128\)/.test(message);
}

export async function pickDirectory({
  platform = process.platform,
  initialDir = '',
  env = process.env,
  run = execFileAsync,
} = {}) {
  if (platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
    throw new PickerError('当前环境没有图形桌面，无法打开文件夹选择器，请手动输入绝对路径');
  }
  const startDir = await existingDirectory(initialDir);
  const commands = buildPickerCommands(platform, startDir);
  let lastMissing = null;

  for (const { command, args } of commands) {
    try {
      const { stdout } = await run(command, args, { env });
      const raw = String(stdout || '').trim();
      if (!raw) return { canceled: true, path: null };
      const resolved = path.resolve(raw);
      let stat;
      try {
        stat = await fs.stat(resolved);
      } catch {
        throw new PickerError(`选择的目录不存在：${resolved}`);
      }
      if (!stat.isDirectory()) throw new PickerError(`选择的不是目录：${resolved}`);
      return { canceled: false, path: resolved };
    } catch (error) {
      if (error instanceof PickerError) throw error;
      if (error?.code === 'ENOENT') {
        lastMissing = error;
        continue;
      }
      if (
        isPickerCancel(error) ||
        (platform === 'linux' && Number(error?.code) === 1 && !String(error?.stdout || '').trim())
      ) {
        return { canceled: true, path: null };
      }
      throw new PickerError(
        `无法打开文件夹选择器：${String(error?.stderr || error?.message || error).trim() || '未知错误'}`,
      );
    }
  }

  if (lastMissing) {
    const hint =
      platform === 'linux'
        ? '请安装 zenity 或 kdialog，或手动输入绝对路径'
        : '请手动输入绝对路径';
    throw new PickerError(`找不到系统文件夹选择器命令（${commands.map((item) => item.command).join(' / ')}）：${hint}`);
  }
  return { canceled: true, path: null };
}
