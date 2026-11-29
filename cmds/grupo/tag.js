const normalizeJid = jid => typeof jid === 'string' ? jid.replace(/:\d+@/, '@') : ''

const handler = async (m, { conn, text, participants = [] }) => {
    const messageText = String(text || '').trim() || String(m.quoted?.text || '').trim()
    if (!messageText && !m.quoted) {
        return m.reply('✨ Escribe el mensaje que quieres taguear o responde a un mensaje.\n*Ejemplo:* .tag hola')
    }

    const mentions = [...new Set(participants
        .map(participant => normalizeJid(participant?.id || participant?.jid || participant?.lid))
        .filter(jid => jid.includes('@')))]
    if (!mentions.length) return m.reply('⚠️ No pude obtener los participantes del grupo para mencionarlos.')

    const quoted = m.quoted?.key && m.quoted?.message
        ? { key: m.quoted.key, message: m.quoted.message }
        : m

    try {
        await conn.sendMessage(m.chat, {
            text: messageText || '👥 Atención a todos.',
            mentions
        }, { quoted })
    } catch (error) {
        console.error('[TAG] No se pudo mencionar a los participantes:', error.message)
        await m.reply('⚠️ No se pudo realizar el tagueo.')
    }
}

handler.help = ['tag <texto>', 'tag (responde a un mensaje)']
handler.tags = ['group']
handler.command = ['tag', 'hidetag', 'h']
handler.group = true
handler.admin = true

export default handler
