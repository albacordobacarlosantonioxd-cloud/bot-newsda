import { getGroupPermissionContext } from './group-permissions.js'
import { proto } from '@whiskeysockets/baileys'
import { isOwnerJid } from './owner.js'

const SPAM_WINDOW = 6000
const SPAM_LIMIT = 6
const CACHE_LIFETIME = 10 * 60 * 1000
const CACHE_LIMIT_PER_GROUP = 150
const CACHE_GROUP_LIMIT = 100
const WARNING_COOLDOWN = 30000
const spamWindows = new Map()
const deletedMessageCache = new Map()
const warningTimes = new Map()
const privateWarningTimes = new Map()

const linkPattern = /(?:https?:\/\/|www\.|wa\.me\/|chat\.whatsapp\.com\/|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?)/i
const subbotPromotionPattern = /\b(?:sub[\s-]?bots?|jadibots?|serbots?)\b.{0,100}(?:https?:\/\/|www\.|wa\.me\/|chat\.whatsapp\.com\/|pairing\s*code|c[oó]digo.{0,24}(?:vinculaci[oó]n|emparejamiento)|\b[A-Z0-9]{4}(?:-[A-Z0-9]{4}){1,3}\b)/i

function getBotJid(sock) {
    const id = sock.user?.id || ''
    return id.includes('@') ? id : `${id.split(':')[0]}@s.whatsapp.net`
}

async function isExemptAdmin(sock, chatId, sender) {
    if (isOwnerJid(sender, getBotJid(sock), global.owner)) return true
    const context = await getGroupPermissionContext(sock, chatId, sender, getBotJid(sock))
    if (context.metadataError) {
        console.error('[PROTECTIONS] No se pudo verificar permisos del grupo:', context.metadataError.message)
        return true
    }
    return context.isAdmin
}

function addSpamMessage(chatId, sender, now) {
    const key = `${chatId}:${sender}`
    const recent = (spamWindows.get(key) || []).filter(timestamp => now - timestamp < SPAM_WINDOW)
    recent.push(now)
    spamWindows.set(key, recent)
    if (spamWindows.size > 5000) spamWindows.delete(spamWindows.keys().next().value)
    return recent.length >= SPAM_LIMIT
}

function shouldWarn(chatId, sender, now) {
    const key = `${chatId}:${sender}`
    const lastWarning = warningTimes.get(key) || 0
    if (now - lastWarning < WARNING_COOLDOWN) return false
    warningTimes.set(key, now)
    if (warningTimes.size > 5000) warningTimes.delete(warningTimes.keys().next().value)
    return true
}

function cacheMessage(chatId, message, rawMessage, now) {
    if (!rawMessage.key?.id || !message?.type || typeof message.sender !== 'string') return
    let groupCache = deletedMessageCache.get(chatId)
    if (!groupCache) {
        groupCache = new Map()
        deletedMessageCache.set(chatId, groupCache)
    }
    if (deletedMessageCache.size > CACHE_GROUP_LIMIT) {
        deletedMessageCache.delete(deletedMessageCache.keys().next().value)
    }
    groupCache.set(rawMessage.key.id, { message, rawMessage, createdAt: now })
    for (const [id, entry] of groupCache) {
        if (now - entry.createdAt > CACHE_LIFETIME) groupCache.delete(id)
    }
    while (groupCache.size > CACHE_LIMIT_PER_GROUP) {
        groupCache.delete(groupCache.keys().next().value)
    }
}

async function deleteAndWarn(sock, message, rawMessage, reason) {
    try {
        await sock.sendMessage(message.chat, { delete: rawMessage.key })
    } catch (error) {
        console.error(`[PROTECTIONS] No se pudo borrar un mensaje (${reason}):`, error.message)
    }

    if (shouldWarn(message.chat, message.sender, Date.now())) {
        await sock.sendMessage(message.chat, {
            text: `🛡️ @${message.sender.split('@')[0]}, se eliminó tu mensaje por ${reason}.`,
            mentions: [message.sender]
        })
    }
}

function containsViewOnce(message) {
    let content = message
    for (let depth = 0; depth < 6 && content; depth++) {
        if (content.viewOnceMessage || content.viewOnceMessageV2 || content.viewOnceMessageV2Extension) return true
        content = content.ephemeralMessage?.message || content.documentWithCaptionMessage?.message
    }
    return false
}

export async function moderateGroupMessage(sock, message, rawMessage) {
    if (!message?.isGroup || message.fromMe) return false
    const chat = global.db?.chats?.[message.chat]
    if (!chat) return false

    const now = Date.now()
    const content = String(message.text || message.body || '')
    let reason = ''

    if (chat.antiSpam && addSpamMessage(message.chat, message.sender, now)) {
        reason = 'envío repetido de mensajes'
        spamWindows.set(`${message.chat}:${message.sender}`, [])
    } else if (chat.antiLink && linkPattern.test(content)) {
        reason = 'publicación de enlaces'
    } else if (chat.antiSubBots && subbotPromotionPattern.test(content)) {
        reason = 'promoción de subbots o códigos de vinculación'
    } else if (chat.antiViewOnce && containsViewOnce(rawMessage.message)) {
        reason = 'envío de contenido de una sola visualización'
    }

    if (reason) {
        if (await isExemptAdmin(sock, message.chat, message.sender)) return false
        await deleteAndWarn(sock, message, rawMessage, reason)
        return true
    }

    if (chat.antiDelete) cacheMessage(message.chat, message, rawMessage, now)
    return false
}

function messageText(message) {
    if (typeof message.text === 'string' && message.text) return message.text
    const mediaCaption = message.msg?.caption
    return typeof mediaCaption === 'string' ? mediaCaption : ''
}

export async function restoreDeletedGroupMessage(sock, rawMessage) {
    const protocolMessage = rawMessage.message?.protocolMessage
    if (protocolMessage?.type !== proto.Message.ProtocolMessage.Type.REVOKE) return false

    const chatId = rawMessage.key?.remoteJid
    if (!chatId?.endsWith('@g.us')) return false
    if (rawMessage.key?.fromMe) return true

    const originalId = protocolMessage.key?.id
    const groupCache = deletedMessageCache.get(chatId)
    const cached = groupCache?.get(originalId)
    groupCache?.delete(originalId)
    if (!global.db?.chats?.[chatId]?.antiDelete) return false
    if (!cached) return true

    const { message } = cached
    const sender = message.sender
    const mention = `@${sender.split('@')[0]}`
    const text = messageText(message)
    const caption = `🗑️ Mensaje eliminado de ${mention}${text ? `:\n${text}` : '.'}`
    const mentions = [sender]

    if (['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'].includes(message.type)) {
        try {
            const media = await message.download()
            if (message.type === 'audioMessage' || message.type === 'stickerMessage') {
                await sock.sendMessage(chatId, { text: caption, mentions })
                const payload = message.type === 'audioMessage'
                    ? { audio: media, mimetype: message.msg.mimetype || 'audio/ogg; codecs=opus', ptt: message.msg.ptt || false }
                    : { sticker: media }
                await sock.sendMessage(chatId, payload)
            } else {
                const payload = message.type === 'imageMessage'
                    ? { image: media, caption, mentions }
                    : message.type === 'videoMessage'
                        ? { video: media, caption, mentions }
                        : { document: media, mimetype: message.msg.mimetype || 'application/octet-stream', fileName: message.msg.fileName || 'archivo-recuperado', caption, mentions }
                await sock.sendMessage(chatId, payload)
            }
            return true
        } catch (error) {
            console.error('[PROTECTIONS] No se pudo recuperar el medio eliminado:', error.message)
            await sock.sendMessage(chatId, { text: `${caption}\n(No se pudo recuperar el archivo multimedia.)`, mentions })
            return true
        }
    }

    await sock.sendMessage(chatId, { text: caption, mentions })
    return true
}

export async function restrictPrivateMessages(sock, message) {
    if (message.isGroup || message.fromMe || !global.db?.settings?.antiPrivate) return false
    if (isOwnerJid(message.sender, getBotJid(sock), global.owner)) return false

    const now = Date.now()
    const lastWarning = privateWarningTimes.get(message.sender) || 0
    if (now - lastWarning >= WARNING_COOLDOWN) {
        privateWarningTimes.set(message.sender, now)
        if (privateWarningTimes.size > 5000) privateWarningTimes.delete(privateWarningTimes.keys().next().value)
        await sock.sendMessage(message.chat, { text: 'El bot no recibe mensajes privados en este momento.' })
    }
    return true
}

export function resetProtectionState() {
    spamWindows.clear()
    deletedMessageCache.clear()
    warningTimes.clear()
    privateWarningTimes.clear()
}
