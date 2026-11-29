const handler = async (m, { text, db, isOwner }) => {
    if (!isOwner) return m.reply('❌ Solo el propietario puede cambiar el guardado de estados.')

    const action = String(text || '').trim().toLowerCase()
    if (!['on', 'off', 'enable', 'disable'].includes(action)) {
        return m.reply('Usa `.statussaver on` o `.statussaver off`. Los estados se envían solo al privado del propietario.')
    }

    const enabled = action === 'on' || action === 'enable'
    db.settings.statusSaver = enabled
    return m.reply(`📥 Guardado de estados ${enabled ? 'activado' : 'desactivado'}. Los estados recibidos se enviarán a tu privado mientras esté activo.`)
}

handler.help = ['statussaver on/off']
handler.tags = ['owner']
handler.command = ['statussaver', 'estadosaver']
handler.owner = true

export default handler
