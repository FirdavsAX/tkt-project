import { connect } from 'node:net'
import pg from 'pg'
import { WebSocketServer } from 'ws'
import { databaseUrl, ports } from './settings'

const url = new URL(databaseUrl)
const name = url.pathname.slice(1)

/** Drops what an earlier run left and creates an empty database. */
export async function recreateDatabase() {
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !name.endsWith('_e2e')) {
    throw new Error('The browser tests only use a local database whose name ends with _e2e')
  }
  const server = new URL(url)
  server.pathname = '/postgres'
  const client = new pg.Client(server.href)
  await client.connect()
  await client.query(`drop database if exists ${pg.escapeIdentifier(name)} with (force)`)
  await client.query(`create database ${pg.escapeIdentifier(name)}`)
  await client.end()
}

/** Neon's driver speaks PostgreSQL over a WebSocket. This passes it on to the local server. */
export function startDatabaseProxy() {
  new WebSocketServer({ host: 'localhost', port: ports.database }).on('connection', (socket) => {
    const database = connect(Number(url.port || 5432), url.hostname)
    socket.on('message', (data: Buffer) => database.write(data))
    socket.on('close', () => database.end())
    socket.on('error', () => database.destroy())
    database.on('data', (data) => socket.send(data))
    database.on('close', () => socket.close())
    database.on('error', () => socket.close())
  })
}
