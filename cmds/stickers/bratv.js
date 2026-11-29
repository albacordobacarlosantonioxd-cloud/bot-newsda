import { generateBratSticker } from '../../core/brat.js'

const handler = async (m, { conn, text, usedPrefix, command }) => {
    const prompt = String(text || '').trim()
    if (!prompt) return m.reply(`Escribe el texto para crear el sticker animado.\nEjemplo: ${usedPrefix + command} Charly`)

    try {
        const stickerBuffer = await generateBratSticker(prompt, true)
        await conn.sendMessage(m.chat, { sticker: stickerBuffer, isAnimated: true }, { quoted: m })
    } catch (error) {
        console.error('[BRATV]', error)
        return m.reply('No se pudo crear el sticker Brat animado.')
    }
}

handler.help = ['bratv <texto>']
handler.tags = ['stickers']
handler.command = ['bratv']

export default handler