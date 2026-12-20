# Windows releases

**English** · [简体中文](zh-CN/Release.md) · [Back to README](../README.md)

## Set up update signing

For a new distribution, run `pnpm tauri signer generate -w <path-outside-the-repository>` locally. Set a password for the private key and back it up securely. Keep using the same key for subsequent releases because installed copies verify updates with the embedded public key. See the [Tauri signing guide](https://v2.tauri.app/plugin/updater/#signing-updates).

In the GitHub repository, open **Settings → Environments**, create the `release` environment, and configure these values.

| Type | Name | Value |
| --- | --- | --- |
| Variable | `TAURI_SIGNING_PUBLIC_KEY` | Contents of the generated `.pub` file |
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | Contents of the private key file |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Private key password |

To limit who can trigger release builds, restrict creation of `v*` tags with a repository tag ruleset. Only the release workflow needs the signing credentials. Local development and pull request builds can run without them.

## Build and publish

1. Match the release version in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`. Update the LeafNote entry in `src-tauri/Cargo.lock`, run the [checks](QA.md), and merge the change into `main`.
2. Create and push a tag in the form `vX.Y.Z` on the corresponding commit from `main`. The tag must match the application version with a leading `v`.
3. Wait for [Draft a Windows release](../.github/workflows/release.yml) to create a draft. Check that it contains the Windows x64 installer, its matching `.exe.sig` file, and `latest.json`. Confirm that the manifest version, `windows-x86_64` download URL, and signature match the uploaded installer.
4. Confirm the tag, add release notes, and publish as the latest stable release. Official Windows builds from v0.1.1 onward check the [latest update manifest](https://github.com/Dawnbu/LeafNote/releases/latest/download/latest.json).
