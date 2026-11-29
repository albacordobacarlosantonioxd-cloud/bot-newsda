import { generateBratSticker } from '../../core/brat.js'

const handler = async (m, { conn, text, usedPrefix, command }) => {
    const prompt = String(text || '').trim()
    if (!prompt) return m.reply(`Escribe el texto para crear el sticker Brat.\nEjemplo: ${usedPrefix + command} Charly`)

    try {
        const stickerBuffer = await generateBratSticker(prompt, false)
        await conn.sendMessage(m.chat, { sticker: stickerBuffer, isAnimated: false }, { quoted: m })
    } catch (error) {
        console.error('[BRAT]', error)
        return m.reply('No se pudo crear el sticker Brat.')
    }
}

handler.help = ['brat <texto>', 'btrat <texto>']
handler.tags = ['stickers']
handler.command = ['brat', 'btrat']

export default handler
