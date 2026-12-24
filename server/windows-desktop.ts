import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe')

/** Only fixed code goes on the command line. Send the payload through stdin as ASCII, even on non-UTF-8 consoles. */
async function desktop(script: string, input: string) {
  const child = exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    ${script}`], { windowsHide: true, timeout: 15_000 })
  child.child.stdin!.on('error', () => {}).end(input)
  return (await child).stdout.trim()
}

async function dpapi(action: 'Protect' | 'Unprotect', input: string) {
  const output = await desktop(`
    Add-Type -AssemblyName System.Security
    $result = [Security.Cryptography.ProtectedData]::${action}($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))`, input)
  if (!output || Buffer.from(output, 'base64').toString('base64') !== output) throw new Error('Invalid DPAPI result')
  return output
}

const prefix = 'dpapi:v1:'
let pending = Promise.resolve()

/** Serialise read/modify/write and replace the old file only after DPAPI has succeeded. */
export function windowsSecret(file: string, service: string, change?: string | null): Promise<string | null> {
  const access = pending.then(async () => {
    const raw = existsSync(file) ? readFileSync(file, 'utf8') : null
    const encrypted = raw?.startsWith(prefix)
    const json = encrypted ? Buffer.from(await dpapi('Unprotect', raw!.slice(prefix.length)), 'base64').toString('utf8') : raw ?? '{}'
    const values: Record<string, string> = JSON.parse(json)
    if (!values || Array.isArray(values) || typeof values !== 'object' || Object.values(values).some(v => typeof v !== 'string')) throw new Error('Invalid vault')
    if (change === null) delete values[service]
    else if (change !== undefined) values[service] = change
    // Older versions on Windows used the fallback plaintext file. Migrate it on first access.
    if (change !== undefined || (raw !== null && !encrypted)) {
      const sealed = await dpapi('Protect', Buffer.from(JSON.stringify(values)).toString('base64'))
      const tmp = file + '.' + randomUUID()
      try {
        writeFileSync(tmp, prefix + sealed, { flag: 'wx' })
        renameSync(tmp, file)
      } finally { rmSync(tmp, { force: true }) }
    }
    return Object.hasOwn(values, service) ? values[service] : null
  })
  pending = access.then(() => {}, () => {})
  return access.catch(() => { throw new Error('Cannot open or save Wurstcase secrets. Check your Windows account and access to Windows PowerShell.') })
}

export async function windowsNotification(title: string, text: string): Promise<void> {
  const message = { title: title.slice(0, 60), text: text.slice(0, 250) || 'Wurstcase' }
  await desktop(`
    Add-Type -AssemblyName System.Windows.Forms
    $message = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    $icon = New-Object System.Windows.Forms.NotifyIcon
    try {
      $icon.Icon = [Drawing.SystemIcons]::Information
      $icon.Visible = $true
      $icon.ShowBalloonTip(4000, $message.title, $message.text, [Windows.Forms.ToolTipIcon]::Info)
      Start-Sleep -Seconds 4
    } finally { $icon.Dispose() }`, Buffer.from(JSON.stringify(message)).toString('base64'))
    .catch(() => { throw new Error('This computer did not show the notification') })
}
