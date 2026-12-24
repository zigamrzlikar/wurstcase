/**
 * Notifications on macOS. They carry the name and icon of the app that sends them, and a click goes to that app.
 * A script can only send them as Script Editor, so Wurstcase builds a small app of its own on this Mac, once.
 */
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { HOME, PORT, ROOT } from './config.ts'
import { MAC, notification } from './system.ts'
import { QUIET } from './vault.ts'

const exec = promisify(execFile)
/** One place for every copy of the factory, because macOS asks for permission once per app. */
const APP = join(HOME, 'Library/Application Support/Wurstcase/Wurstcase.app')
const REGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
const OFF = 3, UNASKED = 4
const ID = 'io.github.zigamrzlikar.wurstcase'

/** Started with a title, a text and a link it shows them. With "status" it tells whether it may, with "ask" it has macOS ask. After a click macOS starts it again without any, and it opens the link. */
const SOURCE = `
import AppKit
import UserNotifications

final class Desk: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
  let center = UNUserNotificationCenter.current()

  func applicationWillFinishLaunching(_ note: Notification) { center.delegate = self }

  func applicationDidFinishLaunching(_ note: Notification) {
    let words = Array(CommandLine.arguments.dropFirst())
    if words == ["status"] {
      center.getNotificationSettings { exit($0.authorizationStatus == .notDetermined ? ${UNASKED} : $0.authorizationStatus == .denied ? ${OFF} : 0) }
      return
    }
    guard words.count == 3 || words == ["ask"] else {
      DispatchQueue.main.asyncAfter(deadline: .now() + 10) { exit(0) }
      return
    }
    center.requestAuthorization(options: [.alert, .sound]) { allowed, _ in
      guard allowed else { exit(${OFF}) }
      if words.count == 1 { exit(0) }
      let content = UNMutableNotificationContent()
      content.title = words[0]
      content.body = words[1]
      content.userInfo = ["link": words[2]]
      self.center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)) { exit($0 == nil ? 0 : 1) }
    }
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
    if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
       let link = response.notification.request.content.userInfo["link"] as? String,
       let url = URL(string: link), url.scheme == "http", url.host == "localhost" { NSWorkspace.shared.open(url) }
    done()
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { exit(0) }
  }
}

let app = NSApplication.shared
let desk = Desk()
app.delegate = desk
app.setActivationPolicy(.accessory)
app.run()
`
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>${ID}</string>
  <key>CFBundleName</key><string>Wurstcase</string>
  <key>CFBundleExecutable</key><string>Wurstcase</string>
  <key>CFBundleIconFile</key><string>icon.icns</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSUIElement</key><true/>
</dict></plist>
`

/** Builds the app unless this version of it is there, and returns the program inside. Needs Apple's command line tools, which git on a Mac usually brings. */
export async function build(app = APP): Promise<string> {
  const program = join(app, 'Contents/MacOS/Wurstcase'), logo = join(ROOT, 'dist/apple-touch-icon.png')
  const version = createHash('sha256').update(SOURCE).update(PLIST).update(readFileSync(logo)).digest('hex'), stamp = 'Contents/Resources/version'
  if (existsSync(program) && existsSync(join(app, stamp)) && readFileSync(join(app, stamp), 'utf8') === version) return program
  // Without the tools, calling swiftc opens a window that offers to install them.
  await exec('/usr/bin/xcode-select', ['-p'])
  const made = join(dirname(app), `${randomUUID()}.app`), source = `${made}.swift`
  try {
    for (const dir of ['MacOS', 'Resources']) mkdirSync(join(made, 'Contents', dir), { recursive: true })
    writeFileSync(source, SOURCE)
    writeFileSync(join(made, 'Contents/Info.plist'), PLIST)
    writeFileSync(join(made, stamp), version)
    await exec('/usr/bin/sips', ['-z', '256', '256', '-s', 'format', 'icns', logo, '--out', join(made, 'Contents/Resources/icon.icns')], { timeout: 30_000 })
    await exec('/usr/bin/swiftc', ['-swift-version', '5', '-O', source, '-o', join(made, 'Contents/MacOS/Wurstcase')], { timeout: 180_000 })
    await exec('/usr/bin/codesign', ['--force', '--sign', '-', made], { timeout: 30_000 })
    rmSync(app, { recursive: true, force: true })
    renameSync(made, app)
  } finally { for (const x of [made, source]) rmSync(x, { recursive: true, force: true }) }
  return program
}

let ready: Promise<string | null> | undefined
const own = () => ready ??= build().then(async program => { await exec(REGISTER, ['-f', APP], { timeout: 30_000 }); return program })
  .catch(e => { console.error(`Notifications come from Script Editor, because the Wurstcase app could not be built: ${String(e.message).slice(0, 500)}`); return null })

/** What to show and what a click opens. A link to the factory is no use as text, since nobody can click it there. */
export function words(text: string, link?: string): { body: string; link: string } {
  const here = new RegExp(`http://localhost:${PORT}/#/[\\w/.-]*`, 'g'), found = text.match(here)
  const body = text.split('\n').flatMap(l => { const rest = l.replace(here, '').trimEnd(); return rest === l.trimEnd() ? [l] : rest ? [rest.replace(/\s*:$/, '')] : [] }).join('\n').trim()
  return { body, link: link ?? found?.at(-1) ?? `http://localhost:${PORT}/#/` }
}

export async function macNotification(title: string, text: string, link?: string): Promise<void> {
  const program = await own(), w = words(text, link)
  if (!program) return notification(title, text)
  // The first time, macOS asks whether Wurstcase may send notifications. The message then waits for that answer, and the factory does not.
  const shown = exec(program, [title.slice(0, 100), w.body.slice(0, 400), w.link]).then(() => {}, e => {
    throw new Error(e.code === OFF ? 'Notifications from Wurstcase are off. Turn them on in System Settings, under Notifications.' : 'This computer did not show the notification')
  })
  shown.catch(() => {})
  await Promise.race([shown, new Promise<void>(done => setTimeout(done, 20_000).unref())])
}

/** Whether Wurstcase may show notifications here. "script" means its app could not be built. Null where macOS has no say. */
export type Allowed = 'on' | 'off' | 'unasked' | 'script' | null
const answer = (program: string, what: 'status' | 'ask') => exec(program, [what]).then((): Allowed => 'on', (e): Allowed => e.code === OFF ? 'off' : 'unasked')

/** Looking never builds the app and never makes macOS ask. */
export async function allowed(): Promise<Allowed> {
  if (!MAC || QUIET) return null
  if (!ready && !existsSync(APP)) return 'unasked'
  const program = await own()
  return program ? answer(program, 'status') : 'script'
}
/** macOS asks only once. Whoever said no has to change it in System Settings. */
export async function ask(): Promise<Allowed> {
  if (!MAC || QUIET) return null
  const program = await own()
  return program ? Promise.race([answer(program, 'ask'), new Promise<Allowed>(done => setTimeout(() => done('unasked'), 60_000).unref())]) : 'script'
}
export async function openSettings() { if (MAC && !QUIET) await exec('/usr/bin/open', [`x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=${ID}`], { timeout: 10_000 }) }
