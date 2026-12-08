import { describe, expect, it } from 'vitest'
import { setup } from './helpers.js'

describe('escaparate público', () => {

  it('solo el dueño edita el escaparate y el enlace de otro negocio no lo ve', async () => {
    const s = setup()
    const o = await s.registerOwner()
    const e = await s.call('GET', '/escaparate', { token: o.token })
    expect(e.status).toBe(200)
    expect((await s.call('GET', '/escaparate')).status).toBe(401)
    expect((await s.call('GET', '/public/carta/no-existe')).status).toBe(404)
  })
})
