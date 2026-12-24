import { Global, Module } from '@nestjs/common';
import { SpatialQueryService } from './spatial-query.service';

@Global()
@Module({
  providers: [SpatialQueryService],
  exports: [SpatialQueryService],
})
export class SpatialModule {}
