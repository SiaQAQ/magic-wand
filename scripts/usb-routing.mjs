export function pickQuest(list, wanted) {
  const available = list.split(/\r?\n/).filter(s=>/^\S+\s+device\b/.test(s))
  const candidates = wanted ? available.filter(line=>line.split(/\s/)[0]===wanted) :
    available.filter(line=>/model:\S*(quest|oculus)/i.test(line))
  if (candidates.length!==1) {
    throw Error('未找到唯一已授权的 Quest。请用 USB 连接、开启开发者模式并在头显中允许调试。多台设备请设置 ANDROID_SERIAL。')
  }
  return candidates[0].split(/\s/)[0]
}

export function ensureReverse(adb, serial, tcp) {
  const onDevice = (...args) => adb('-s',serial,...args)
  const mappings = onDevice('reverse','--list').split(/\r?\n/).map(x=>x.split(/\s+/))
  const previous = mappings.find(row=>row.at(-2)===tcp)
  if (previous && previous.at(-1)!==tcp) throw Error('头显的端口已有其他转发，已保留原配置。')
  if (!previous) onDevice('reverse','--no-rebind',tcp,tcp)
  return !previous
}
