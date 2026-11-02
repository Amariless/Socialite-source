import { Menu, clipboard, type WebContents, type MenuItemConstructorOptions } from 'electron'
import { tr } from './i18n'

// El menú contextual "de toda la vida" de un navegador: qué opciones aparecen depende
// de dónde se hizo clic derecho (un enlace, una imagen, texto seleccionado, un campo de
// texto…), igual que en Chrome. `openInBrowserTab` es cómo se le pide al renderer que
// abra una URL en el panel de pestañas de navegador — es quien de verdad tiene ese panel.
export function attachContextMenu(webContents: WebContents, openInBrowserTab: (url: string) => void): void {
  webContents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = []

    if (params.linkURL) {
      items.push(
        { label: tr('ctx.openLinkTab'), click: () => openInBrowserTab(params.linkURL) },
        { label: tr('ctx.copyLink'), click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' }
      )
    }

    if (params.hasImageContents) {
      items.push(
        { label: tr('ctx.openImageTab'), click: () => openInBrowserTab(params.srcURL) },
        { label: tr('ctx.saveImage'), click: () => webContents.downloadURL(params.srcURL) },
        { label: tr('ctx.copyImage'), click: () => webContents.copyImageAt(params.x, params.y) },
        { type: 'separator' }
      )
    }

    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 4)) {
        items.push({ label: suggestion, click: () => webContents.replaceMisspelling(suggestion) })
      }
      items.push(
        { label: tr('ctx.addToDictionary'), click: () => webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) },
        { type: 'separator' }
      )
    }

    if (params.isEditable) {
      items.push(
        { label: tr('ctx.undo'), enabled: params.editFlags.canUndo, click: () => webContents.undo() },
        { label: tr('ctx.redo'), enabled: params.editFlags.canRedo, click: () => webContents.redo() },
        { type: 'separator' },
        { label: tr('ctx.cut'), enabled: params.editFlags.canCut, click: () => webContents.cut() },
        { label: tr('ctx.copy'), enabled: params.editFlags.canCopy, click: () => webContents.copy() },
        { label: tr('ctx.paste'), enabled: params.editFlags.canPaste, click: () => webContents.paste() },
        { label: tr('ctx.selectAll'), enabled: params.editFlags.canSelectAll, click: () => webContents.selectAll() },
        { type: 'separator' }
      )
    } else if (params.selectionText) {
      const trimmed = params.selectionText.length > 30 ? `${params.selectionText.slice(0, 30)}…` : params.selectionText
      items.push(
        { label: tr('ctx.copy'), click: () => webContents.copy() },
        {
          label: tr('ctx.searchGoogle', { text: trimmed }),
          click: () => openInBrowserTab(`https://www.google.com/search?q=${encodeURIComponent(params.selectionText)}`)
        },
        { type: 'separator' }
      )
    }

    items.push(
      { label: tr('ctx.reload'), click: () => webContents.reload() },
      { label: tr('ctx.inspect'), click: () => webContents.inspectElement(params.x, params.y) }
    )

    Menu.buildFromTemplate(items).popup()
  })
}
