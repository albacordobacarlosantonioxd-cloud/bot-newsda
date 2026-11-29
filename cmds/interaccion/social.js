const normalize = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const monthNumbers = new Map([
    ['enero', 1], ['febrero', 2], ['marzo', 3], ['abril', 4],
    ['mayo', 5], ['junio', 6], ['julio', 7], ['agosto', 8],
    ['septiembre', 9], ['setiembre', 9], ['octubre', 10],
    ['noviembre', 11], ['diciembre', 12]
])

const samples = {
    meme: [
        'Yo: hoy sí me duermo temprano. También yo a las 3 a. m.: ¿y si reorganizo toda mi vida?',
        'Mi batería al 1%: todavía puedo. Yo con 99%: necesito cargar el teléfono.',
        'Plan perfecto: hacer una lista de pendientes y sentir que ya avancé.'
    ],
    verdad: [
        '¿Qué canción podrías escuchar muchas veces sin cansarte?',
        '¿Cuál es una comida que siempre te mejora el día?',
        '¿Qué habilidad te gustaría aprender este año?'
    ],
    reto: [
        'Manda un emoji que describa tu día.',
        'Escribe algo amable para alguien del grupo.',
        'Comparte el nombre de una canción que recomiendes.'
    ],
    facto: [
        'Los pulpos tienen tres corazones.',
        'Un día en Venus dura más que un año en Venus.',
        'Las nutrias marinas suelen tomarse de las patas mientras descansan.'
    ],
    personalidad: [
        'Tu aura de hoy: creatividad con una pizca de caos organizado.',
        'Tu personalidad del día: explorador que siempre encuentra un buen plan.',
        'Tu energía de hoy: protagonista amable que resuelve problemas.'
    ]
}

const emotions = {
    cry: '🥲 Hoy toca desahogarse un poquito. Mañana será otro día.',
    laugh: '😂 Una buena risa siempre ayuda.',
    scared: '😨 Algo te tomó por sorpresa.',
    sleep: '😴 Modo descanso activado.',
    dance: '💃 ¡Que empiece el baile!',
    drunk: '🥴 Estado: necesita agua y una buena siesta.',
    hello: '👋 ¡Hola! Qué gusto verte por aquí.'
}

function parseBirthday(value) {
    const text = normalize(value).trim()
    const numeric = text.match(/^(\d{1,2})[/-](\d{1,2})$/)
    if (numeric) return { day: Number(numeric[1]), month: Number(numeric[2]) }

    const words = text.match(/^(\d{1,2})\s*(?:de\s*)?([a-z]+)$/)
    const month = words && monthNumbers.get(words[2])
    return month ? { day: Number(words[1]), month } : null
}

export function getZodiacSign(value) {
    const date = parseBirthday(value)
    if (!date || date.day < 1 || date.day > 31) return null
    const { day, month } = date

    if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Aries'
    if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Tauro'
    if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Géminis'
    if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Cáncer'
    if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leo'
    if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgo'
    if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra'
    if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Escorpio'
    if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'Sagitario'
    if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricornio'
    if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Acuario'
    if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return 'Piscis'
    return null
}

const choose = values => values[Math.floor(Math.random() * values.length)]
const getTarget = m => m.mentionedJid?.[0] || m.quoted?.sender || ''

const handler = async (m, { conn, command, text, user, participants = [] }) => {
    const action = String(command || '').toLowerCase()
    if (['hug', 'abrazar', 'pat', 'acariciar'].includes(action)) {
        const target = getTarget(m)
        if (!target.includes('@')) return m.reply(`Etiqueta o responde a alguien. Ejemplo: .${action} @usuario`)
        const verb = ['hug', 'abrazar'].includes(action) ? 'le dio un abrazo a' : 'le dio una palmadita amistosa a'
        return conn.sendMessage(m.chat, {
            text: `✨ @${m.sender.split('@')[0]} ${verb} @${target.split('@')[0]}.`,
            mentions: [m.sender, target]
        }, { quoted: m })
    }

    if (['amigorandom', 'amistad'].includes(action)) {
        if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')
        const candidates = [...new Set(participants
            .map(participant => participant?.id || participant?.jid || participant?.lid)
            .filter(jid => typeof jid === 'string' && jid.includes('@') && jid !== m.sender))]
        if (!candidates.length) return m.reply('No encontré a otro miembro para elegir.')
        const target = choose(candidates)
        return conn.sendMessage(m.chat, {
            text: `🤝 Amistad al azar: @${m.sender.split('@')[0]} y @${target.split('@')[0]} podrían llevarse bien.`,
            mentions: [m.sender, target]
        }, { quoted: m })
    }

    if (action === 'zodiac') {
        const sign = getZodiacSign(text || user?.birth)
        if (!sign) return m.reply('Indica tu cumpleaños como `.zodiac 15/10` o guárdalo con `.setbirth 15 de Octubre`.')
        return m.reply(`♈ Tu signo zodiacal es *${sign}*.`)
    }

    if (samples[action]) return m.reply(`✨ ${choose(samples[action])}`)
    if (emotions[action]) return m.reply(emotions[action])
    return m.reply('No encontré esa interacción.')
}

handler.help = [
    'meme', 'hug @usuario', 'pat @usuario', 'cry', 'laugh', 'scared',
    'sleep', 'dance', 'drunk', 'hello', 'verdad', 'reto', 'facto',
    'personalidad', 'zodiac <fecha>', 'amigorandom'
]
handler.tags = ['interaccion']
handler.command = [
    'meme', 'memes', 'hug', 'abrazar', 'pat', 'acariciar',
    'cry', 'llorar', 'laugh', 'reirse', 'scared', 'asustada',
    'sleep', 'dormir', 'dance', 'bailar', 'drunk', 'borracho',
    'hello', 'hola', 'verdad', 'reto', 'facto', 'personalidad',
    'zodiac', 'amigorandom', 'amistad'
]

export default handler
