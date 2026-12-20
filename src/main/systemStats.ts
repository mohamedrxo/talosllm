import { execFile } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { promisify } from 'util'
import { llmService } from './llm'

const execFileAsync = promisify(execFile)

export interface SystemStats {
  cpuPercent: number
  gpuPercent: number | null
  gpuName?: string
  ramUsedBytes: number
  ramTotalBytes: number
  ramPercent: number
}

interface CpuSnapshot {
  idle: number
  total: number
}

interface GpuSample {
  percent: number
  name?: string
}

type GpuProvider = 'nvidia' | 'sysfs' | 'ioreg' | 'none'

const GPU_CMD_TIMEOUT_MS = 1200
const MAX_CONSECUTIVE_FAILURES = 3

let cachedProvider: GpuProvider | null = null
let cachedNvidiaBin = 'nvidia-smi'
let cachedGpuName: string | undefined
let lastGpuSample: GpuSample | null = null
let consecutiveFailures = 0

function takeCpuSnapshot(): CpuSnapshot {
  const cpus = os.cpus()
  let idle = 0
  let total = 0

  for (const cpu of cpus) {
    idle += cpu.times.idle
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq
  }

  return { idle, total }
}

let prevSnapshot: CpuSnapshot = takeCpuSnapshot()

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)))
}

async function queryNvidiaWithBin(bin: string): Promise<GpuSample | null> {
  try {
    const { stdout } = await execFileAsync(
      bin,
      ['--query-gpu=utilization.gpu,name', '--format=csv,noheader,nounits'],
      { timeout: GPU_CMD_TIMEOUT_MS, windowsHide: true }
    )
    const lines = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)

    let maxPercent: number | null = null
    let gpuName: string | undefined

    for (const line of lines) {
      const parts = line.split(',')
      const parsed = Number.parseFloat(parts[0]?.trim() ?? '')
      if (Number.isFinite(parsed)) {
        const clamped = clampPercent(parsed)
        if (maxPercent === null || clamped > maxPercent) {
          maxPercent = clamped
          const name = parts.slice(1).join(',').trim()
          if (name) {
            gpuName = name
          }
        }
      }
    }

    return maxPercent !== null ? { percent: maxPercent, name: gpuName } : null
  } catch {
    return null
  }
}

async function queryNvidia(): Promise<GpuSample | null> {
  const sample = await queryNvidiaWithBin(cachedNvidiaBin)
  if (sample) return sample

  if (process.platform === 'win32' && cachedNvidiaBin === 'nvidia-smi') {
    const fallbackBins = [
      'C:\\Windows\\System32\\nvidia-smi.exe',
      'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe'
    ]
    for (const bin of fallbackBins) {
      const fallbackSample = await queryNvidiaWithBin(bin)
      if (fallbackSample) {
        cachedNvidiaBin = bin
        return fallbackSample
      }
    }
  }

  return null
}

async function queryLinuxSysfs(): Promise<GpuSample | null> {
  if (process.platform !== 'linux') return null

  try {
    const drmDir = '/sys/class/drm'
    const entries = await fs.readdir(drmDir)
    const cardDirs = entries.filter((name) => /^card\d+$/.test(name))

    let maxPercent: number | null = null
    for (const card of cardDirs) {
      const busyPath = path.join(drmDir, card, 'device', 'gpu_busy_percent')
      try {
        const raw = await fs.readFile(busyPath, 'utf8')
        const parsed = Number.parseFloat(raw.trim())
        if (Number.isFinite(parsed)) {
          const clamped = clampPercent(parsed)
          if (maxPercent === null || clamped > maxPercent) {
            maxPercent = clamped
          }
        }
      } catch {
        // Card does not expose gpu_busy_percent
      }
    }

    return maxPercent !== null ? { percent: maxPercent } : null
  } catch {
    return null
  }
}

async function queryMacOsIoreg(): Promise<GpuSample | null> {
  if (process.platform !== 'darwin') return null

  try {
    const { stdout } = await execFileAsync(
      'ioreg',
      ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'],
      { timeout: GPU_CMD_TIMEOUT_MS }
    )
    const match =
      stdout.match(/"Device Utilization %"\s*=\s*(\d+)/) ??
      stdout.match(/"GPU Activity\(%\)"\s*=\s*(\d+)/)

    if (!match) return null

    const parsed = Number.parseFloat(match[1])
    if (!Number.isFinite(parsed)) return null

    const modelMatch = stdout.match(/"model"\s*=\s*"([^"]+)"/)
    return {
      percent: clampPercent(parsed),
      name: modelMatch?.[1]
    }
  } catch {
    return null
  }
}

async function queryGpuByProvider(provider: GpuProvider): Promise<GpuSample | null> {
  switch (provider) {
    case 'nvidia':
      return queryNvidia()
    case 'sysfs':
      return queryLinuxSysfs()
    case 'ioreg':
      return queryMacOsIoreg()
    case 'none':
      return null
  }
}

async function getGpuStats(): Promise<GpuSample | null> {
  if (cachedProvider === 'none') {
    return null
  }

  if (cachedProvider === null) {
    const compatibility = await llmService.getGpuCompatibility()
    if (!compatibility.compatible) {
      cachedProvider = 'none'
      return null
    }
    cachedGpuName = compatibility.deviceNames[0]

    const candidates: GpuProvider[] =
      process.platform === 'linux'
        ? ['nvidia', 'sysfs']
        : process.platform === 'darwin'
          ? ['nvidia', 'ioreg']
          : ['nvidia']

    for (const provider of candidates) {
      const sample = await queryGpuByProvider(provider)
      if (sample !== null) {
        cachedProvider = provider
        const normalized: GpuSample = {
          percent: sample.percent,
          name: sample.name ?? cachedGpuName
        }
        lastGpuSample = normalized
        consecutiveFailures = 0
        return normalized
      }
    }

    cachedProvider = 'none'
    return null
  }

  const sample = await queryGpuByProvider(cachedProvider)
  if (sample !== null) {
    const normalized: GpuSample = {
      percent: sample.percent,
      name: sample.name ?? cachedGpuName
    }
    lastGpuSample = normalized
    consecutiveFailures = 0
    return normalized
  }

  consecutiveFailures += 1
  if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    cachedProvider = 'none'
    lastGpuSample = null
    return null
  }

  return lastGpuSample
}

export async function getSystemStats(): Promise<SystemStats> {
  const current = takeCpuSnapshot()
  const totalDiff = current.total - prevSnapshot.total
  const idleDiff = current.idle - prevSnapshot.idle
  prevSnapshot = current

  const cpuPercent = totalDiff > 0 ? clampPercent(((totalDiff - idleDiff) / totalDiff) * 100) : 0

  const gpuSample = await getGpuStats()

  const ramTotalBytes = os.totalmem()
  const ramFreeBytes = os.freemem()
  const ramUsedBytes = Math.max(0, ramTotalBytes - ramFreeBytes)
  const ramPercent = ramTotalBytes > 0 ? Math.round((ramUsedBytes / ramTotalBytes) * 100) : 0

  return {
    cpuPercent,
    gpuPercent: gpuSample ? gpuSample.percent : null,
    gpuName: gpuSample?.name,
    ramUsedBytes,
    ramTotalBytes,
    ramPercent
  }
}
