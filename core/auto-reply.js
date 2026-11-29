const MAX_RULES = 20
const REPLY_COOLDOWN = 15_000
const replyTimes = new Map()
const prefixes = () => global.prefixes || ['.', '/', ',', '#']

export function normalizeAutoReplyText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLocaleLowerCase()
}

export function getAutoReplySettings(db, chatId) {
    if (!db.chats || typeof db.chats !== 'object' || Array.isArray(db.chats)) db.chats = {}
    const settings = db.chats[chatId] && typeof db.chats[chatId] === 'object'
        ? db.chats[chatId]
        : (db.chats[chatId] = {})

    if (typeof settings.autoReplyEnabled !== 'boolean') settings.autoReplyEnabled = false
    if (!Array.isArray(settings.autoReplyRules)) settings.autoReplyRules = []
    settings.autoReplyRules = settings.autoReplyRules
        .filter(rule => rule && typeof rule.keyword === 'string' && typeof rule.response === 'string')
        .slice(0, MAX_RULES)

    return settings
}

export async function processAutoReply(sock, message, db = global.db) {
    if (!db || !message || message.fromMe || !message.chat || !message.sender || !message.text) return false
    const text = String(message.text).trim()
    if (!text || prefixes().some(prefix => text.startsWith(prefix))) return false

    const settings = getAutoReplySettings(db, message.chat)
    if (!settings.autoReplyEnabled || !settings.autoReplyRules.length) return false

    const normalizedText = normalizeAutoReplyText(text)
    const matchedRule = settings.autoReplyRules.find(rule => {
        const keyword = normalizeAutoReplyText(rule.keyword)
        return keyword && normalizedText.includes(keyword)
    })
    if (!matchedRule) return false

    const cooldownKey = `${message.chat}:${message.sender}`
    const now = Date.now()
    if (now - (replyTimes.get(cooldownKey) || 0) < REPLY_COOLDOWN) return false

    await sock.sendMessage(message.chat, { text: matchedRule.response }, { quoted: message })
    replyTimes.set(cooldownKey, now)
    if (replyTimes.size > 5000) replyTimes.delete(replyTimes.keys().next().value)
    return true
}

export function resetAutoReplyState() {
    replyTimes.clear()
}

export const MAX_AUTO_REPLY_RULES = MAX_RULES
