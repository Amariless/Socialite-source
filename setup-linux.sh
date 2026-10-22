#!/usr/bin/env bash
# Instalador de Socialite para Linux.
#
# A diferencia del .pacman/.deb (que instalan en una ruta fija del sistema y piden
# sudo), este script instala la AppImage donde vos elijas, sin necesitar permisos de
# administrador, y:
#   - registra la app en el menú/lista de aplicaciones del sistema (siempre)
#   - crea un acceso directo en el Escritorio (si lo pedís)
#
# Requiere haber generado antes la AppImage con: npm run dist:linux
#
# Uso: ./setup-linux.sh

set -euo pipefail

APP_NAME="Socialite"
DEFAULT_DIR="$HOME/.local/share/Socialite"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ICON_SRC="$SCRIPT_DIR/build/icon-256.png"

# La versión cambia con cada build — tomamos la AppImage más reciente que haya en release/.
APPIMAGE_SRC="$(find "$SCRIPT_DIR/release" -maxdepth 1 -name 'Socialite-*.AppImage' 2>/dev/null | sort -V | tail -n1 || true)"
if [ -z "$APPIMAGE_SRC" ]; then
  echo "No encontré ningún release/Socialite-*.AppImage." >&2
  echo "Generalo primero con: npm run dist:linux" >&2
  exit 1
fi

# Usamos zenity o kdialog si hay alguno instalado (para ventanas de verdad); si no,
# el instalador sigue funcionando por terminal en vez de fallar.
if command -v zenity >/dev/null 2>&1; then
  DIALOG=zenity
elif command -v kdialog >/dev/null 2>&1; then
  DIALOG=kdialog
else
  DIALOG=tty
  echo "(No encontré zenity ni kdialog — instalando por terminal.)"
fi

ask_dir() {
  local dir=""
  case "$DIALOG" in
    zenity)
      dir=$(zenity --file-selection --directory --title="¿Dónde querés instalar $APP_NAME?" --filename="$DEFAULT_DIR/" 2>/dev/null || true)
      ;;
    kdialog)
      dir=$(kdialog --getexistingdirectory "$DEFAULT_DIR" --title "¿Dónde querés instalar $APP_NAME?" 2>/dev/null || true)
      ;;
    tty)
      read -rp "Carpeta de instalación [$DEFAULT_DIR]: " dir
      ;;
  esac
  echo "${dir:-$DEFAULT_DIR}"
}

ask_desktop_shortcut() {
  case "$DIALOG" in
    zenity)
      zenity --question --title="$APP_NAME" --text="¿Crear también un acceso directo en el Escritorio?" 2>/dev/null && echo yes || echo no
      ;;
    kdialog)
      kdialog --yesno "¿Crear también un acceso directo en el Escritorio?" 2>/dev/null && echo yes || echo no
      ;;
    tty)
      read -rp "¿Crear acceso directo en el Escritorio? [s/N]: " resp
      [[ "$resp" =~ ^[sSyY] ]] && echo yes || echo no
      ;;
  esac
}

INSTALL_DIR="$(ask_dir)"
WANT_DESKTOP="$(ask_desktop_shortcut)"

mkdir -p "$INSTALL_DIR"
cp "$APPIMAGE_SRC" "$INSTALL_DIR/Socialite.AppImage"
chmod +x "$INSTALL_DIR/Socialite.AppImage"

mkdir -p "$HOME/.local/share/icons"
cp "$ICON_SRC" "$HOME/.local/share/icons/socialite.png" 2>/dev/null || true

DESKTOP_FILE_CONTENTS="[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Todas tus redes sociales, en una sola app
Exec=\"$INSTALL_DIR/Socialite.AppImage\" %U
Icon=$HOME/.local/share/icons/socialite.png
Categories=Network;InstantMessaging;Chat;
Terminal=false
StartupWMClass=Socialite"

# Esto es lo que hace que aparezca en el menú de aplicaciones / lanzador del sistema.
mkdir -p "$HOME/.local/share/applications"
printf '%s\n' "$DESKTOP_FILE_CONTENTS" > "$HOME/.local/share/applications/socialite.desktop"
chmod +x "$HOME/.local/share/applications/socialite.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true

if [ "$WANT_DESKTOP" = "yes" ]; then
  DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
  mkdir -p "$DESKTOP_DIR"
  cp "$HOME/.local/share/applications/socialite.desktop" "$DESKTOP_DIR/socialite.desktop"
  chmod +x "$DESKTOP_DIR/socialite.desktop"
  # GNOME/Nautilus no deja ejecutar un .desktop del Escritorio con un doble clic hasta
  # que se marca como "de confianza" — esto lo intenta automáticamente; si tu entorno
  # no lo permite, un clic derecho → "Permitir lanzamiento" la primera vez lo resuelve.
  command -v gio >/dev/null 2>&1 && gio set "$DESKTOP_DIR/socialite.desktop" "metadata::trusted" true >/dev/null 2>&1 || true
fi

echo ""
echo "✅ $APP_NAME instalado en: $INSTALL_DIR"
echo "   Ya debería aparecer en el menú de aplicaciones de tu sistema."
if [ "$WANT_DESKTOP" = "yes" ]; then
  echo "   También se creó un acceso directo en el Escritorio."
fi
