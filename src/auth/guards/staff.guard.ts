import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const params = request.params;

    // Check if user is a staff member
    if (user.role !== 'staff') {
      throw new ForbiddenException('Only staff members can perform this action');
    }

    // Check if user is the staff member they're trying to access
    const staffId = params.staffId || request.body.staffId;
    if (!staffId) {
      throw new ForbiddenException('Staff ID is required');
    }

    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: { user: true },
    });

    if (!staff || staff.userId !== user.userId) {
      throw new ForbiddenException('You are not authorized to access this staff member');
    }

    return true;
  }
}