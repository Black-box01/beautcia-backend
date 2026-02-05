import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class BusinessOwnerGuard implements CanActivate {
  private readonly logger = new Logger(BusinessOwnerGuard.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const params = request.params;

    this.logger.log(
      `BusinessOwnerGuard checking access for user: ${JSON.stringify(user)}`,
    );
    this.logger.log(`Request params: ${JSON.stringify(params)}`);
    this.logger.log(`Request body: ${JSON.stringify(request.body)}`);

    // Check if user is a business owner
    if (user.role !== 'business') {
      this.logger.warn(
        `User with role ${user.role} is not authorized for business actions`,
      );
      throw new ForbiddenException(
        'Only business owners can perform this action',
      );
    }

    // Check if user owns the business they're trying to access
    const businessId = params.businessId || request.body.businessId;
    if (!businessId) {
      this.logger.warn('Business ID is required but not provided');
      throw new ForbiddenException('Business ID is required');
    }

    this.logger.log(
      `Checking if user ${user.userId} owns business ${businessId}`,
    );

    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );

    this.logger.log(`Business query result: ${JSON.stringify(businesses)}`);

    if (businesses.length === 0) {
      this.logger.warn(`Business ${businessId} not found`);
      throw new ForbiddenException('Business not found');
    }

    if (businesses[0].ownerId !== user.userId) {
      this.logger.warn(
        `User ${user.userId} does not own business ${businessId}. Business owner is ${businesses[0].ownerId}`,
      );
      throw new ForbiddenException('You do not own this business');
    }

    this.logger.log(
      `Authorization granted for user ${user.userId} to access business ${businessId}`,
    );
    return true;
  }
}
