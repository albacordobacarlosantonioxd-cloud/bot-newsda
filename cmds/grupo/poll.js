const MAX_OPTIONS = 12
const MAX_QUESTION_LENGTH = 256
const MAX_OPTION_LENGTH = 100

const handler = async (m, { conn, text, isAdmins, isOwner }) => {
    if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')
    if (!isAdmins && !isOwner) return m.reply('Solo administradores pueden crear encuestas.')

    const [question, ...rawOptions] = String(text || '').split('|')
    const name = String(question || '').trim()
    const values = rawOptions.map(option => option.trim()).filter(Boolean)

    if (!name || name.length > MAX_QUESTION_LENGTH) {
        return m.reply('Formato: `.encuesta Pregunta | opción 1 | opción 2`.')
    }
    if (values.length < 2 || values.length > MAX_OPTIONS) {
        return m.reply(`Indica entre 2 y ${MAX_OPTIONS} opciones separadas por |.`)
    }
    if (values.some(option => option.length > MAX_OPTION_LENGTH)) {
        return m.reply(`Cada opción debe tener como máximo ${MAX_OPTION_LENGTH} caracteres.`)
    }
    if (new Set(values.map(value => value.toLocaleLowerCase())).size !== values.length) {
        return m.reply('Las opciones de la encuesta deben ser diferentes.')
    }

    try {
        await conn.sendMessage(m.chat, {
            poll: { name, values, selectableCount: 1 }
        }, { quoted: m })
    } catch (error) {
        console.error('[POLL] No se pudo enviar la encuesta:', error.message)
        return m.reply('No pude crear la encuesta. Inténtalo de nuevo más tarde.')
    }
}

handler.help = ['encuesta <pregunta> | <opción 1> | <opción 2>']
handler.tags = ['group']
handler.command = ['encuesta', 'poll']
handler.group = true
handler.admin = true

export default handler
