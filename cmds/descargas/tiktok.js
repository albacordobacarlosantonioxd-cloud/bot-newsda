import { apiSucceeded, evoGet, extractMediaItem, extractMediaUrl } from '../../core/evogb.js'

const TIKTOK_REGEX = /https?:\/\/(?:www\.|vm\.|vt\.|m\.)?tiktok\.com\/[^\s]+/i

const handler = async (m, { conn, text, usedPrefix, command }) => {
    const rawText = text?.trim() || m.quoted?.text || ''
    const urlMatch = rawText.match(TIKTOK_REGEX)

    if (!urlMatch) {
        return m.reply(`📥 Ingresa un enlace válido de TikTok.\nEjemplo: ${usedPrefix + command} https://www.tiktok.com/...`)
    }

    const endpoint = ['tiktokv2', 'tt2'].includes(command) ? '/dl/tiktokv2' : '/dl/tiktok'

    try {
        const data = await evoGet(endpoint, { url: urlMatch[0] })
        if (!apiSucceeded(data)) return m.reply('⚠️ No se pudo descargar ese TikTok.')

        const video = extractMediaItem(data)
        const videoUrl = extractMediaUrl(data)
        if (!videoUrl) return m.reply('⚠️ La API no devolvió un enlace de video.')

        await conn.sendMessage(m.chat, {
            video: { url: videoUrl },
            caption: `🎬 *TikTok*\n${video?.title || video?.description || ''}`.trim(),
            mimetype: video?.mimetype || 'video/mp4'
        }, { quoted: m })
    } catch (e) {
        console.error(e)
        return m.reply('⚠️ Error al conectar con Evo para descargar TikTok.')
    }
}

handler.help = ['tiktok <enlace>', 'tiktokv2 <enlace>']
handler.tags = ['descargas']
handler.command = ['tiktok', 'tt', 'tk', 'tiktokv2', 'tt2']

export default handler
