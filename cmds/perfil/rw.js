import { createCharacterPortrait } from '../../core/character-art.js'

const ROLL_COOLDOWN = 15 * 60 * 1000
const ACTIVE_ROLL_LIFETIME = 10 * 60 * 1000

const characters = [
    { id: 'mira-vale', name: 'Mira Vale', title: 'Cartógrafa de senderos', rarity: 'Común', hair: [70, 47, 42], skin: [231, 183, 149], outfit: [47, 88, 125], accent: [243, 181, 85], background: [84, 146, 171] },
    { id: 'oren-finch', name: 'Oren Finch', title: 'Aprendiz de forja', rarity: 'Común', hair: [44, 44, 50], skin: [188, 132, 103], outfit: [91, 67, 82], accent: [223, 121, 82], background: [104, 81, 118] },
    { id: 'talia-moss', name: 'Talia Moss', title: 'Guardiana del vivero', rarity: 'Común', hair: [111, 69, 49], skin: [245, 204, 167], outfit: [47, 104, 80], accent: [157, 199, 110], background: [79, 136, 99] },
    { id: 'ren-sol', name: 'Ren Sol', title: 'Mensajero de la colina', rarity: 'Común', hair: [207, 151, 70], skin: [226, 173, 131], outfit: [56, 75, 120], accent: [255, 215, 103], background: [84, 113, 166] },
    { id: 'sena-rill', name: 'Sena Rill', title: 'Tejedora de mareas', rarity: 'Poco común', hair: [47, 94, 117], skin: [242, 194, 162], outfit: [44, 112, 137], accent: [103, 207, 203], background: [56, 122, 160] },
    { id: 'kael-ember', name: 'Kael Ember', title: 'Explorador de ceniza', rarity: 'Poco común', hair: [151, 61, 43], skin: [209, 146, 113], outfit: [94, 48, 48], accent: [247, 137, 71], background: [137, 70, 58] },
    { id: 'nori-wren', name: 'Nori Wren', title: 'Vigía del crepúsculo', rarity: 'Poco común', hair: [91, 79, 130], skin: [231, 183, 153], outfit: [58, 59, 96], accent: [179, 147, 226], background: [92, 82, 137] },
    { id: 'elara-quill', name: 'Elara Quill', title: 'Custodia de los archivos', rarity: 'Rara', hair: [218, 210, 183], skin: [245, 210, 179], outfit: [56, 82, 104], accent: [130, 216, 212], background: [68, 109, 135] },
    { id: 'dax-ironwood', name: 'Dax Ironwood', title: 'Maestro de las rutas', rarity: 'Rara', hair: [55, 62, 59], skin: [164, 111, 88], outfit: [70, 87, 67], accent: [220, 174, 87], background: [80, 112, 88] },
    { id: 'lyra-starling', name: 'Lyra Starling', title: 'Navegante celeste', rarity: 'Épica', hair: [91, 112, 173], skin: [246, 211, 185], outfit: [66, 66, 121], accent: [253, 221, 130], background: [76, 82, 150] }
]

function chooseCharacter() {
    const rarityChances = [
        { rarity: 'Común', chance: 60 },
        { rarity: 'Poco común', chance: 25 },
        { rarity: 'Rara', chance: 12 },
        { rarity: 'Épica', chance: 3 }
    ]
    let selection = Math.random() * 100
    const selectedRarity = rarityChances.find(({ chance }) => {
        selection -= chance
        return selection < 0
    })?.rarity || 'Común'
    const pool = characters.filter(character => character.rarity === selectedRarity)
    return pool[Math.floor(Math.random() * pool.length)]
}

function normalizeName(value) {
    return String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
}

const handler = async (m, { conn, user, chat, command, text, db }) => {
    const action = String(command || '').toLowerCase()
    if (!Array.isArray(user.claimedCharacters)) user.claimedCharacters = []
    if (!Number.isSafeInteger(user.lastRw) || user.lastRw < 0) user.lastRw = 0

    if (['rw', 'rollwaifu'].includes(action)) {
        const now = Date.now()
        if (chat.rwCurrent?.expiresAt > now && typeof chat.rwCurrent.id === 'string' && typeof chat.rwCurrent.name === 'string') {
            return m.reply(`🎴 Hay un personaje esperando reclamo: *${chat.rwCurrent.name}*. Usa *.claim ${chat.rwCurrent.name}*.`)
        }
        chat.rwCurrent = null

        if (now - user.lastRw < ROLL_COOLDOWN) {
            const minutes = Math.ceil((ROLL_COOLDOWN - (now - user.lastRw)) / 60000)
            return m.reply(`⏳ Podrás volver a usar .rw en *${minutes} minutos*.`)
        }

        const character = chooseCharacter()
        chat.rwCurrent = {
            id: character.id,
            name: character.name,
            expiresAt: now + ACTIVE_ROLL_LIFETIME
        }
        user.lastRw = now

        const caption = `🎴 *PERSONAJE ENCONTRADO*\n` +
            `👤 *${character.name}* — ${character.title}\n` +
            `✨ Rareza: *${character.rarity}*\n\n` +
            `Reclámalo en los próximos 10 minutos con:\n*.claim ${character.name}*`
        return conn.sendMessage(m.chat, {
            image: createCharacterPortrait(character),
            caption
        }, { quoted: m })
    }

    if (['claim', 'reclamar'].includes(action)) {
        const current = chat.rwCurrent
        if (!current || !Number.isSafeInteger(current.expiresAt) || current.expiresAt <= Date.now()) {
            chat.rwCurrent = null
            return m.reply('No hay ningún personaje disponible. Usa *.rw* para encontrar uno.')
        }
        if (!String(text || '').trim()) return m.reply(`Para reclamarlo, escribe *.claim ${current.name}*.`)
        if (normalizeName(text) !== normalizeName(current.name)) {
            return m.reply('Ese no es el nombre del personaje disponible. Revisa el último .rw.')
        }
        if (user.claimedCharacters.includes(current.id)) {
            return m.reply('Ya tienes este personaje en tu colección.')
        }

        const character = characters.find(entry => entry.id === current.id)
        if (!character) return m.reply('No pude encontrar los datos del personaje disponible.')

        user.claimedCharacters.push(character.id)
        chat.rwCurrent = null
        return m.reply(`✅ Reclamaste a *${character.name}* (${character.rarity}). Usa *.myclaims* para ver tu colección.`)
    }

    if (['myclaims', 'coleccion', 'mywaifus', 'miswaifus'].includes(action)) {
        const owned = characters.filter(character => user.claimedCharacters.includes(character.id))
        if (!owned.length) return m.reply('Aún no tienes personajes. Busca uno con *.rw*.')
        const list = owned.map(character => `• *${character.name}* — ${character.rarity}`).join('\n')
        return m.reply(`📚 *TU COLECCIÓN* (${owned.length})\n${list}`)
    }

    if (action === 'listawaifus') {
        const list = characters.map(character => `• *${character.name}* — ${character.rarity}`).join('\n')
        return m.reply(`🎴 *PERSONAJES DISPONIBLES*\n${list}`)
    }

    if (['topwaifus', 'waifustop', 'waifusboard'].includes(action)) {
        const users = Object.entries(db?.users || {})
            .map(([jid, profile]) => ({
                jid,
                count: Array.isArray(profile?.claimedCharacters) ? profile.claimedCharacters.length : 0
            }))
            .filter(entry => entry.count > 0)
            .sort((a, b) => b.count - a.count)
            .slice(0, 10)
        if (!users.length) return m.reply('Todavía no hay colecciones para mostrar.')
        return conn.sendMessage(m.chat, {
            text: `🏆 *TOP COLECCIONES*\n${users.map((entry, index) => `${index + 1}. @${entry.jid.split('@')[0]} — ${entry.count}`).join('\n')}`,
            mentions: users.map(entry => entry.jid)
        }, { quoted: m })
    }
}

handler.help = ['rw', 'claim <nombre>', 'myclaims', 'listawaifus', 'topwaifus']
handler.tags = ['user']
handler.command = [
    'rw', 'rollwaifu', 'claim', 'reclamar',
    'myclaims', 'coleccion', 'mywaifus', 'miswaifus',
    'listawaifus', 'topwaifus', 'waifustop', 'waifusboard'
]
handler.group = true

export default handler
