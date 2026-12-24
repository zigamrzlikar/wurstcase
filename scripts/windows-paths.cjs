// An AppContainer can stat project files but Windows refuses to resolve their
// volume name. For ordinary paths within the copy, verify each component before
// returning its absolute path. Never guess where a symlink or junction leads.
const fs = require('node:fs')
const path = require('node:path')
const root = process.cwd()

function withLocalFallback(resolve) {
  return function (file, options) {
    try { return resolve(file, options) }
    catch (error) {
      if (error.code !== 'EPERM' || typeof file !== 'string') throw error
      const local = path.relative(root, path.resolve(file))
      if (path.isAbsolute(local) || local.split(path.sep).includes('..')) throw error
      let target = root
      for (const part of local.split(path.sep)) {
        target = path.join(target, part)
        if (fs.lstatSync(target).isSymbolicLink()) throw error
      }
      return options === 'buffer' || options?.encoding === 'buffer' ? Buffer.from(target) : target
    }
  }
}

const native = fs.realpathSync.native
fs.realpathSync = withLocalFallback(fs.realpathSync)
fs.realpathSync.native = withLocalFallback(native)
