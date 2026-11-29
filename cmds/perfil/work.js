import { addExperience } from '../../core/system/initdb.js'

const WORK_COOLDOWN = 10 * 60 * 1000
const DAILY_COOLDOWN = 24 * 60 * 60 * 1000
const ORDER_CHANGE_COST = 2000
const MAX_QUANTITY = 50

const orders = [
    { id: 'alba', name: 'Orden del Alba', perk: 'daily', bonus: 0.1, perkLabel: '+10% en recompensa diaria' },
    { id: 'brasa', name: 'Orden de la Brasa', perk: 'work', bonus: 0.1, perkLabel: '+10% en trabajos' },
    { id: 'marea', name: 'Orden de la Marea', perk: 'discount', bonus: 0.1, perkLabel: '10% de descuento en tienda' },
    { id: 'viento', name: 'Orden del Viento', perk: 'sell', bonus: 0.1, perkLabel: '+10% al vender' },
    { id: 'roble', name: 'Orden del Roble', perk: 'daily', bonus: 0.15, perkLabel: '+15% en recompensa diaria' },
    { id: 'prisma', name: 'Orden del Prisma', perk: 'work', bonus: 0.15, perkLabel: '+15% en trabajos' },
    { id: 'umbral', name: 'Orden del Umbral', perk: 'sell', bonus: 0.15, perkLabel: '+15% al vender' }
]

const shopItems = [
    { id: 'tonico', name: 'Tónico menor', price: 300, sellPrice: 120 },
    { id: 'cristal', name: 'Cristal arcano', price: 750, sellPrice: 300 },
    { id: 'mineral', name: 'Mineral estelar', price: 1000, sellPrice: 400 },
    { id: 'mapa', name: 'Mapa antiguo', price: 500, sellPrice: 200 },
    { id: 'reliquia', name: 'Reliquia sellada', price: 3000, sellPrice: 1200 }
]

const orderById = new Map(orders.map(order => [order.id, order]))
const itemById = new Map(shopItems.map(item => [item.id, item]))
const safeInteger = value => Number.isSafeInteger(value) && value >= 0

function ensureEconomyUser(user) {
    if (!safeInteger(user.money)) user.money = 0
    if (!safeInteger(user.lastwork)) user.lastwork = 0
    if (!safeInteger(user.lastDaily)) user.lastDaily = 0
    if (!user.inventory || typeof user.inventory !== 'object' || Array.isArray(user.inventory)) user.inventory = {}
    if (!orderById.has(user.economyOrder)) user.economyOrder = ''

    for (const [itemId, quantity] of Object.entries(user.inventory)) {
        if (!itemById.has(itemId) || !safeInteger(quantity) || Number(quantity) === 0) {
            delete user.inventory[itemId]
        } else {
            user.inventory[itemId] = Number(quantity)
        }
    }
}

function getOrderBonus(user, perk) {
    const order = orderById.get(user.economyOrder)
    return order?.perk === perk ? order.bonus : 0
}

function formatCoins(amount) {
    return `${Math.floor(amount).toLocaleString('es-MX')} coronas`
}

function getRank(level) {
    if (level >= 200) return 'Leyenda'
    if (level >= 100) return 'Gran campeón'
    if (level >= 50) return 'Caballero'
    if (level >= 30) return 'Vanguardia'
    if (level >= 15) return 'Explorador'
    if (level >= 5) return 'Aspirante'
    return 'Novato'
}

function parseQuantity(value) {
    if (value === undefined) return 1
    const quantity = Number(value)
    return Number.isSafeInteger(quantity) && quantity > 0 && quantity <= MAX_QUANTITY ? quantity : null
}

function remainingTime(timestamp, cooldown) {
    const minutes = Math.ceil((cooldown - (Date.now() - timestamp)) / 60000)
    const hours = Math.floor(minutes / 60)
    const restMinutes = minutes % 60
    return hours ? `${hours} h ${restMinutes} min` : `${minutes} min`
}

const handler = async (m, { conn, user, db, command, text, args = [] }) => {
    ensureEconomyUser(user)
    const action = String(command || '').toLowerCase()
    const [firstArg, secondArg] = args.length
        ? args
        : String(text || '').trim().split(/\s+/).filter(Boolean)

    if (['balance', 'bal', 'saldo', 'money', 'mismonedas'].includes(action)) {
        const order = orderById.get(user.economyOrder)
        const rank = getRank(Math.max(0, Math.floor(Number(user.level) || 0)))
        return m.reply(
            `👛 *CARTERA*\n` +
            `💰 Saldo: *${formatCoins(user.money)}*\n` +
            `🏅 Rango: *${rank}*\n` +
            `🏰 Orden: *${order?.name || 'Sin orden'}*`
        )
    }

    if (['economy', 'economia'].includes(action)) {
        return m.reply(
            '*ECONOMÍA RPG*\n' +
            '• .balance — consulta tu saldo y rango\n' +
            '• .work — trabaja cada 10 minutos\n' +
            '• .daily — reclama tu recompensa cada 24 horas\n' +
            '• .order <id> — elige una de las siete órdenes\n' +
            '• .shop — consulta la tienda\n' +
            '• .buy <artículo> [cantidad] — compra artículos\n' +
            '• .inventory — consulta tu inventario\n' +
            '• .sell <artículo> [cantidad] — vende artículos\n' +
            '• .pay @usuario <cantidad> — transfiere coronas\n' +
            '• .richest — muestra el ranking de riqueza'
        )
    }

    if (['daily', 'diario'].includes(action)) {
        const now = Date.now()
        if (now - user.lastDaily < DAILY_COOLDOWN) {
            return m.reply(`⏳ Ya reclamaste tu recompensa. Vuelve en *${remainingTime(user.lastDaily, DAILY_COOLDOWN)}*.`)
        }

        const baseReward = 500 + Math.min(500, Math.floor(Number(user.level) || 0) * 5)
        const reward = Math.floor(baseReward * (1 + getOrderBonus(user, 'daily')))
        user.money += reward
        user.lastDaily = now
        addExperience(user, 25)
        return m.reply(`🎁 Recompensa diaria: *${formatCoins(reward)}* y *25 XP*.`)
    }

    if (['work', 'trabajar', 'chamba', 'ganardinero'].includes(action)) {
        const now = Date.now()
        if (now - user.lastwork < WORK_COOLDOWN) {
            return m.reply(`⏳ Ya trabajaste. Regresa en *${remainingTime(user.lastwork, WORK_COOLDOWN)}*.`)
        }

        const levelBonus = Math.min(500, Math.max(0, Math.floor(Number(user.level) || 0)) * 2)
        const baseReward = 150 + Math.floor(Math.random() * 500) + levelBonus
        const reward = Math.floor(baseReward * (1 + getOrderBonus(user, 'work')))
        const xp = 20 + Math.floor(Math.random() * 61)
        const jobs = [
            'Escoltaste una caravana por el paso montañoso',
            'Reparaste herramientas en el taller de la aldea',
            'Recolectaste hierbas para la sanadora local',
            'Ayudaste a reforzar las defensas del camino',
            'Recuperaste suministros perdidos en el bosque'
        ]

        user.money += reward
        user.lastwork = now
        addExperience(user, xp)
        const job = jobs[Math.floor(Math.random() * jobs.length)]
        return m.reply(`🛠️ ${job}.\n💰 Ganaste *${formatCoins(reward)}* y *${xp} XP*.`)
    }

    if (['order', 'orden', 'faction', 'faccion'].includes(action)) {
        const selected = orderById.get(String(firstArg || '').toLowerCase())
        if (!firstArg) {
            const list = orders.map(order => `• *${order.id}* — ${order.name} (${order.perkLabel})`).join('\n')
            return m.reply(`🏰 *SIETE ÓRDENES*\n${list}\n\nUsa *.order <id>* para unirte. Cambiar de orden cuesta *${formatCoins(ORDER_CHANGE_COST)}*.`)
        }
        if (!selected) return m.reply('❌ Orden desconocida. Consulta las opciones con *.order*.')
        if (user.economyOrder === selected.id) return m.reply(`Ya perteneces a *${selected.name}*.`)
        if (user.economyOrder && user.money < ORDER_CHANGE_COST) {
            return m.reply(`Necesitas *${formatCoins(ORDER_CHANGE_COST)}* para cambiar de orden.`)
        }

        if (user.economyOrder) user.money -= ORDER_CHANGE_COST
        user.economyOrder = selected.id
        return m.reply(`🏰 Te uniste a *${selected.name}*.\n✨ Beneficio: ${selected.perkLabel}.`)
    }

    if (['shop', 'tienda'].includes(action)) {
        const discount = getOrderBonus(user, 'discount')
        const list = shopItems.map(item => {
            const price = Math.max(1, Math.floor(item.price * (1 - discount)))
            return `• *${item.id}* — ${item.name}: ${formatCoins(price)}`
        }).join('\n')
        return m.reply(`🛒 *TIENDA*\n${list}\n\nCompra con *.buy <artículo> [cantidad]*.`)
    }

    if (['buy', 'comprar'].includes(action)) {
        const item = itemById.get(String(firstArg || '').toLowerCase())
        const quantity = parseQuantity(secondArg)
        if (!item) return m.reply('❌ Artículo inválido. Usa *.shop* para ver la tienda.')
        if (!quantity) return m.reply(`❌ La cantidad debe ser un número entre 1 y ${MAX_QUANTITY}.`)

        const unitPrice = Math.max(1, Math.floor(item.price * (1 - getOrderBonus(user, 'discount'))))
        const total = unitPrice * quantity
        if (user.money < total) return m.reply(`No tienes suficientes coronas. Necesitas *${formatCoins(total)}*.`)

        user.money -= total
        user.inventory[item.id] = (user.inventory[item.id] || 0) + quantity
        return m.reply(`✅ Compraste *${quantity} ${item.name}* por *${formatCoins(total)}*.`)
    }

    if (['inventory', 'inv', 'inventario'].includes(action)) {
        const items = Object.entries(user.inventory)
            .filter(([, quantity]) => quantity > 0)
            .map(([itemId, quantity]) => `• *${itemById.get(itemId).name}* ×${quantity}`)
        return m.reply(items.length
            ? `🎒 *INVENTARIO*\n${items.join('\n')}`
            : '🎒 Tu inventario está vacío. Visita *.shop* para comprar artículos.')
    }

    if (['sell', 'vender'].includes(action)) {
        const item = itemById.get(String(firstArg || '').toLowerCase())
        const quantity = parseQuantity(secondArg)
        if (!item) return m.reply('❌ Artículo inválido. Consulta *.inventory* y *.shop*.')
        if (!quantity) return m.reply(`❌ La cantidad debe ser un número entre 1 y ${MAX_QUANTITY}.`)
        if ((user.inventory[item.id] || 0) < quantity) return m.reply('No tienes esa cantidad en tu inventario.')

        const unitPrice = Math.floor(item.sellPrice * (1 + getOrderBonus(user, 'sell')))
        const total = unitPrice * quantity
        user.inventory[item.id] -= quantity
        if (!user.inventory[item.id]) delete user.inventory[item.id]
        user.money += total
        return m.reply(`✅ Vendiste *${quantity} ${item.name}* por *${formatCoins(total)}*.`)
    }

    if (['pay', 'pagar', 'transfer', 'transferir'].includes(action)) {
        const recipientId = m.mentionedJid?.[0] || m.quoted?.sender
        const amount = [firstArg, secondArg].map(Number).find(value => Number.isSafeInteger(value) && value > 0)
        if (!recipientId || !amount) return m.reply('Usa *.pay @usuario <cantidad>* o responde a su mensaje.')
        if (recipientId === m.sender) return m.reply('No puedes transferirte coronas a ti mismo.')
        if (user.money < amount) return m.reply('No tienes suficientes coronas para esa transferencia.')

        const recipient = db.users[recipientId] || (db.users[recipientId] = { money: 0 })
        ensureEconomyUser(recipient)
        user.money -= amount
        recipient.money += amount
        return conn.sendMessage(m.chat, {
            text: `💸 Transferiste *${formatCoins(amount)}* a *@${recipientId.split('@')[0]}*.`,
            mentions: [recipientId]
        }, { quoted: m })
    }

    if (['richest', 'topmoney', 'toporo'].includes(action)) {
        const richest = Object.entries(db.users)
            .filter(([, entry]) => Number.isFinite(Number(entry.money)) && Number(entry.money) > 0)
            .sort((a, b) => Number(b[1].money) - Number(a[1].money))
            .slice(0, 10)
        if (!richest.length) return m.reply('Aún no hay saldos para mostrar.')
        const list = richest.map(([jid, entry], index) =>
            `${index + 1}. *${entry.name || jid.split('@')[0]}* — ${formatCoins(entry.money)}`
        ).join('\n')
        return m.reply(`🏆 *RANKING DE RIQUEZA*\n${list}`)
    }
}

handler.help = [
    'balance', 'daily', 'work', 'order <id>', 'shop', 'buy <artículo> [cantidad]',
    'inventory', 'sell <artículo> [cantidad]', 'pay @usuario <cantidad>', 'richest', 'economy'
]
handler.tags = ['economy']
handler.command = [
    'balance', 'bal', 'saldo', 'money', 'mismonedas',
    'daily', 'diario',
    'work', 'trabajar', 'chamba', 'ganardinero',
    'order', 'orden', 'faction', 'faccion',
    'shop', 'tienda',
    'buy', 'comprar',
    'inventory', 'inv', 'inventario',
    'sell', 'vender',
    'pay', 'pagar', 'transfer', 'transferir',
    'richest', 'topmoney', 'toporo',
    'economy', 'economia'
]

export default handler
