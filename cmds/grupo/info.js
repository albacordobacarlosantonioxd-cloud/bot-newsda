const handler = async (m, { conn }) => {
    if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')

    try {
        const metadata = await conn.groupMetadata(m.chat)
        const admins = metadata.participants.filter(participant =>
            participant.admin === 'admin' || participant.admin === 'superadmin'
        ).length
        const description = String(metadata.desc || '').trim()
        return m.reply(
            `👥 *${metadata.subject || 'Grupo'}*\n` +
            `Miembros: *${metadata.participants.length}*\n` +
            `Administradores: *${admins}*` +
            (description ? `\nDescripción: ${description}` : '')
        )
    } catch (error) {
        console.error('[GROUP INFO] No se pudo obtener la información del grupo:', error.message)
        return m.reply('No pude consultar la información del grupo. Inténtalo de nuevo más tarde.')
    }
}

handler.help = ['infogrupo']
handler.tags = ['group']
handler.command = ['infogrupo', 'groupinfo', 'gcinfo']
handler.group = true

export default handler
