import type { FastifyPluginCallback } from 'fastify'
import type { DeparturesService } from '../departures/departures-service.ts'
import type { TileRelay } from '../map/tile-relay.ts'
import type { StopIndexStore } from '../stop-index/stop-index.ts'
import type { TotalsCounter } from '../totals/totals.ts'
import { accessCheckRoute } from './access-check.ts'
import { mapStopsRoutes } from './map-stops.ts'
import { mapTilesRoutes } from './map-tiles.ts'
import { nearbyRoutes } from './nearby.ts'
import { stopDeparturesRoutes } from './stop-departures.ts'
import { stopSearchRoutes } from './stop-search.ts'

export interface V1RouteDependencies {
  stopIndex: Pick<StopIndexStore, 'current'>
  departures: DeparturesService
  tileRelay?: Pick<TileRelay, 'tile'>
  now?: () => number
  totals?: TotalsCounter
}

export function v1Routes(dependencies: V1RouteDependencies): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.register(accessCheckRoute)
    v1.register(nearbyRoutes(dependencies))
    v1.register(stopSearchRoutes(dependencies))
    v1.register(stopDeparturesRoutes(dependencies))
    v1.register(mapStopsRoutes(dependencies))

    if (dependencies.tileRelay !== undefined) {
      v1.register(
        mapTilesRoutes({
          tileRelay: dependencies.tileRelay,
          ...(dependencies.totals === undefined ? {} : { totals: dependencies.totals }),
        }),
      )
    }

    done()
  }
}
