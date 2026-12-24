import { Injectable, OnModuleInit } from '@nestjs/common';
import * as argon2 from 'argon2';

const ARGON2_OPTIONS = {
  raw: false as const,
  type: argon2.argon2id as 2,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

@Injectable()
export class PasswordService implements OnModuleInit {
  private dummyHash: string | null = null;

  async onModuleInit(): Promise<void> {
    await this.ensureDummyHash();
  }

  async hash(plaintextPassword: string): Promise<string> {
    return argon2.hash(plaintextPassword, ARGON2_OPTIONS);
  }

  async verify(storedHash: string, candidatePassword: string): Promise<boolean> {
    try {
      return await argon2.verify(storedHash, candidatePassword);
    } catch {
      return false;
    }
  }

  /**
   * Executes an Argon2id verification even when the user account does not exist,
   * reducing observable response-time differences for account enumeration.
   */
  async verifyOrDummy(storedHash: string | null | undefined, candidatePassword: string): Promise<boolean> {
    if (!storedHash) {
      const dummy = await this.ensureDummyHash();
      await this.verify(dummy, candidatePassword);
      return false;
    }
    return this.verify(storedHash, candidatePassword);
  }

  private async ensureDummyHash(): Promise<string> {
    if (!this.dummyHash) {
      this.dummyHash = await argon2.hash('SafeHer-Timing-Guard-Dummy-Value!', ARGON2_OPTIONS);
    }
    return this.dummyHash;
  }
}
