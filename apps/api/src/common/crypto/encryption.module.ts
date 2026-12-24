import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppEnv } from '../config/env.schema';
import { EncryptionService } from './encryption.service';

@Global()
@Module({
  providers: [
    {
      provide: EncryptionService,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<AppEnv, true>) => {
        const keyV1 = Buffer.from(
          configService.get('DATA_ENCRYPTION_KEY_V1', { infer: true }),
          'base64',
        );
        const keyV2Raw = configService.get('DATA_ENCRYPTION_KEY_V2', { infer: true });
        const keys: Record<number, Buffer> = { 1: keyV1 };
        if (keyV2Raw) {
          keys[2] = Buffer.from(keyV2Raw, 'base64');
        }

        const activeVersion = configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true });
        const blindIndexHmacKey = Buffer.from(
          configService.get('BLIND_INDEX_HMAC_KEY', { infer: true }),
          'base64',
        );

        return new EncryptionService({
          activeVersion,
          encryptionKeys: keys,
          blindIndexHmacKey,
        });
      },
    },
  ],
  exports: [EncryptionService],
})
export class EncryptionModule {}
