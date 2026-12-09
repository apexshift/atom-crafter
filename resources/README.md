# resources/

Packaged app icons and the macOS entitlements electron-builder applies. `package.json` sets `build.directories.buildResources` to this folder. The editor loads the icons from here in dev. The plist files are for signing, not for the running app.

## Files

- `entitlements.mac.plist` is the hardened runtime entitlement set for the main app. It allows JIT, unsigned executable memory, and loading libraries that are not signed by the same team. `package.json` points `build.mac.entitlements` at this file.
- `entitlements.mac.inherit.plist` is that same set plus `com.apple.security.inherit`. `package.json` points `build.mac.entitlementsInherit` at this file so helper executables inherit the parent entitlements.
- `icon.icns` is the macOS app icon (`build.mac.icon`). `electron-main/app/main.ts` also uses it as the window icon on macOS.
- `icon.ico` is the Windows app icon (`build.win.icon`).
- `icon.png` is the window icon `electron-main/app/main.ts` sets on Windows and Linux.
- `icon-dock.png` is the padded Dock image `electron-main/app/main.ts` sets during `npm run dev`. A dev launch runs the bare Electron binary, which would otherwise show Electron's own Dock icon. Packaged builds take the icon from electron-builder instead.

## How it relates to neighbors

`electron-main/app/main.ts` joins a file name onto `appRoot() / resources`. electron-builder reads the icon and entitlement paths from `package.json`. `engine/` and `src/` do not import this folder.
