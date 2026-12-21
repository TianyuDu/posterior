// Lets Node's test runner load the app's TypeScript as it is (Node strips the types).
// The modules import each other without a file extension ('../shared/types'), as the
// bundler allows; Node needs one, so a relative import that isn't found is tried again
// with .ts. Needs Node 22.18 or later (module.registerHooks and type stripping).
import module from 'node:module'

if (typeof module.registerHooks !== 'function' || !process.features.typescript) {
  console.error(`The tests need Node 22.18 or later; this is Node ${process.versions.node}.`)
  process.exit(1)
}

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../')
      if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !relative || /\.[cm]?[jt]sx?$/.test(specifier)) throw error
      return nextResolve(`${specifier}.ts`, context)
    }
  },
})
