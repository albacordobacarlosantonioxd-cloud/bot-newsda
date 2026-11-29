import { startMathChallenge } from '../../core/math-game.js'

const handler = async (m, { conn }) => startMathChallenge(conn, m)

handler.help = ['math']
handler.tags = ['interaccion']
handler.command = ['math', 'mates', 'matematicas']

export default handler
