import { addExperience } from '../../core/system/initdb.js'

const ADVENTURE_COOLDOWN = 15 * 60 * 1000
const MAX_BALANCE = Number.MAX_SAFE_INTEGER
const amountFrom = value => {
    const amount = Number(value)
    return Number.isSafeInteger(amount) && amount > 0 ? amount : null
}

function ensureRpgUser(user) {
    if (!Number.isSafeInteger(user.money) || user.money < 0) user.money = 0
    if (!Number.isSafeInteger(user.bank) || user.bank < 0) user.bank = 0
    if (!Number.isSafeInteger(user.rpgHealth) || user.rpgHealth < 0 || user.rpgHealth > 100) user.rpgHealth = 100
    if (!Number.isSafeInteger(user.lastAdventure) || user.lastAdventure < 0) user.lastAdventure = 0
    if (!user.inventory || typeof user.inventory !== 'object' || Array.isArray(user.inventory)) user.inventory = {}
}

const handler = async (m, { user, command, text }) => {
    ensureRpgUser(user)
    const action = String(command || '').toLowerCase()
    const [subcommand, rawAmount] = String(text || '').trim().split(/\s+/).filter(Boolean)
    const amount = amountFrom(rawAmount)

    if (['bank', 'banco', 'banco2', 'banco3'].includes(action)) {
        const operation = String(subcommand || '').toLowerCase()
        if (!operation) {
            return m.reply(`🏦 *BANCO*\nCartera: *${user.money.toLocaleString('es-MX')} coronas*\nBanco: *${user.bank.toLocaleString('es-MX')} coronas*\nUsa \`.bank depositar <cantidad>\` o \`.bank retirar <cantidad>\`.`)
        }
        if (!amount) return m.reply('Indica una cantidad entera mayor que cero.')
        if (['depositar', 'deposit', 'guardar'].includes(operation)) {
            if (user.money < amount) return m.reply('No tienes suficiente dinero en la cartera.')
            if (user.bank > MAX_BALANCE - amount) return m.reply('El saldo del banco alcanzó el límite.')
            user.money -= amount
            user.bank += amount
            return m.reply(`✅ Depositaste *${amount.toLocaleString('es-MX')} coronas*.`)
        }
        if (['retirar', 'withdraw', 'sacar'].includes(operation)) {
            if (user.bank < amount) return m.reply('No tienes suficiente dinero en el banco.')
            if (user.money > MAX_BALANCE - amount) return m.reply('El saldo de la cartera alcanzó el límite.')
            user.bank -= amount
            user.money += amount
            return m.reply(`✅ Retiraste *${amount.toLocaleString('es-MX')} coronas*.`)
        }
        return m.reply('Usa `.bank depositar <cantidad>` o `.bank retirar <cantidad>`.')
    }

    if (['comprarpocion', 'potion'].includes(action)) {
        const potionPrice = 300
        if (user.money < potionPrice) return m.reply('La poción cuesta 300 coronas y no tienes saldo suficiente.')
        user.money -= potionPrice
        user.inventory.tonico = (Number.isSafeInteger(user.inventory.tonico) && user.inventory.tonico > 0 ? user.inventory.tonico : 0) + 1
        return m.reply('🧪 Compraste un tónico. Usa `.curar` para recuperar salud.')
    }

    if (['curar', 'heal'].includes(action)) {
        if (user.rpgHealth >= 100) return m.reply('Ya tienes la salud al máximo.')
        if (!Number.isSafeInteger(user.inventory.tonico) || user.inventory.tonico < 1) {
            return m.reply('Necesitas un tónico. Cómpralo con `.comprarpocion`.')
        }
        user.inventory.tonico--
        if (!user.inventory.tonico) delete user.inventory.tonico
        user.rpgHealth = Math.min(100, user.rpgHealth + 30)
        return m.reply(`💚 Recuperaste salud. Ahora tienes *${user.rpgHealth}/100 HP*.`)
    }

    if (['aventura', 'adventure', 'explorar', 'explore', 'hunt', 'cazar', 'minar', 'mine'].includes(action)) {
        const now = Date.now()
        const remaining = ADVENTURE_COOLDOWN - (now - user.lastAdventure)
        if (remaining > 0) return m.reply(`⏳ Espera ${Math.ceil(remaining / 60000)} min antes de volver a explorar.`)
        if (user.rpgHealth < 20) return m.reply('Te falta salud para salir. Usa `.curar` después de comprar un tónico.')

        user.lastAdventure = now
        if (Math.random() < 0.25) {
            const damage = 10 + Math.floor(Math.random() * 16)
            user.rpgHealth = Math.max(0, user.rpgHealth - damage)
            return m.reply(`🌲 La expedición fue difícil y perdiste *${damage} HP*.\nSalud: *${user.rpgHealth}/100*. Puedes recuperarte con un tónico.`)
        }

        const reward = 100 + Math.floor(Math.random() * 201)
        if (user.money > MAX_BALANCE - reward) return m.reply('Tu cartera alcanzó el límite y no puede recibir más coronas.')
        user.money += reward
        addExperience(user, 20)
        return m.reply(`🧭 La expedición fue un éxito.\nGanaste *${reward} coronas* y *20 XP*.`)
    }

    return m.reply('*RPG*\n• `.bank` — consulta cartera y banco\n• `.bank depositar <cantidad>` / `.bank retirar <cantidad>`\n• `.aventura`, `.cazar` o `.minar` — explora y gana recompensas\n• `.comprarpocion` y `.curar` — compra un tónico y recupera salud')
}

handler.help = [
    'rpg',
    'bank', 'bank depositar <cantidad>', 'bank retirar <cantidad>',
    'aventura', 'explorar', 'cazar', 'minar', 'comprarpocion', 'curar'
]
handler.tags = ['perfil']
handler.command = [
    'rpg', 'menurpg', 'rpgmenu', 'menur',
    'bank', 'banco', 'banco2', 'banco3',
    'aventura', 'adventure', 'explorar', 'explore', 'hunt', 'cazar', 'minar', 'mine',
    'comprarpocion', 'potion', 'curar', 'heal'
]

export default handler
