import * as z from 'zod/mini'
import { latitudeSchema, longitudeSchema, nonEmptyStringSchema, stopSchema } from './api-schema.ts'
import { isMapStopsBoxAllowed, maximumMapStops } from './map-area.ts'

export const maximumPlatformDesignationLength = 8

export const mapStopsRequestSchema = z
  .strictObject({
    south: latitudeSchema,
    west: longitudeSchema,
    north: latitudeSchema,
    east: longitudeSchema,
  })
  .check(z.refine(isMapStopsBoxAllowed))

export const mapPlatformSchema = z.object({
  designation: nonEmptyStringSchema.check(z.maxLength(maximumPlatformDesignationLength)),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
})

export const mapStopSchema = z.extend(stopSchema, {
  platforms: z.array(mapPlatformSchema),
})

export const mapStopsResponseSchema = z.object({
  stops: z.array(mapStopSchema).check(z.maxLength(maximumMapStops)),
})

export type MapStopsRequest = z.infer<typeof mapStopsRequestSchema>
export type MapPlatform = z.infer<typeof mapPlatformSchema>
export type MapStop = z.infer<typeof mapStopSchema>
export type MapStopsResponse = z.infer<typeof mapStopsResponseSchema>
