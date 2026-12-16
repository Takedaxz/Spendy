# Mac setup and cleanup

This checklist covers the Spendy setup made on 16 December 2026. The source checkout is `~/Documents/myproject/Spendy`. The `COROS-Xcode` volume is a Mac disk image stored at `/Volumes/TKDX/COROS-Xcode.sparsebundle` on the external SSD. The disk image and the Mac shortcuts pointing into it predate Spendy.

## Start development

Connect `TKDX` and run this in Terminal. The launcher mounts the disk image if needed and starts Expo's development server from the source checkout.

```bash
bash /Volumes/TKDX/start-spendy.sh
```

For physical-device testing, connect and unlock the iPhone. Open the signed Spendy development build on the phone and connect it to the development server. Keep that Terminal open during development. See the [Phase 0 runbook](phase-0.md) for the signed-build requirements.

## Simulator removal completed

On 16 December 2026, `Spendy iPhone 17`, `Spendy iPhone Duo`, and the remaining installed iOS 27.2 simulator image (build `24B8117`) were removed. `xcrun simctl list devices` showed no devices and `xcrun simctl runtime list` reported zero disk images. The two original downloads were still present in the macOS-managed asset cache immediately afterward. Their removal is separate from uninstalling the simulator.

## Remove this setup later

1. **Stop the tools.** Stop the development server with `Ctrl+C` and close Xcode projects that use this setup.
2. **Detach the generated folders from the source checkout.** In `~/Documents/myproject/Spendy`, run the link checks below. They remove only the two links created for this setup. Remove the `# Spendy development directories on the external SSD` block and its two entries from `.git/info/exclude`. This leaves the source checkout in place.
3. **Remove the SSD files listed below.** Use Finder and check the exact paths before moving them to Trash. Save any build outputs you need first. After verifying the Trash contents, empty Trash to recover the space. If the `COROS-Xcode.sparsebundle` file on `TKDX` still occupies more space than expected, quit Xcode and Device Hub, eject `COROS-Xcode` in Finder, and compact the ejected image with the command below. Keep `TKDX` connected for compaction.
4. **Review the small Mac-side files.** The first Expo run created `~/.expo/state.json`. This setup also created `~/Library/Caches/com.apple.dt.Xcode`, `~/Library/Caches/ReactNative`, and `~/Library/Preferences/com.apple.dt.Xcode.plist`. Review these individually and remove them only if they have remained exclusive to this setup. The React Native directory was empty after its downloaded files were moved to the SSD.

### Remove the two local links

```bash
cd "$HOME/Documents/myproject/Spendy" || exit 1
[ "$(readlink node_modules)" = /Volumes/COROS-Xcode/Spendy-dev/node_modules ] && unlink node_modules
[ "$(readlink .expo)" = /Volumes/COROS-Xcode/Spendy-dev/expo ] && unlink .expo
```

### Files added to the external SSD

| Path                                            | Contents                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/Volumes/TKDX/start-spendy.sh`                 | Development server launcher                                                                       |
| `/Volumes/TKDX/.spendy-npm-registry-check`      | Initial npm registry check files                                                                  |
| `/Volumes/COROS-Xcode/Spendy-dev`               | Node, installed packages, caches, temporary files, generated iOS project, build outputs, and logs |
| `/Volumes/COROS-Xcode/Applications/Xcode.app`   | Xcode 27.2. Remove only if you are retiring this copy for all projects.                           |
| `/Volumes/COROS-Xcode/Downloads/Xcode_27.2.xip` | Xcode installer                                                                                   |
| `/Volumes/COROS-Xcode/CoreSimulator`            | Simulated device data and caches. Remove only if you also want to remove all other devices here.  |
| `/Volumes/COROS-Xcode/DerivedData`              | Xcode build-cache folder. Remove if empty or if all contents are disposable.                      |

After emptying Trash and ejecting `COROS-Xcode` in Finder, you can reclaim unused space in the disk image:

```bash
hdiutil compact /Volumes/TKDX/COROS-Xcode.sparsebundle
```

## Shared Mac files and limits

The pre-existing `/Applications/Xcode.app`, `~/Library/Developer/CoreSimulator`, and `~/Library/Developer/Xcode/DerivedData` links point into `COROS-Xcode`. Keep those links and the disk image if you want to preserve the Mac layout that existed before Spendy. The Mac's default command-line tools and existing CocoaPods installation were reused. The Spendy launcher selects Xcode 27.2 for its own process.

Xcode first launch updated Apple's shared `XcodeSystemResources` package. There is no per-project removal step for it. macOS also manages the initial simulator download under `/System/Library/AssetsV2`. Remove the installed image through Xcode or `simctl` and let macOS manage its download cache. The temporary installation copies were cleared during setup. Restoring the exact previous shared-system state would require a backup from before installation.
