import { startTrivia } from '../../core/trivia.js'

const handler = async (m, { conn }) => startTrivia(conn, m)

handler.help = ['trivia', 'acertijo']
handler.tags = ['interaccion']
handler.command = ['trivia', 'acertijo', 'acert', 'adivinanza']

export default handler
