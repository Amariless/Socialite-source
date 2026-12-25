// electron-builder 25 solo apuntaba el AppImage y el .deb en latest-linux.yml. Sin el .pacman
// en esa lista, quien instaló con pacman no tiene qué descargar al actualizarse.
const { createHash } = require('crypto')
const { createReadStream, statSync } = require('fs')

function sha512(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512')
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('base64')))
  })
}

exports.default = async function addPacmanToUpdateInfo(artifact) {
  if (!artifact.file.endsWith('.pacman') || artifact.isWriteUpdateInfo) return
  artifact.isWriteUpdateInfo = true
  artifact.updateInfo = { sha512: await sha512(artifact.file), size: statSync(artifact.file).size }
}
