import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { isValidCoordinates } from '@safeher/shared';

export interface NearbySupportOrgHit {
  id: string;
  distanceMeters: number;
}

@Injectable()
export class SpatialQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async verifyPostgisReady(): Promise<boolean> {
    const result = await this.prisma.$queryRaw<Array<{ version: string }>>`
      SELECT PostGIS_Version() AS version
    `;
    return Boolean(result[0]?.version);
  }

  /**
   * Queries support_organizations within radiusMeters using parameterized PostGIS ST_DWithin.
   * Never interpolates raw user input into SQL.
   */
  async findSupportOrganizationIdsWithinRadius(params: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
    limit?: number;
  }): Promise<NearbySupportOrgHit[]> {
    if (!isValidCoordinates(params.latitude, params.longitude)) {
      throw new Error('Invalid geographic coordinates');
    }
    const clampedRadius = Math.min(Math.max(Math.round(params.radiusMeters), 100), 100_000);
    const clampedLimit = Math.min(Math.max(Math.round(params.limit ?? 50), 1), 100);

    const rows = await this.prisma.$queryRaw<Array<{ id: string; distance_meters: number }>>`
      SELECT
        id::text AS id,
        ST_Distance(
          location,
          ST_SetSRID(ST_MakePoint(${params.longitude}, ${params.latitude}), 4326)::geography
        ) AS distance_meters
      FROM support_organizations
      WHERE is_active = true
        AND location IS NOT NULL
        AND ST_DWithin(
          location,
          ST_SetSRID(ST_MakePoint(${params.longitude}, ${params.latitude}), 4326)::geography,
          ${clampedRadius}
        )
      ORDER BY distance_meters ASC
      LIMIT ${clampedLimit}
    `;

    return rows.map((row) => ({
      id: row.id,
      distanceMeters: Math.round(Number(row.distance_meters)),
    }));
  }

  async isPointWithinJourneyDestination(params: {
    journeyId: string;
    latitude: number;
    longitude: number;
  }): Promise<boolean> {
    if (!isValidCoordinates(params.latitude, params.longitude)) {
      return false;
    }

    const rows = await this.prisma.$queryRaw<Array<{ arrived: boolean }>>`
      SELECT ST_DWithin(
        destination_point,
        ST_SetSRID(ST_MakePoint(${params.longitude}, ${params.latitude}), 4326)::geography,
        arrival_radius_meters
      ) AS arrived
      FROM journeys
      WHERE id = ${params.journeyId}::uuid
        AND destination_point IS NOT NULL
      LIMIT 1
    `;

    return Boolean(rows[0]?.arrived);
  }
}
