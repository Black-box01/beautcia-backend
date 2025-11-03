import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class BusinessOwnerGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const params = request.params;

    // Check if user is a business owner
    if (user.role !== 'business') {
      throw new ForbiddenException('Only business owners can perform this action');
    }

    // Check if user owns the business they're trying to access
    const businessId = params.businessId || request.body.businessId;
    if (!businessId) {
      throw new ForbiddenException('Business ID is required');
    }

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business || business.ownerId !== user.userId) {
      throw new ForbiddenException('You do not own this business');
    }

    return true;
  }
}