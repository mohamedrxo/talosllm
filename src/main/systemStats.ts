import os from 'os'

export interface SystemStats {
  cpuPercent: number
  ramUsedBytes: number
  ramTotalBytes: number
  ramPercent: number
}

interface CpuSnapshot {
  idle: number
  total: number
}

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

export function getSystemStats(): SystemStats {
  const current = takeCpuSnapshot()
  const totalDiff = current.total - prevSnapshot.total
  const idleDiff = current.idle - prevSnapshot.idle
  prevSnapshot = current

  const cpuPercent =
    totalDiff > 0
      ? Math.min(100, Math.max(0, Math.round(((totalDiff - idleDiff) / totalDiff) * 100)))
      : 0

  const ramTotalBytes = os.totalmem()
  const ramFreeBytes = os.freemem()
  const ramUsedBytes = Math.max(0, ramTotalBytes - ramFreeBytes)
  const ramPercent = ramTotalBytes > 0 ? Math.round((ramUsedBytes / ramTotalBytes) * 100) : 0

  return {
    cpuPercent,
    ramUsedBytes,
    ramTotalBytes,
    ramPercent
  }
}
