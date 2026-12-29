import { defineConfig } from 'tsdown'

const packageName = 'dsh-agentic-software-factory'

// The DSH loader evaluates the client entry as a classic script and takes the
// value returned by `factory(require)`. tsdown emits the CommonJS body; the
// banner/footer below wrap it in that loader envelope without touching the
// exported functions or the `require('react')` call.
const clientBanner = `window.__ModuleLoader__.load({ id: '${packageName}', factory(require) {\n  var module = { exports: {} };\n  var exports = module.exports;\n`
const clientFooter = `\n  return module.exports;\n} });\n`

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      'planner-role': 'src/host/planner-role.ts',
      'role-boundary': 'src/host/role-boundary.ts',
    },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    fixedExtension: false,
    dts: false,
    clean: true,
    // The shipped host entries must resolve inside an installed profile without
    // this repository's node_modules: DSH packages are type-only, `zod` is a
    // runtime dependency that is force-bundled, and no bare package import may
    // remain in the emitted ESM.
    deps: {
      alwaysBundle: ['zod'],
      onlyBundle: ['zod'],
      onlyImport: [],
    },
  },
  {
    entry: { client: 'src/client.ts' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    outExtensions: () => ({ js: '.js' }),
    dts: false,
    clean: false,
    deps: { neverBundle: ['react'] },
    banner: clientBanner,
    footer: clientFooter,
  },
])
