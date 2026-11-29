const handler = async (m, { text, chat, isAdmins, isOwner }) => {
    if (!isAdmins && !isOwner) return m.reply('❌ Solo los admins pueden usar esto.')

    const action = String(text || '').trim().toLowerCase()
    if (!action) return m.reply('Usa *.nsfw on* para activar o *.nsfw off* para desactivar.')

    if (action === 'on' || action === 'enable') {
        chat.nsfw = true
        return m.reply('🔞 *Modo NSFW ACTIVADO en este grupo.*')
    } else if (action === 'off' || action === 'disable') {
        chat.nsfw = false
        return m.reply('🛡️ *Modo NSFW DESACTIVADO en este grupo.*')
    }

    return m.reply('❌ Opción no válida. Usa *.nsfw on* u *.nsfw off*.')
}

handler.help = ['nsfw on', 'nsfw off']
handler.tags = ['group']
handler.command = ['nsfw']
handler.group = true
handler.admin = true

export default handler
