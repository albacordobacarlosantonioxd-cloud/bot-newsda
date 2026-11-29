import { addStickerMetadata } from '../../core/stickers.js'

const handler = async (m, { conn, text }) => {
    const quoted = m.quoted || m
    const mime = quoted.mimetype || quoted.msg?.mimetype || ''
    if (quoted.type !== 'stickerMessage' && mime !== 'image/webp') {
        return m.reply('Responde a un sticker con `.wm [paquete] | [autor]`.')
    }

    const [rawPackname, rawAuthor] = String(text || '').split('|')
    const packname = rawPackname.trim() || 'Charly Bot'
    const author = String(rawAuthor || '').trim() || 'Charly Developer'
    if (packname.length > 50 || author.length > 50) {
        return m.reply('El nombre del paquete y del autor deben tener como máximo 50 caracteres.')
    }

    try {
        const media = await quoted.download()
        const sticker = await addStickerMetadata(media, packname, author)
        await conn.sendMessage(m.chat, { sticker }, { quoted: m })
    } catch (error) {
        console.error('[WATERMARK] No se pudo actualizar el sticker:', error.message)
        return m.reply('No pude cambiar los datos de ese sticker.')
    }
}

handler.help = ['wm [paquete] | [autor] (responde a un sticker)']
handler.tags = ['stickers']
handler.command = ['wm', 'take', 'robar']

export default handler
