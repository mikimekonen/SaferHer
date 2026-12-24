import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export interface AuthenticatedPrincipal {
  userId: string;
  sessionId: string;
  authTransport: 'cookie' | 'bearer';
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal => {
    const request = ctx.switchToHttp().getRequest<Request & { currentUser?: AuthenticatedPrincipal }>();
    if (!request.currentUser) {
      throw new Error('CurrentUser decorator requires UserAuthGuard');
    }
    return request.currentUser;
  },
);
