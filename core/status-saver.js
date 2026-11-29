import { downloadMediaMessage } from '@whiskeysockets/baileys'

const silentLogger = { info: () => {}, error: () => {}, warn: () => {} }
const forwardedIds = new Set()

function unwrapMessage(message) {
    let content = message || {}
    for (let depth = 0; depth < 6; depth++) {
        const wrapped = content.ephemeralMessage?.message
            || content.viewOnceMessageV2?.message
            || content.viewOnceMessageV2Extension?.message
            || content.viewOnceMessage?.message
            || content.documentWithCaptionMessage?.message
        if (!wrapped) break
        content = wrapped
    }
    return content
}

function getStatusPayload(content, media) {
    const entry = Object.entries(content).find(([key]) => key !== 'messageContextInfo')
    if (!entry) return null

    const [type, message] = entry
    const caption = message?.caption || message?.text || ''
    if (type === 'imageMessage') return { image: media, ...(caption ? { caption } : {}) }
    if (type === 'videoMessage') return { video: media, ...(caption ? { caption } : {}) }
    if (type === 'audioMessage') return { audio: media, mimetype: message?.mimetype || 'audio/ogg; codecs=opus', ptt: message?.ptt || false }
    if (type === 'documentMessage') {
        return {
            document: media,
            mimetype: message?.mimetype || 'application/octet-stream',
            fileName: message?.fileName || 'estado',
            ...(caption ? { caption } : {})
        }
    }
    if (type === 'stickerMessage') return { sticker: media }

    const text = content.conversation || message?.text || caption
    return text ? { text } : null
}

function getOwnerJid(sock) {
    const jid = sock.user?.id || ''
    return jid.replace(/:\d+@/, '@')
}

export async function forwardStatus(sock, rawMessage, { download = downloadMediaMessage } = {}) {
    if (sock !== global.client || !global.db?.settings?.statusSaver) return false
    if (rawMessage?.key?.remoteJid !== 'status@broadcast' || rawMessage.key.fromMe || !rawMessage.message) return false

    const messageId = rawMessage.key.id
    if (messageId && forwardedIds.has(messageId)) return false
    const ownerJid = getOwnerJid(sock)
    if (!ownerJid) return false

    const content = unwrapMessage(rawMessage.message)
    const entry = Object.entries(content).find(([key]) => key !== 'messageContextInfo')
    if (!entry) return false

    const [type] = entry
    const isMedia = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'].includes(type)
    const media = isMedia
        ? await download(rawMessage, 'buffer', {}, {
            logger: silentLogger,
            reuploadRequest: sock.updateMediaMessage?.bind(sock)
        })
        : null
    const payload = getStatusPayload(content, media)
    if (!payload) return false

    const participant = rawMessage.key.participant || rawMessage.participant || ''
    const author = participant.split('@')[0].split(':')[0]
    const prefix = `📲 Estado recibido${author ? ` de ${author}` : ''}.`
    if (payload.caption) payload.caption = `${prefix}\n${payload.caption}`
    else if (payload.text) payload.text = `${prefix}\n${payload.text}`
    else await sock.sendMessage(ownerJid, { text: prefix })

    await sock.sendMessage(ownerJid, payload)
    if (messageId) {
        forwardedIds.add(messageId)
        if (forwardedIds.size > 1000) forwardedIds.delete(forwardedIds.values().next().value)
    }
    return true
}

export function resetStatusSaverState() {
    forwardedIds.clear()
}
