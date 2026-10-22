import { Menu, clipboard, type WebContents, type MenuItemConstructorOptions } from 'electron'

// El menú contextual "de toda la vida" de un navegador: qué opciones aparecen depende
// de dónde se hizo clic derecho (un enlace, una imagen, texto seleccionado, un campo de
// texto…), igual que en Chrome. `openInBrowserTab` es cómo se le pide al renderer que
// abra una URL en el panel de pestañas de navegador — es quien de verdad tiene ese panel.
export function attachContextMenu(webContents: WebContents, openInBrowserTab: (url: string) => void): void {
  webContents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = []

    if (params.linkURL) {
      items.push(
        { label: 'Abrir enlace en nueva pestaña', click: () => openInBrowserTab(params.linkURL) },
        { label: 'Copiar enlace', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' }
      )
    }

    if (params.hasImageContents) {
      items.push(
        { label: 'Abrir imagen en nueva pestaña', click: () => openInBrowserTab(params.srcURL) },
        { label: 'Guardar imagen como…', click: () => webContents.downloadURL(params.srcURL) },
        { label: 'Copiar imagen', click: () => webContents.copyImageAt(params.x, params.y) },
        { type: 'separator' }
      )
    }

    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 4)) {
        items.push({ label: suggestion, click: () => webContents.replaceMisspelling(suggestion) })
      }
      items.push(
        { label: 'Agregar al diccionario', click: () => webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) },
        { type: 'separator' }
      )
    }

    if (params.isEditable) {
      items.push(
        { label: 'Deshacer', enabled: params.editFlags.canUndo, click: () => webContents.undo() },
        { label: 'Rehacer', enabled: params.editFlags.canRedo, click: () => webContents.redo() },
        { type: 'separator' },
        { label: 'Cortar', enabled: params.editFlags.canCut, click: () => webContents.cut() },
        { label: 'Copiar', enabled: params.editFlags.canCopy, click: () => webContents.copy() },
        { label: 'Pegar', enabled: params.editFlags.canPaste, click: () => webContents.paste() },
        { label: 'Seleccionar todo', enabled: params.editFlags.canSelectAll, click: () => webContents.selectAll() },
        { type: 'separator' }
      )
    } else if (params.selectionText) {
      const trimmed = params.selectionText.length > 30 ? `${params.selectionText.slice(0, 30)}…` : params.selectionText
      items.push(
        { label: 'Copiar', click: () => webContents.copy() },
        {
          label: `Buscar en Google: "${trimmed}"`,
          click: () => openInBrowserTab(`https://www.google.com/search?q=${encodeURIComponent(params.selectionText)}`)
        },
        { type: 'separator' }
      )
    }

    items.push(
      { label: 'Recargar', click: () => webContents.reload() },
      { label: 'Inspeccionar elemento', click: () => webContents.inspectElement(params.x, params.y) }
    )

    Menu.buildFromTemplate(items).popup()
  })
}
