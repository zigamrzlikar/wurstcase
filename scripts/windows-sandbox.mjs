// A Windows AppContainer has no access to the user's Node installation or to
// the host's loopback interface. Stage a runtime in the disposable copy and
// carry browser traffic over the child's standard streams, without exemptions.
import { spawn } from 'node:child_process'
import { cp, mkdtemp, realpath, rm } from 'node:fs/promises'
import { createConnection, createServer } from 'node:net'
import { dirname, join, relative, isAbsolute, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

const [mode, command, work] = process.argv.slice(2)

// One stream for all browser connections, including WebSocket upgrades.
// Only the host opens channels. The sandbox can reply but can't choose where
// the host connects, read host files or start a command outside the sandbox.
function channels(input, output, open) {
  const sockets = new Map()
  const send = (id, data) => output.write(JSON.stringify([id, data]) + '\n')
  function track(id, socket) {
    sockets.set(id, socket)
    socket.on('data', chunk => {
      if (!send(id, chunk.toString('base64'))) {
        socket.pause()
        output.once('drain', () => socket.resume())
      }
    })
    socket.on('error', () => socket.destroy())
    socket.on('close', () => { if (sockets.delete(id)) send(id, null) })
  }
  const lines = createInterface({ input })
  lines.on('line', line => {
    const [id, data] = JSON.parse(line)
    if (open && typeof data === 'number') return track(id, open(Math.abs(data), data < 0))
    const socket = sockets.get(id)
    if (!socket) return
    if (data === null) { sockets.delete(id); socket.end() }
    else if (!socket.write(Buffer.from(data, 'base64'))) {
      lines.pause()
      const resume = () => { socket.off('close', resume); socket.off('drain', resume); lines.resume() }
      socket.once('drain', resume).once('close', resume)
    }
  })
  let next = 0
  return (socket, port) => { send(++next, port); track(next, socket) }
}

function inside() {
  // The relay runs alongside the dev server under the same isolated identity.
  channels(process.stdin, process.stdout, (port, ipv6) => createConnection({ port, host: ipv6 ? '::1' : '127.0.0.1' }))
  process.stdin.on('end', () => process.exit(0))
}

async function outside() {
  const cwd = await realpath(process.cwd()), path = relative(await realpath(work), cwd)
  if (!path || isAbsolute(path) || path.split(sep).includes('..')) throw new Error('Expected a disposable project copy')
  const runtime = await mkdtemp(join(cwd, '.wurstcase-'))
  const node = dirname(process.execPath)
  for (const part of ['node.exe', 'npm.cmd', 'npx.cmd', 'node_modules/npm']) {
    await cp(join(node, part), join(runtime, part), { recursive: true })
  }
  await cp(join(import.meta.dirname, 'windows-paths.cjs'), join(runtime, 'paths.cjs'))
  const serving = mode === 'serve'
  if (serving) await cp(import.meta.filename, join(runtime, 'relay.mjs'))
  const powershell = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const script = `
    $ErrorActionPreference = 'Stop'
    try {
      Add-Type -TypeDefinition ([IO.File]::ReadAllText($env:WC_SOURCE))
      exit [WindowsSandbox]::Run($env:WC_COMMAND)
    } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 125 }
  `
  const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    env: { ...process.env, WC_SOURCE: join(import.meta.dirname, 'WindowsSandbox.cs'),
      WC_COMMAND: command, WC_SERVE: serving ? '1' : '0', WC_RUNTIME: runtime, WC_PARENT: String(process.pid) }
  })
  child.stdin.on('error', () => {})
  if (serving) {
    const accept = channels(child.stdout, child.stdin)
    let listening = false
    createInterface({ input: child.stderr }).on('line', line => {
      const match = line.replace(/\x1b\[[0-9;]*m/g, '').match(/(https?):\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)/)
      if (!match) { console.error(line); return }
      if (listening) return
      listening = true
      const port = Number(match[2]) * (match[0].includes('[::1]') ? -1 : 1)
      const listener = createServer(socket => accept(socket, port))
      listener.listen(0, '127.0.0.1', () => console.log(match[1] + '://127.0.0.1:' + listener.address().port))
    })
  } else {
    child.stdin.end()
    child.stdout.pipe(process.stdout)
    child.stderr.pipe(process.stderr)
  }
  const [code] = await once(child, 'close')
  if (!serving) await rm(runtime, { recursive: true, force: true, maxRetries: 5 })
  process.exit(code ?? 125)
}

if (mode === 'inside') inside()
else await outside().catch(error => { console.error(error.message); process.exit(125) })
