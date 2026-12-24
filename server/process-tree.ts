import { execFile, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'

const stopping = new WeakSet<ChildProcess>()
const running = (child: ChildProcess) => child.pid && child.exitCode === null && child.signalCode === null

/** npm launchers on Windows can leave the actual tool running with inherited pipes.
 * Ask taskkill to stop the tree while the launcher PID is still alive. */
export function stopWindowsTree(child: ChildProcess): void {
  if (!running(child) || stopping.has(child)) return
  stopping.add(child)
  const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')
  execFile(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }, error => {
    if (error && running(child)) child.kill()
  })
}

/** On Unix let the CLI forward SIGTERM to its own children before escalating. */
export function stopTool(child: ChildProcess): void {
  if (process.platform === 'win32') return stopWindowsTree(child)
  if (!running(child) || child.killed) return
  child.kill('SIGTERM')
  setTimeout(() => { if (running(child)) child.kill('SIGKILL') }, 4000).unref()
}
