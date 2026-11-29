const handler = async (m, { text, db, isOwner }) => {
    if (!isOwner) return m.reply('❌ Solo el propietario puede cambiar esta protección.')

    const action = String(text || '').trim().toLowerCase()
    if (!['on', 'off', 'enable', 'disable'].includes(action)) {
        return m.reply('Usa *.antiprivado on* o *.antiprivado off*.')
    }

    const enabled = action === 'on' || action === 'enable'
    db.settings.antiPrivate = enabled
    return m.reply(`🛡️ Antiprivado ${enabled ? 'activado' : 'desactivado'}.`)
}

handler.help = ['antiprivado on/off']
handler.tags = ['owner']
handler.command = ['antiprivado']
handler.owner = true

export default handler
