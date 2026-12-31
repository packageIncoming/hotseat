// What goes into the installers and how they are called. Run by .github/workflows/release.yml, or here
// with "npm run build" at the top and then "npm run pack" in this folder.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { SHIPPED } from '../packages/core/src/shipped.ts'

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
// Somebody's own interviews can be in packs/, where git leaves them out. An installer would hand them to everyone.
const loose = execFileSync('git', ['ls-files', '--others', '--', ...SHIPPED], { cwd: fromRoot(''), encoding: 'utf8' })
if (loose) throw new Error(`These aren't in git, so they can't go into an installer. Move them somewhere else first:\n${loose}`)

const chip = process.arch === 'arm64' ? 'apple-silicon' : 'intel'

export default {
  appId: 'io.github.packageincoming.hotseat',
  productName: 'Hotseat',
  extraMetadata: {
    // Also the folder it is installed in on Windows, and the package on Linux.
    name: 'hotseat',
    description: 'A mock coding interview, out loud',
    author: { name: 'packageIncoming', email: 'packageIncoming@users.noreply.github.com' },
    homepage: 'https://github.com/packageIncoming/hotseat',
    desktopName: 'hotseat.desktop',
  },
  directories: { output: fromRoot('installer/dist') },
  // The build has everything it needs inside it.
  files: ['out/**', 'icons/*', 'package.json', '!node_modules/**'],
  extraResources: SHIPPED.map((path) => ({ from: fromRoot(path), to: path })),
  // The one that "npm ci" already downloaded and checked.
  electronVersion: createRequire(fromRoot('packages/app/package.json'))('electron/package.json').version,
  electronDist: fromRoot('node_modules/electron/dist'),
  npmRebuild: false,
  // Another program could otherwise run its own code as Hotseat, which a Mac lets at the keys without asking,
  // or attach to it while it runs. NODE_EXTRA_CA_CERTS stays, for networks that need it.
  electronFuses: {
    runAsNode: false,
    enableNodeCliInspectArguments: false,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  // The owner publishes a release by hand.
  publish: null,

  win: { target: 'nsis', icon: 'icons/icon.ico' },
  // One click, for this user only, so nobody needs to be an administrator.
  nsis: { oneClick: true, perMachine: false, artifactName: 'Hotseat-${version}-windows.${ext}' },

  mac: {
    target: 'dmg',
    icon: 'icons/icon.icns',
    category: 'public.app-category.developer-tools',
    artifactName: `Hotseat-\${version}-mac-${chip}.\${ext}`,
    // There is no certificate. An app without any signature doesn't start on Apple silicon, and this is the
    // kind that anyone can put on. The hardened runtime would refuse Electron's own parts with it.
    identity: '-',
    hardenedRuntime: false,
    extendInfo: { NSMicrophoneUsageDescription: 'The interviewer listens to you during an interview.' },
  },

  linux: {
    target: ['AppImage', 'deb'],
    icon: 'icons/icon.png',
    category: 'Development',
    executableName: 'hotseat',
    syncDesktopName: true,
    artifactName: 'Hotseat-${version}-linux.${ext}',
  },
  // The older kind needs a FUSE library that newer systems come without.
  toolsets: { appimage: '1.0.3' },
}
