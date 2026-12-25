import { HttpException, HttpStatus } from '@nestjs/common';
import { User } from '@prisma/client';

// for the endpoints of the superadmin, whatever the interface shows
export const assertSuperAdmin = (user?: User) => {
  if (!user?.isSuperAdmin) {
    throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
  }
};
