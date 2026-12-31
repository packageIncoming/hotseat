// An install that was cut off otherwise shows up as "electron-vite: not found" or "Electron uninstall".
// Electron is downloaded last, so when it's there and made for this system, so is everything else.
import { existsSync, readFileSync } from 'node:fs'

const electron = new URL('../node_modules/electron/', import.meta.url)
const program = { win32: 'electron.exe', darwin: 'Electron.app/Contents/MacOS/Electron' }[process.platform] ?? 'electron'
const pathFile = new URL('path.txt', electron)

const whole =
  existsSync(pathFile) &&
  readFileSync(pathFile, 'utf8') === program &&
  existsSync(new URL(`dist/${program}`, electron))

if (!whole) {
  console.error(
    '\nHotseat is not fully installed here. Run "npm ci" in this folder, then "npm start".\n' +
      'The last step of the install downloads Electron from github.com, so this computer has to be able to reach that site.\n',
  )
  process.exit(1)
}
