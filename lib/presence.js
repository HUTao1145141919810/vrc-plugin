// 在线痕迹
//
// VRChat 只给 last_login，那是「这一次登录的时刻」，不是「下线的时刻」：
// 三点上线、一点下线的人，last_login 依然停在三点。所以离线好友的「最后在线」
// 只能靠机器人自己记——每次看到他在线就把此刻写进去，下次离线时优先用这份记录，
// 比拿登录时间冒充在线时间准。
import fs from 'fs'
import path from 'path'
import { DATA_DIR } from './config.js'

const FILE = path.join(DATA_DIR, 'presence.json')
const MAX_ENTRIES = 5000
const SAVE_DELAY = 3000
const TOUCH_INTERVAL = 60 * 1000 // 一分钟内重复看到同一个人不重复落盘

let store = null
let dirty = false
let timer = null

function load() {
  if (store) return store
  store = new Map()
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    for (const [id, at] of Object.entries(raw)) {
      const ms = Number(at)
      if (id && ms > 0) store.set(id, ms)
    }
  } catch {
    /* 文件不存在或内容坏掉，从空的开始记 */
  }
  return store
}

function flush() {
  timer = null
  if (!dirty || !store) return
  dirty = false
  try {
    let entries = [...store.entries()].sort((a, b) => b[1] - a[1])
    if (entries.length > MAX_ENTRIES) {
      entries = entries.slice(0, MAX_ENTRIES)
      store = new Map(entries)
    }
    fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(entries)), 'utf8')
  } catch (err) {
    // Yunzai 的 logger 是全局注入的，脱离云崽单跑时不存在
    if (typeof logger !== 'undefined') logger.warn(`[vrc-plugin] 写入 presence.json 失败：${err.message}`)
  }
}

function schedule() {
  if (timer) return
  timer = setTimeout(flush, SAVE_DELAY)
  timer.unref?.()
}

/** 记一次「此刻看到他在线」 */
export function touchOnline(userId, at = Date.now()) {
  if (!userId) return
  const map = load()
  if (at - (map.get(userId) || 0) < TOUCH_INTERVAL) return
  map.set(userId, at)
  dirty = true
  schedule()
}

/** 最后一次观测到在线的时间（毫秒）；没记录过返回 0 */
export function lastSeenAt(userId) {
  if (!userId) return 0
  return load().get(userId) || 0
}

/** 进程退出前把没写完的刷下去 */
export function flushPresence() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  flush()
}
