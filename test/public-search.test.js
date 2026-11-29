import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import githubSearchHandler from '../cmds/utilidades/githubsearch.js'
import animeInfoHandler from '../cmds/utilidades/infoanime.js'
import { getCommand } from '../core/loader.js'

const originalFetch = global.fetch

afterEach(() => {
    global.fetch = originalFetch
})

function commandContext(text) {
    const replies = []
    return {
        replies,
        message: { reply: async value => replies.push(value) },
        context: { text }
    }
}

test('GitHub repository search requests a bounded result set and formats matches', async () => {
    let request
    global.fetch = async (url, options) => {
        request = { url: new URL(url), options }
        return new Response(JSON.stringify({
            items: [{
                full_name: 'example/whatsapp-bot',
                description: 'A bot\nfor groups',
                stargazers_count: 123,
                language: 'JavaScript',
                html_url: 'https://github.com/example/whatsapp-bot'
            }]
        }), { status: 200 })
    }
    const command = commandContext('whatsapp bot')

    await githubSearchHandler(command.message, command.context)

    assert.equal(request.url.pathname, '/search/repositories')
    assert.equal(request.url.searchParams.get('q'), 'whatsapp bot')
    assert.equal(request.url.searchParams.get('per_page'), '5')
    assert.equal(request.options.headers['User-Agent'], 'CharlyBot')
    assert.match(command.replies[0], /example\/whatsapp-bot/)
    assert.match(command.replies[0], /123/)
})

test('anime search formats Jikan results and reports rate limits', async () => {
    let requestUrl
    global.fetch = async url => {
        requestUrl = new URL(url)
        return new Response(JSON.stringify({
            data: [{
                title: 'Fullmetal Alchemist',
                year: 2009,
                score: 9.1,
                episodes: 64,
                status: 'Finished Airing',
                synopsis: 'Two brothers search for a way to restore their bodies.',
                url: 'https://myanimelist.net/anime/5114'
            }]
        }), { status: 200 })
    }
    const command = commandContext('Fullmetal Alchemist')
    await animeInfoHandler(command.message, command.context)

    assert.equal(requestUrl.pathname, '/v4/anime')
    assert.equal(requestUrl.searchParams.get('q'), 'Fullmetal Alchemist')
    assert.match(command.replies[0], /Fullmetal Alchemist/)
    assert.match(command.replies[0], /9\.1/)

    global.fetch = async () => new Response('', { status: 429 })
    const limited = commandContext('anime')
    await animeInfoHandler(limited.message, limited.context)
    assert.match(limited.replies[0], /ocupado/)
})

test('public search commands validate input and are registered', async () => {
    const empty = commandContext('')
    await githubSearchHandler(empty.message, empty.context)
    assert.match(empty.replies[0], /Escribe qué repositorio/)

    assert.equal(await getCommand('githubsearch'), githubSearchHandler)
    assert.equal(await getCommand('ghsearch'), githubSearchHandler)
    assert.equal(await getCommand('infoanime'), animeInfoHandler)
    assert.equal(await getCommand('animeinfo'), animeInfoHandler)
})
