import { convertStickerToPng } from '../../core/stickers.js'

const handler = async (m, { conn }) => {
    const quoted = m.quoted || m
    const mime = quoted.mimetype || quoted.msg?.mimetype || ''
    if (quoted.type !== 'stickerMessage' && mime !== 'image/webp') {
        return m.reply('Responde a un sticker con `.toimg` para convertirlo en imagen.')
    }

    try {
        const media = await quoted.download()
        const image = await convertStickerToPng(media)
        await conn.sendMessage(m.chat, { image, mimetype: 'image/png' }, { quoted: m })
    } catch (error) {
        console.error('[TOIMG] No se pudo convertir el sticker:', error.message)
        return m.reply('No pude convertir ese sticker en imagen.')
    }
}

handler.help = ['toimg (responde a un sticker)']
handler.tags = ['tools']
handler.command = ['toimg']

export default handler
