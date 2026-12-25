# Socialite 1.6.2

## Your data
- Sessions are no longer erased at start when the settings file is missing. Only the apps you removed are cleaned up.
- A damaged settings file no longer stops Socialite from opening: it is set aside, the latest good backup is restored and Socialite tells you.
- Damaged bookmarks and history are set aside instead of being replaced by empty ones.
- A full disk no longer leaves half a daily backup, and quitting while something is being saved keeps the latest changes.
- Two downloads with the same name no longer overwrite each other.

## Fixed
- "Sign in with…" windows open as real windows, so the sign-in gets back to the app.
- An app that could not load without a connection tries again on its own.
- Open tabs are saved while a download is running.
