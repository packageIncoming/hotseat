import { dialog, type BrowserWindow } from 'electron'

// Something that closing would break off. `end` gives it the time to put things away.
export type Unfinished = { message: string; detail: string; stop: string; end?(): Promise<void> }

// Asked while there is still a window to come back to. By the time the app quits it is gone.
export function askBeforeClosing(window: BrowserWindow, unfinished: () => Unfinished[]) {
  let asking = false
  let sure = false

  async function ask() {
    const all = unfinished()
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Hotseat',
      message: all.map(({ message }) => message).join(' '),
      detail: all.map(({ detail }) => detail).join('\n\n'),
      buttons: ['Keep Hotseat open', all[0]!.stop],
      defaultId: 0,
      cancelId: 0,
    })
    if (response !== 1) return
    // Some of it may have finished while the question was open.
    for (const { end } of unfinished()) await end?.()
    sure = true
    window.close()
  }

  window.on('close', (event) => {
    if (sure || unfinished().length === 0) return
    event.preventDefault()
    if (asking) return
    asking = true
    void ask().finally(() => (asking = false))
  })
}
