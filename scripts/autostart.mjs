/** Run once to start Wurstcase at login. Pass "off" to stop and remove the current user's task. */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const mode = process.argv[2]
if (process.platform !== 'win32') {
  const result = spawnSync('/bin/sh', [join(import.meta.dirname, 'autostart.sh'), ...process.argv.slice(2)], { stdio: 'inherit' })
  process.exit(result.status ?? 1)
}

// Keep the chosen data folder and port across logins without copying the installer's environment.
if (mode === 'serve') {
  const [, , , data, port] = process.argv
  const entry = existsSync(join(root, 'server/index.ts')) ? 'server/index.ts' : 'lib/index.js'
  mkdirSync(data, { recursive: true })
  const log = openSync(join(data, 'server.log'), 'a')
  const result = spawnSync(process.execPath, [entry], {
    cwd: root, stdio: ['ignore', log, log], windowsHide: true,
    env: { ...process.env, FACTORY_DATA: data, FACTORY_PORT: port },
  })
  process.exit(result.status ?? 1)
}

const data = resolve(process.env.FACTORY_DATA || (existsSync(join(root, 'data/factory.db')) ? join(root, 'data') : join(homedir(), '.wurstcase')))
const port = Number(process.env.FACTORY_PORT || 4400)
if (!Number.isInteger(port) || port < 1 || port > 65535 || data.includes('"')) throw new Error('Check FACTORY_DATA and FACTORY_PORT.')
const args = `"${import.meta.filename}" serve "${data.replace(/\\$/, '\\\\')}" ${port}`
const script = `
  $ErrorActionPreference = 'Stop'
  $user = [Security.Principal.WindowsIdentity]::GetCurrent()
  $name = 'Wurstcase-' + $user.User.Value
  $task = Get-ScheduledTask -TaskName $name -TaskPath '\\' -ErrorAction SilentlyContinue
  if ($task) { Stop-ScheduledTask -InputObject $task }
  ${mode === 'off' ? `
    if ($task) { Unregister-ScheduledTask -InputObject $task -Confirm:$false }` : `
    $action = New-ScheduledTaskAction -Execute $env:WC_NODE -Argument $env:WC_ARGS -WorkingDirectory $env:WC_ROOT
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user.Name
    $principal = New-ScheduledTaskPrincipal -UserId $user.Name -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
    Start-ScheduledTask -TaskName $name`}`

if (process.env.UNIT_OUT) {
  writeFileSync(process.env.UNIT_OUT, JSON.stringify({ script, args }))
} else {
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe')
  execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, WC_NODE: process.execPath, WC_ARGS: args, WC_ROOT: root }, stdio: 'inherit',
  })
  console.log(mode === 'off' ? 'Autostart is off.' : `Wurstcase now starts at login. Open http://localhost:${port}`)
}
