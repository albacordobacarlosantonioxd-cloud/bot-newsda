const choices = ['piedra', 'papel', 'tijera']
const aliases = new Map([
    ['piedra', 'piedra'], ['rock', 'piedra'],
    ['papel', 'papel'], ['paper', 'papel'],
    ['tijera', 'tijera'], ['tijeras', 'tijera'], ['scissors', 'tijera']
])

export function playPpt(choice, random = Math.random) {
    const player = aliases.get(String(choice || '').trim().toLowerCase())
    if (!player) return null
    const bot = choices[Math.floor(random() * choices.length)]
    const result = player === bot
        ? 'empate'
        : (player === 'piedra' && bot === 'tijera')
            || (player === 'papel' && bot === 'piedra')
            || (player === 'tijera' && bot === 'papel')
            ? 'ganaste'
            : 'perdiste'
    return { player, bot, result }
}

const handler = async (m, { text }) => {
    const result = playPpt(text)
    if (!result) return m.reply('Elige piedra, papel o tijera. Ejemplo: `.ppt piedra`.')
    return m.reply(`Tú: *${result.player}* · Bot: *${result.bot}*\n${result.result === 'ganaste' ? '🎉 ¡Ganaste!' : result.result === 'empate' ? '🤝 Empate.' : '🤖 Esta vez ganó el bot.'}`)
}

handler.help = ['ppt <piedra|papel|tijera>']
handler.tags = ['interaccion']
handler.command = ['ppt']

export default handler
