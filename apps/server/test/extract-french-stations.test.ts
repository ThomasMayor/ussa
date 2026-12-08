import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stopSchema, TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { extractFrenchStations } from '../scripts/french-stations.ts'

const sample = readFileSync(join(import.meta.dirname, 'fixtures', 'gtfs-stops-sample.txt'), 'utf8')
const header = 'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code,original_stop_id,didok'

describe('extractFrenchStations (research R6, owner decision of 2026-11-19)', () => {
  const stations = extractFrenchStations(sample)

  it('keeps the SNCF stations (ids 8774…) of the Léman Express area, sorted by id', () => {
    expect(stations.map((station) => station.id)).toEqual(['8774363', '8774549', '8774567', '8774600', '8774949'])
  })

  it('gives each station its BPUIC, name, position and the train mode, as a valid stop', () => {
    expect(stations.find((station) => station.id === '8774549')).toEqual({
      id: '8774549',
      name: 'Annemasse',
      latitude: 46.19934409,
      longitude: 6.23640115,
      modes: [TransportMode.Train],
    })
    for (const station of stations) {
      expect(stopSchema.safeParse(station).success).toBe(true)
    }
  })

  it('leaves out the coach stops, which atlas already holds', () => {
    expect(stations.map((station) => station.id)).not.toContain('8715766')
    expect(stations.map((station) => station.id)).not.toContain('8755607')
    expect(stations.map((station) => station.id)).not.toContain('8715815')
  })

  it('leaves out the stations outside the area, parent stations and Swiss stops', () => {
    const ids = stations.map((station) => station.id)
    for (const id of ['8772319', '5457076', 'Parent8774549', 'ch:1:sloid:87387']) {
      expect(ids).not.toContain(id)
    }
  })

  it('reads quoted names that contain a comma, and unquoted fields', () => {
    const text = `${header}\n"8774541","Valleiry, gare",46.10932519,5.96722097,,Parent8774541,,8774541,8774541\n`
    expect(extractFrenchStations(text)).toEqual([
      {
        id: '8774541',
        name: 'Valleiry, gare',
        latitude: 46.10932519,
        longitude: 5.96722097,
        modes: [TransportMode.Train],
      },
    ])
  })

  it('reads an escaped quote inside a quoted name', () => {
    const text = `${header}\n"8774541","Valleiry ""gare""","46.10932519","5.96722097","","","","",""\n`
    expect(extractFrenchStations(text)[0]?.name).toBe('Valleiry "gare"')
  })

  it('marks the stops served only by the coach X33 as bus stops (owner decision of 2026-11-28, live check)', () => {
    const coachStops = ['8774514', '8774516', '8774517', '8774946', '8774947']
    const text = [
      header,
      ...coachStops.map((id) => `"${id}","Arrêt ${id}","46.16983939","5.90627926","","","","",""`),
      '"8774549","Annemasse","46.19934409","6.23640115","","","","",""',
    ].join('\n')

    expect(extractFrenchStations(text).map(({ id, modes }) => [id, modes])).toEqual([
      ['8774514', [TransportMode.Bus]],
      ['8774516', [TransportMode.Bus]],
      ['8774517', [TransportMode.Bus]],
      ['8774549', [TransportMode.Train]],
      ['8774946', [TransportMode.Bus]],
      ['8774947', [TransportMode.Bus]],
    ])
  })

  it('has the five X33 stops as bus stops in the checked-in list, and every other stop as a station', () => {
    const coachStops = ['8774514', '8774516', '8774517', '8774946', '8774947']
    const listed = z
      .array(stopSchema)
      .parse(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', 'french-railway-stations.json'), 'utf8')))

    for (const station of listed) {
      expect([station.id, station.modes]).toEqual([
        station.id,
        coachStops.includes(station.id) ? [TransportMode.Bus] : [TransportMode.Train],
      ])
    }

    expect(listed.filter((station) => coachStops.includes(station.id))).toHaveLength(coachStops.length)
  })

  it.each([
    ['a missing column', 'stop_id,stop_name,stop_lat\n"8774549","Annemasse","46.2"'],
    ['an invalid coordinate', `${header}\n"8774549","Annemasse","north","6.23","","","","",""`],
    ['an unterminated quote', `${header}\n"8774549,"Annemasse","46.2","6.2","","","","",""`],
  ])('fails loudly on %s', (_case, text) => {
    expect(() => extractFrenchStations(text)).toThrow()
  })
})
