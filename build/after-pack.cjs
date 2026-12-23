// En Linux el ejecutable que ve el sistema es un lanzador que decide si Chromium necesita
// --no-sandbox, y el binario de Electron pasa a llamarse socialite.bin.
//
// Por qué: el sandbox de Chromium usa espacios de nombres de usuario o, si no, un ayudante SUID.
// Ubuntu 24.04 (y Linux Mint 22, que se basa en él) restringe los espacios de nombres con
// AppArmor, y un AppImage no puede llevar el ayudante SUID: sin esto la app aborta al abrir
// con "No usable sandbox". Con los paquetes .deb y .pacman el ayudante queda SUID al instalar y
// el lanzador no añade nada.
const { chmodSync, renameSync, writeFileSync } = require('fs')
const { join } = require('path')
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses')

const LAUNCHER = `#!/bin/sh
# Lanzador de Socialite (ver build/after-pack.cjs).
HERE="$(dirname "$(readlink -f "$0")")"

needs_no_sandbox() {
  # Ayudante SUID configurado (instalación con .deb o .pacman): el sandbox normal funciona.
  if [ -u "$HERE/chrome-sandbox" ] && [ "$(stat -c %u "$HERE/chrome-sandbox" 2>/dev/null)" = 0 ]; then return 1; fi
  # Espacios de nombres de usuario restringidos o apagados.
  [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] && return 0
  [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = 0 ] && return 0
  [ "$(cat /proc/sys/user/max_user_namespaces 2>/dev/null)" = 0 ] && return 0
  # Prueba directa: el sandbox necesita crear una red y un montaje propios dentro del espacio de usuario.
  if command -v unshare >/dev/null 2>&1 && ! unshare --user --map-root-user --net --mount true >/dev/null 2>&1; then return 0; fi
  return 1
}

case " $* " in
  *" --no-sandbox "*) ;;
  *) if needs_no_sandbox; then set -- --no-sandbox "$@"; fi ;;
esac
exec "$HERE/socialite.bin" "$@"
`

// Fusibles de Electron: apagan funciones del binario que una app como esta no usa y que dejan a
// cualquier programa del equipo ejecutar código con la identidad de Socialite (por ejemplo
// ELECTRON_RUN_AS_NODE=1 socialite -e "...", o NODE_OPTIONS=--require ...). No se activa el cifrado de
// cookies del fusible (cerraría las sesiones ya iniciadas).
async function flip(exePath) {
  await flipFuses(exePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true
  })
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return
  const exe = context.packager.executableName
  const real = join(context.appOutDir, exe)
  await flip(real)
  renameSync(real, `${real}.bin`)
  writeFileSync(real, LAUNCHER.replace('socialite.bin', `${exe}.bin`))
  chmodSync(real, 0o755)
}
