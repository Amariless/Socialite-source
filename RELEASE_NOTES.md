# Socialite 1.6.0

## New
- First-run welcome: pick a language and look, create your first profile, choose your apps and a few options. Everything can be skipped.
- Private windows: a separate window with the same profile and apps, but no saved sessions. Everything is erased when it closes.
- History opens as a tab, with checkboxes, per-site filter and undo.
- New tab page with your apps and any site as a shortcut.
- Extensions: add them from the Chrome Web Store, and choose which apps use each one.
- Toasts confirm actions such as deleting history or copying a link.
- Theme "System colors": follows your desktop palette (full colors on KDE, light/dark and accent elsewhere) and updates when it changes.
- Browser tabs ask before giving a site your camera or microphone. Saved choices can be removed in Settings, Privacy.
- Linux: .rpm package for Fedora and openSUSE.

## Fixed
- The window no longer opens larger than a small screen.
- Pinch zoom on the touchpad no longer scales the app's own interface.
- Without a compositor the window is opaque instead of showing black corners.
- Button text stays readable with any profile color.
- Pages without a background color show on white.
- The AppImage no longer needs libfuse2, and the AppImage and .deb start on Ubuntu 24.04 and Linux Mint 22.
- New application icon.

## Security
- Windows, webviews and native views run sandboxed.
- Only the app's own interface can use its internal channels.
- Extension archives are checked before they are unpacked.
- Linux: the binary no longer runs as plain Node.js (ELECTRON_RUN_AS_NODE, NODE_OPTIONS and --inspect are off).
