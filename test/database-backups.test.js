import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { createDatabaseBackup } from '../core/system/initdb.js'

test('database saves atomically replace an existing file on the current platform', () => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-db-save-'))
    const initDatabaseUrl = new URL('../core/system/initdb.js', import.meta.url).href
    const script = `import { saveDatabase } from ${JSON.stringify(initDatabaseUrl)}; global.db = { value: 1 }; saveDatabase(); global.db = { value: 2 }; saveDatabase();`

    try {
        const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
            cwd: temporaryDirectory,
            encoding: 'utf8'
        })
        assert.equal(result.status, 0, result.stderr)
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(temporaryDirectory, 'database.json'), 'utf8')), { value: 2 })
    } finally {
        fs.rmSync(temporaryDirectory, { recursive: true, force: true })
    }
})

test('database backups are daily, immutable for the same date, and retain only the newest four', () => {
    const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-db-backups-'))
    const sourcePath = path.join(temporaryDirectory, 'database.json')
    const backupDirectory = path.join(temporaryDirectory, 'backups')

    try {
        fs.writeFileSync(sourcePath, 'snapshot day 1')
        const firstBackup = createDatabaseBackup({
            sourcePath,
            backupDirectory,
            now: new Date('2026-01-01T12:00:00Z'),
            retention: 4
        })

        fs.writeFileSync(sourcePath, 'changed later on day 1')
        assert.equal(createDatabaseBackup({
            sourcePath,
            backupDirectory,
            now: new Date('2026-01-01T20:00:00Z'),
            retention: 4
        }), firstBackup)
        assert.equal(fs.readFileSync(firstBackup, 'utf8'), 'snapshot day 1')

        for (let day = 2; day <= 6; day++) {
            fs.writeFileSync(sourcePath, `snapshot day ${day}`)
            createDatabaseBackup({
                sourcePath,
                backupDirectory,
                now: new Date(`2026-01-${String(day).padStart(2, '0')}T12:00:00Z`),
                retention: 4
            })
        }

        assert.deepEqual(fs.readdirSync(backupDirectory).sort(), [
            'database-2026-01-03.json',
            'database-2026-01-04.json',
            'database-2026-01-05.json',
            'database-2026-01-06.json'
        ])
    } finally {
        fs.rmSync(temporaryDirectory, { recursive: true, force: true })
    }
})
