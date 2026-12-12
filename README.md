# TalosLLM

A cross-platform desktop application for running local LLMs, built with Electron, React, TypeScript, and [`node-llama-cpp`](https://github.com/withcatai/node-llama-cpp).

![TalosLLM Interface](resources/Screenshot_20261212_102418.png)

## Download

Get the latest release for your platform:

| Platform | Package | Download |
| --- | --- | --- |
| **Windows** | Installer (`.exe`) | [talosllm-setup.exe](https://github.com/mohamedrxo/talosllm/releases/latest/download/talosllm-setup.exe) |
| **macOS** | Universal Disk Image (`.dmg`) | [talosllm.dmg](https://github.com/mohamedrxo/talosllm/releases/latest/download/talosllm.dmg) |
| **Linux** | AppImage (`.AppImage`) | [talosllm.AppImage](https://github.com/mohamedrxo/talosllm/releases/latest/download/talosllm.AppImage) |
| **Linux (Debian / Ubuntu)** | Debian Package (`.deb`) | [talosllm.deb](https://github.com/mohamedrxo/talosllm/releases/latest/download/talosllm.deb) |

You can also view all versions on the [GitHub Releases](https://github.com/mohamedrxo/talosllm/releases) page.

> **Linux AppImage note:** Make the file executable before running:
> ```bash
> chmod +x talosllm.AppImage
> ./talosllm.AppImage
> ```

## Features

- **Local LLM Inference** — Run local GGUF models directly on your machine via `node-llama-cpp`.
- **Hugging Face Integration** — Browse and download models directly inside the app.
- **Rich Markdown Rendering** — GitHub Flavored Markdown and syntax-highlighted code blocks.
- **System Monitoring** — Live hardware/system resource stats while running models.

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) 20 or later
- npm

### Install

```bash
npm install
```

### Run in Development Mode

```bash
npm run dev
```

### Typecheck, Lint & Format

```bash
npm run typecheck
npm run lint
npm run format
```

## Building Locally

```bash
# Windows (NSIS installer -> dist/talosllm-setup.exe)
npm run build:win

# macOS (Universal DMG -> dist/talosllm.dmg)
npm run build:mac

# Linux (AppImage & .deb -> dist/talosllm.AppImage, dist/talosllm.deb)
npm run build:linux
```

## Automated Releases

Multi-platform builds are automated with GitHub Actions ([`.github/workflows/release.yml`](.github/workflows/release.yml)).

Publishing a new GitHub Release automatically builds and attaches:
- `talosllm-setup.exe` (`windows-latest`)
- `talosllm.dmg` (`macos-latest`, universal `x64` + `arm64`)
- `talosllm.AppImage` and `talosllm.deb` (`ubuntu-22.04`)
