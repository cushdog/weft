import { app, Menu, BrowserWindow } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'

export function buildMenu(getWin: () => BrowserWindow | null): void {
  const send = (action: string) => () => {
    const win = BrowserWindow.getFocusedWindow() ?? getWin()
    win?.webContents.send('menu', action)
  }
  const item = (label: string, accelerator: string | undefined, action: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: send(action)
  })

  const isMac = process.platform === 'darwin'

  const template: MenuItemConstructorOptions[] = []

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        item('Settings…', 'Cmd+,', 'settings'),
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    })
  }

  template.push(
    {
      label: 'Shell',
      submenu: [
        item('New Thread', 'CmdOrCtrl+N', 'thread:new'),
        item('New Tab', 'CmdOrCtrl+T', 'tab:new'),
        item('New Claude Tab', 'Shift+CmdOrCtrl+T', 'tab:new-agent'),
        { type: 'separator' },
        item('Restart Tab', undefined, 'tab:restart'),
        item('Close Tab', 'CmdOrCtrl+W', 'tab:close')
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        item('Send Selection to Claude', 'Shift+CmdOrCtrl+A', 'agent:send'),
        { type: 'separator' },
        item('Find', 'CmdOrCtrl+F', 'find'),
        item('Clear Session', 'CmdOrCtrl+K', 'clear')
      ]
    },
    {
      label: 'View',
      submenu: [
        item('Command Palette', 'CmdOrCtrl+P', 'palette'),
        { type: 'separator' },
        item('Toggle Sidebar', 'CmdOrCtrl+B', 'sidebar'),
        item('Toggle Split', 'CmdOrCtrl+\\', 'split'),
        item('Pin Tab to Split', undefined, 'pin'),
        { type: 'separator' },
        item('Toggle Classic Terminal', 'CmdOrCtrl+J', 'composer:toggle'),
        item('Focus Composer', 'CmdOrCtrl+I', 'composer:focus'),
        { type: 'separator' },
        item('Bigger Text', 'CmdOrCtrl+=', 'font:up'),
        item('Smaller Text', 'CmdOrCtrl+-', 'font:down'),
        item('Reset Text Size', 'CmdOrCtrl+0', 'font:reset'),
        { type: 'separator' },
        item('Toggle Light/Dark', undefined, 'theme:toggle'),
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Go',
      submenu: [
        item('Next Tab', 'Shift+CmdOrCtrl+]', 'tab:next'),
        item('Previous Tab', 'Shift+CmdOrCtrl+[', 'tab:prev'),
        { type: 'separator' },
        item('Next Thread', 'Alt+CmdOrCtrl+Down', 'thread:next'),
        item('Previous Thread', 'Alt+CmdOrCtrl+Up', 'thread:prev')
      ]
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(isMac ? [{ role: 'front' } as const] : [])]
    }
  )

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
