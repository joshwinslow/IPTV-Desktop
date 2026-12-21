# Security Policy

## Reporting a vulnerability

Please report security issues privately through GitHub's
[private vulnerability reporting](https://github.com/joshwinslow/IPTV-Desktop/security/advisories/new)
rather than a public issue.

Include the app version (Settings), your OS, and steps to reproduce. Never include
provider credentials or stream URLs containing them.

## Scope

IPTV Desktop stores provider credentials encrypted with the OS keychain
(Electron `safeStorage`) and talks only to the provider you configure.
Reports about credential handling, the local ffmpeg proxy, or the IPC boundary
are especially welcome.
