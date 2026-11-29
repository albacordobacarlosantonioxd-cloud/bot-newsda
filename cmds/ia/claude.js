import { apiSucceeded, evoGet } from '../../core/evogb.js'

var handler = async (m, { conn, text, usedPrefix, command }) => {
    let query = text ? text.trim() : (m.quoted?.text || null)
    if (!query) return m.reply(`✨ *Escribe tu consulta*\n\n> *Ejemplo:* ${usedPrefix + command} ¿Cómo hacer un bot de WhatsApp?`)

    try {
        const data = await evoGet('/ai/claude', { text: query })

        if (!apiSucceeded(data) || typeof data.result !== 'string' || !data.result.trim()) {
            return m.reply('*Sin respuesta del servidor.*')
        }

        await conn.sendMessage(m.chat, { text: data.result }, { quoted: m })
    } catch (e) {
        console.error(e)
        m.reply('*Error de conexión con Evo.*')
    }
}

handler.help = ['claude', 'clau']
handler.tags = ['ai']
handler.command = ['claude', 'clau']

export default handler
