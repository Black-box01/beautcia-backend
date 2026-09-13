import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

// Define the type for Cloudinary upload result
type CloudinaryUploadResult = {
  url: string;
  public_id: string;
};

// Safely parse the galleryImages TEXT column (stores a JSON-array string).
// A malformed/legacy value would otherwise throw inside findByOwner/findOne,
// which have no try/catch, surfacing to the mobile app as a 500 on the
// business home screen.
function safeParseGalleryImages(value: any): any[] {
  if (!value) return [];
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
@Injectable()
export class BusinessService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async findAll() {
    try {
      const businesses = await this.databaseService.query(
        `SELECT b.*, b."confirmed" 
         FROM "Business" b`,
      );

      // Add related data and balance to each business
      const businessesWithDetails = await Promise.all(
        businesses.map(async (business) => {
          try {
            const services = await this.databaseService.query(
              'SELECT * FROM "Service" WHERE "businessId" = $1',
              [business.id],
            );

            const staff = await this.databaseService.query(
              'SELECT * FROM "Staff" WHERE "businessId" = $1',
              [business.id],
            );

            const reviews = await this.databaseService.query(
              'SELECT * FROM "Review" WHERE "businessId" = $1',
              [business.id],
            );

            const bookings = await this.databaseService.query(
              'SELECT * FROM "Booking" WHERE "businessId" = $1',
              [business.id],
            );

            const balance = await this.calculateBusinessBalance(business.id);

            const result = {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              website: business.website,
              openingHours: business.openingHours,
              location: business.location,
              rating: business.rating,
              reviewCount: business.reviewCount,
              createdAt: business.createdAt,
              updatedAt: business.updatedAt,
              ownerId: business.ownerId,
              profileImageUrl: business.profileImageUrl,
              serviceLocation: business.serviceLocation,
              serviceArea: business.serviceArea,
              idType: business.idType,
              idFrontUrl: business.idFrontUrl,
              idBackUrl: business.idBackUrl,
              facialVerificationUrl: business.facialVerificationUrl,
              confirmed: business.confirmed,
              workDays: business.workDays,
              workHours: business.workHours,
              accountName: business.accountName,
              accountNumber: business.accountNumber,
              bankName: business.bankName,
              galleryImages: safeParseGalleryImages(business.galleryImages),
              latenessFeeEnabled: business.latenessFeeEnabled ?? false,
              latenessFeeAmount:
                business.latenessFeeAmount !== undefined &&
                business.latenessFeeAmount !== null
                  ? Number(business.latenessFeeAmount)
                  : 0,
              latenessFeeDuration:
                business.latenessFeeDuration !== undefined &&
                business.latenessFeeDuration !== null
                  ? Number(business.latenessFeeDuration)
                  : 10,
              owner: {
                id: business.ownerId,
                role: 'business',
              },
              services,
              staff,
              reviews,
              bookings,
              balance,
            };

            return result;
          } catch (error) {
            console.error(`Error processing business ${business.id}:`, error);
            // Return minimal business data if detailed data fails
            return {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              rating: business.rating,
              reviewCount: business.reviewCount,
              profileImageUrl: business.profileImageUrl,
              confirmed: business.confirmed,
              services: [],
              staff: [],
              reviews: [],
              bookings: [],
              balance: 0,
            };
          }
        }),
      );

      return businessesWithDetails;
    } catch (error) {
      console.error('Error in findAll business service:', error);
      throw error;
    }
  }

  async findOne(id: string) {
    const businesses = await this.databaseService.query(
      `SELECT b.*, b."confirmed" 
       FROM "Business" b 
       WHERE b.id = $1`,
      [id],
    );

    if (businesses.length === 0) {
      throw new NotFoundException(`Business with ID ${id} not found`);
    }

    const business = businesses[0];

    const services = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE "businessId" = $1',
      [business.id],
    );

    const staff = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "businessId" = $1',
      [business.id],
    );

    const reviews = await this.databaseService.query(
      'SELECT * FROM "Review" WHERE "businessId" = $1',
      [business.id],
    );

    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "businessId" = $1',
      [business.id],
    );

    // Calculate balance for the business
    const balance = await this.calculateBusinessBalance(business.id);
    console.log('Business balance:', balance);

    const result = {
      ...business,
      confirmed: business.confirmed,
      city: business.city,
      state: business.state,
      zipCode: business.zipCode,
      serviceAreas: business.serviceAreas,
      serviceArea: business.serviceArea,
      galleryImages: safeParseGalleryImages(business.galleryImages),
      owner: {
        id: business.ownerId,
        role: 'business',
      },
      services,
      staff,
      reviews,
      bookings,
      balance,
    };

    console.log(
      'Final business data to return:',
      JSON.stringify(result, null, 2),
    );
    return result;
  }

  async findByOwner(userId: string) {
    console.log('Finding business by owner ID:', userId);

    const businesses = await this.databaseService.query(
      `SELECT b.*, b."confirmed" 
       FROM "Business" b 
       WHERE b."ownerId" = $1`,
      [userId],
    );

    console.log('Businesses found:', businesses);

    if (businesses.length === 0) {
      console.log('No businesses found for owner ID:', userId);
      return null;
    }

    const business = businesses[0];
    console.log('Selected business:', business);

    const services = await this.databaseService.query(
      'SELECT * FROM "Service" WHERE "businessId" = $1',
      [business.id],
    );
    console.log('Services found:', services);

    const staff = await this.databaseService.query(
      'SELECT * FROM "Staff" WHERE "businessId" = $1',
      [business.id],
    );
    console.log('Staff found:', staff);

    const reviews = await this.databaseService.query(
      'SELECT * FROM "Review" WHERE "businessId" = $1',
      [business.id],
    );
    console.log('Reviews found:', reviews);

    const bookings = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE "businessId" = $1',
      [business.id],
    );
    console.log('Bookings found:', bookings);

    // Calculate balance for the business
    const balance = await this.calculateBusinessBalance(business.id);
    console.log('Business balance:', balance);

    const result = {
      id: business.id,
      name: business.name,
      description: business.description,
      address: business.address,
      city: business.city,
      state: business.state,
      zipCode: business.zipCode,
      phone: business.phone,
      email: business.email,
      website: business.website,
      openingHours: business.openingHours,
      location: business.location,
      rating: business.rating,
      reviewCount: business.reviewCount,
      createdAt: business.createdAt,
      updatedAt: business.updatedAt,
      ownerId: business.ownerId,
      profileImageUrl: business.profileImageUrl,
      serviceLocation: business.serviceLocation,
      serviceAreas: business.serviceAreas,
      serviceArea: business.serviceArea,
      idType: business.idType,
      idFrontUrl: business.idFrontUrl,
      idBackUrl: business.idBackUrl,
      facialVerificationUrl: business.facialVerificationUrl,
      confirmed: business.confirmed,
      workDays: business.workDays,
      workHours: business.workHours,
      accountName: business.accountName,
      accountNumber: business.accountNumber,
      bankName: business.bankName,
      galleryImages: safeParseGalleryImages(business.galleryImages),
      latenessFeeEnabled: business.latenessFeeEnabled ?? false,
      latenessFeeAmount:
        business.latenessFeeAmount !== undefined &&
        business.latenessFeeAmount !== null
          ? Number(business.latenessFeeAmount)
          : 0,
      latenessFeeDuration:
        business.latenessFeeDuration !== undefined &&
        business.latenessFeeDuration !== null
          ? Number(business.latenessFeeDuration)
          : 10,
      owner: {
        id: business.ownerId,
        role: 'business',
      },
      services,
      staff,
      reviews,
      bookings,
      balance,
    };

    console.log(
      'Final business data to return:',
      JSON.stringify(result, null, 2),
    );
    return result;
  }

  async search(options: {
    query?: string;
    category?: string;
    location?: string;
    minRating?: number;
    limit?: number;
    offset?: number;
  }) {
    try {
      const {
        query,
        category,
        location,
        minRating,
        limit = 20,
        offset = 0,
      } = options;

      let sqlQuery = `SELECT b.* 
                      FROM "Business" b`;
      const conditions: string[] = [];
      const values: any[] = [];
      let valueIndex = 1;

      // Build search conditions
      if (query) {
        conditions.push(
          `(b.name ILIKE $${valueIndex} OR b.description ILIKE $${valueIndex} OR b.address ILIKE $${valueIndex} OR b.location ILIKE $${valueIndex})`,
        );
        values.push(`%${query}%`);
        valueIndex++;
      }

      if (location) {
        conditions.push(`b.location ILIKE $${valueIndex}`);
        values.push(`%${location}%`);
        valueIndex++;
      }

      if (minRating) {
        conditions.push(`b.rating >= $${valueIndex}`);
        values.push(minRating);
        valueIndex++;
      }

      if (conditions.length > 0) {
        sqlQuery += ` WHERE ${conditions.join(' AND ')}`;
      }

      sqlQuery += ` ORDER BY b.rating DESC LIMIT $${valueIndex} OFFSET $${valueIndex + 1}`;
      values.push(limit, offset);

      const businesses = await this.databaseService.query(sqlQuery, values);

      // Add related data and balance to each business
      const businessesWithDetails = await Promise.all(
        businesses.map(async (business) => {
          try {
            const services = await this.databaseService.query(
              'SELECT * FROM "Service" WHERE "businessId" = $1',
              [business.id],
            );

            const staff = await this.databaseService.query(
              'SELECT * FROM "Staff" WHERE "businessId" = $1',
              [business.id],
            );

            const reviews = await this.databaseService.query(
              'SELECT * FROM "Review" WHERE "businessId" = $1',
              [business.id],
            );

            const bookings = await this.databaseService.query(
              'SELECT * FROM "Booking" WHERE "businessId" = $1',
              [business.id],
            );

            const balance = await this.calculateBusinessBalance(business.id);

            const result = {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              city: business.city,
              state: business.state,
              zipCode: business.zipCode,
              phone: business.phone,
              email: business.email,
              website: business.website,
              openingHours: business.openingHours,
              location: business.location,
              rating: business.rating,
              reviewCount: business.reviewCount,
              createdAt: business.createdAt,
              updatedAt: business.updatedAt,
              ownerId: business.ownerId,
              profileImageUrl: business.profileImageUrl,
              serviceLocation: business.serviceLocation,
              serviceAreas: business.serviceAreas,
              serviceArea: business.serviceArea,
              idType: business.idType,
              idFrontUrl: business.idFrontUrl,
              idBackUrl: business.idBackUrl,
              facialVerificationUrl: business.facialVerificationUrl,
              confirmed: business.confirmed,
              workDays: business.workDays,
              workHours: business.workHours,
              accountName: business.accountName,
              accountNumber: business.accountNumber,
              bankName: business.bankName,
              owner: {
                id: business.ownerId,
                role: 'business',
              },
              services,
              staff,
              reviews,
              bookings,
              balance,
            };

            return result;
          } catch (error) {
            console.error(`Error processing business ${business.id}:`, error);
            // Return minimal business data if detailed data fails
            return {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              rating: business.rating,
              reviewCount: business.reviewCount,
              profileImageUrl: business.profileImageUrl,
              confirmed: business.confirmed,
              services: [],
              staff: [],
              reviews: [],
              bookings: [],
              balance: 0,
            };
          }
        }),
      );

      return businessesWithDetails;
    } catch (error) {
      console.error('Error in search business service:', error);
      throw error;
    }
  }

  async filterAndSearch(options: {
    query?: string;
    category?: string;
    location?: string;
    minRating?: number;
    limit?: number;
    offset?: number;
  }) {
    const {
      query,
      category,
      location,
      minRating,
      limit = 20,
      offset = 0,
    } = options;

    let sqlQuery = `SELECT b.*, b."confirmed" 
                    FROM "Business" b`;
    const conditions: string[] = [];
    const values: any[] = [];
    let valueIndex = 1;

    // Build search conditions
    if (query) {
      conditions.push(
        `(b.name ILIKE $${valueIndex} OR b.description ILIKE $${valueIndex} OR b.address ILIKE $${valueIndex} OR b.location ILIKE $${valueIndex})`,
      );
      values.push(`%${query}%`);
      valueIndex++;
    }

    if (location) {
      conditions.push(`b.location ILIKE $${valueIndex}`);
      values.push(`%${location}%`);
      valueIndex++;
    }

    if (minRating) {
      conditions.push(`b.rating >= $${valueIndex}`);
      values.push(minRating);
      valueIndex++;
    }

    if (conditions.length > 0) {
      sqlQuery += ` WHERE ${conditions.join(' AND ')}`;
    }

    sqlQuery += ` ORDER BY b.rating DESC LIMIT $${valueIndex} OFFSET $${valueIndex + 1}`;
    values.push(limit, offset);

    const businesses = await this.databaseService.query(sqlQuery, values);

    // Add related data and balance to each business
    const businessesWithDetails = await Promise.all(
      businesses.map(async (business) => {
        const services = await this.databaseService.query(
          'SELECT * FROM "Service" WHERE "businessId" = $1',
          [business.id],
        );

        const staff = await this.databaseService.query(
          'SELECT * FROM "Staff" WHERE "businessId" = $1',
          [business.id],
        );

        const reviews = await this.databaseService.query(
          'SELECT * FROM "Review" WHERE "businessId" = $1',
          [business.id],
        );

        const bookings = await this.databaseService.query(
          'SELECT * FROM "Booking" WHERE "businessId" = $1',
          [business.id],
        );

        const balance = await this.calculateBusinessBalance(business.id);

        const result = {
          id: business.id,
          name: business.name,
          description: business.description,
          address: business.address,
          phone: business.phone,
          email: business.email,
          website: business.website,
          openingHours: business.openingHours,
          location: business.location,
          rating: business.rating,
          reviewCount: business.reviewCount,
          createdAt: business.createdAt,
          updatedAt: business.updatedAt,
          ownerId: business.ownerId,
          profileImageUrl: business.profileImageUrl,
          serviceLocation: business.serviceLocation,
          serviceArea: business.serviceArea,
          idType: business.idType,
          idFrontUrl: business.idFrontUrl,
          idBackUrl: business.idBackUrl,
          facialVerificationUrl: business.facialVerificationUrl,
          confirmed: business.confirmed,
          workDays: business.workDays,
          workHours: business.workHours,
          accountName: business.accountName,
          accountNumber: business.accountNumber,
          bankName: business.bankName,
          owner: {
            id: business.ownerId,

            role: 'business',
          },
          services,
          staff,
          reviews,
          bookings,
          balance,
        };

        console.log('Business profile data:', JSON.stringify(result, null, 2));

        return result;
      }),
    );

    console.log(
      'Filter and search results count:',
      businessesWithDetails.length,
    );
    return businessesWithDetails;
  }

  async getTopRated(limit: number = 10) {
    try {
      const businesses = await this.databaseService.query(
        `SELECT b.*, b."confirmed" 
         FROM "Business" b 
         ORDER BY b.rating DESC, b."reviewCount" DESC 
         LIMIT $1`,
        [limit],
      );

      // Add related data and balance to each business
      const businessesWithDetails = await Promise.all(
        businesses.map(async (business) => {
          try {
            const services = await this.databaseService.query(
              'SELECT * FROM "Service" WHERE "businessId" = $1',
              [business.id],
            );

            const staff = await this.databaseService.query(
              'SELECT * FROM "Staff" WHERE "businessId" = $1',
              [business.id],
            );

            const reviews = await this.databaseService.query(
              'SELECT * FROM "Review" WHERE "businessId" = $1',
              [business.id],
            );

            const bookings = await this.databaseService.query(
              'SELECT * FROM "Booking" WHERE "businessId" = $1',
              [business.id],
            );

            const balance = await this.calculateBusinessBalance(business.id);

            const result = {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              website: business.website,
              openingHours: business.openingHours,
              location: business.location,
              rating: business.rating,
              reviewCount: business.reviewCount,
              createdAt: business.createdAt,
              updatedAt: business.updatedAt,
              ownerId: business.ownerId,
              profileImageUrl: business.profileImageUrl,
              serviceLocation: business.serviceLocation,
              serviceArea: business.serviceArea,
              idType: business.idType,
              idFrontUrl: business.idFrontUrl,
              idBackUrl: business.idBackUrl,
              facialVerificationUrl: business.facialVerificationUrl,
              confirmed: business.confirmed,
              workDays: business.workDays,
              workHours: business.workHours,
              accountName: business.accountName,
              accountNumber: business.accountNumber,
              bankName: business.bankName,
              owner: {
                id: business.ownerId,

                role: 'business',
              },
              services,
              staff,
              reviews,
              bookings,
              balance,
            };

            return result;
          } catch (error) {
            console.error(`Error processing business ${business.id}:`, error);
            // Return minimal business data if detailed data fails
            return {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              rating: business.rating,
              reviewCount: business.reviewCount,
              profileImageUrl: business.profileImageUrl,
              confirmed: business.confirmed,
              services: [],
              staff: [],
              reviews: [],
              bookings: [],
              balance: 0,
            };
          }
        }),
      );

      return businessesWithDetails;
    } catch (error) {
      console.error('Error in getTopRated business service:', error);
      throw error;
    }
  }

  async getByCategory(category: string, limit: number = 20) {
    try {
      const businesses = await this.databaseService.query(
        `SELECT DISTINCT b.*, b."confirmed" 
         FROM "Business" b 
         JOIN "Service" s ON b.id = s."businessId" 
         WHERE s.category ILIKE $1 
         LIMIT $2`,
        [`%${category}%`, limit],
      );

      // Add related data and balance to each business
      const businessesWithDetails = await Promise.all(
        businesses.map(async (business) => {
          try {
            const services = await this.databaseService.query(
              'SELECT * FROM "Service" WHERE "businessId" = $1',
              [business.id],
            );

            const staff = await this.databaseService.query(
              'SELECT * FROM "Staff" WHERE "businessId" = $1',
              [business.id],
            );

            const reviews = await this.databaseService.query(
              'SELECT * FROM "Review" WHERE "businessId" = $1',
              [business.id],
            );

            const bookings = await this.databaseService.query(
              'SELECT * FROM "Booking" WHERE "businessId" = $1',
              [business.id],
            );

            const balance = await this.calculateBusinessBalance(business.id);

            const result = {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              website: business.website,
              openingHours: business.openingHours,
              location: business.location,
              rating: business.rating,
              reviewCount: business.reviewCount,
              createdAt: business.createdAt,
              updatedAt: business.updatedAt,
              ownerId: business.ownerId,
              profileImageUrl: business.profileImageUrl,
              serviceLocation: business.serviceLocation,
              serviceArea: business.serviceArea,
              idType: business.idType,
              idFrontUrl: business.idFrontUrl,
              idBackUrl: business.idBackUrl,
              facialVerificationUrl: business.facialVerificationUrl,
              confirmed: business.confirmed,
              workDays: business.workDays,
              workHours: business.workHours,
              accountName: business.accountName,
              accountNumber: business.accountNumber,
              bankName: business.bankName,
              owner: {
                id: business.ownerId,

                role: 'business',
              },
              services,
              staff,
              reviews,
              bookings,
              balance,
            };

            return result;
          } catch (error) {
            console.error(`Error processing business ${business.id}:`, error);
            // Return minimal business data if detailed data fails
            return {
              id: business.id,
              name: business.name,
              description: business.description,
              address: business.address,
              phone: business.phone,
              email: business.email,
              rating: business.rating,
              reviewCount: business.reviewCount,
              profileImageUrl: business.profileImageUrl,
              confirmed: business.confirmed,
              services: [],
              staff: [],
              reviews: [],
              bookings: [],
              balance: 0,
            };
          }
        }),
      );

      return businessesWithDetails;
    } catch (error) {
      console.error('Error in getByCategory business service:', error);
      throw error;
    }
  }

  /**
   * Get business balance from database
   */
  private async calculateBusinessBalance(businessId: string): Promise<number> {
    try {
      const businesses = await this.databaseService.query(
        'SELECT balance FROM "Business" WHERE id = $1',
        [businessId],
      );

      if (businesses.length === 0) {
        return 0;
      }

      return businesses[0].balance || 0;
    } catch (error) {
      console.error(
        'Error calculating business balance for business ID:',
        businessId,
        error,
      );
      // Return 0 as fallback instead of throwing error
      return 0;
    }
  }

  async updateRating(businessId: string) {
    // Calculate average rating from reviews
    const reviews = await this.databaseService.query(
      'SELECT * FROM "Review" WHERE "businessId" = $1',
      [businessId],
    );

    if (reviews.length === 0) {
      const updatedBusinesses = await this.databaseService.query(
        'UPDATE "Business" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
        [0, 0, businessId],
      );

      return updatedBusinesses[0];
    }

    const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0);
    const averageRating = totalRating / reviews.length;

    const updatedBusinesses = await this.databaseService.query(
      'UPDATE "Business" SET rating = $1, "reviewCount" = $2, "updatedAt" = NOW() WHERE id = $3 RETURNING *',
      [averageRating, reviews.length, businessId],
    );

    return updatedBusinesses[0];
  }

  async updateBusinessProfile(
    businessId: string,
    profileData: {
      name?: string;
      description?: string;
      address?: string;
      city?: string;
      state?: string;
      zipCode?: string;
      phone?: string;
      email?: string;
      website?: string;
      location?: string;
      serviceLocation?: string;
      serviceAreas?: string;
      serviceArea?: number;
      idType?: string;
      workDays?: string;
      workHours?: any;
      accountName?: string;
      accountNumber?: string;
      bankName?: string;
      galleryImages?: string[]; // Add gallery images field
      profileImageUrl?: string;
      rating?: number;
      reviewCount?: number;
      balance?: number;
      confirmed?: boolean;
      openingHours?: string;
      idFrontUrl?: string;
      idBackUrl?: string;
      facialVerificationUrl?: string;
      latenessFeeEnabled?: boolean;
      latenessFeeAmount?: number;
      latenessFeeDuration?: number;
    },
  ) {
    const fields: string[] = [];
    const values: any[] = [];
    let valueIndex = 1;

    // Build dynamic update query
    if (profileData.name !== undefined) {
      fields.push(`"name" = $${valueIndex}`);
      values.push(profileData.name);
      valueIndex++;
    }

    if (profileData.description !== undefined) {
      fields.push(`"description" = $${valueIndex}`);
      values.push(profileData.description);
      valueIndex++;
    }

    if (profileData.address !== undefined) {
      fields.push(`"address" = $${valueIndex}`);
      values.push(profileData.address);
      valueIndex++;
    }

    if (profileData.city !== undefined) {
      fields.push(`"city" = $${valueIndex}`);
      values.push(profileData.city);
      valueIndex++;
    }

    if (profileData.state !== undefined) {
      fields.push(`"state" = $${valueIndex}`);
      values.push(profileData.state);
      valueIndex++;
    }

    if (profileData.zipCode !== undefined) {
      fields.push(`"zipCode" = $${valueIndex}`);
      values.push(profileData.zipCode);
      valueIndex++;
    }

    if (profileData.phone !== undefined) {
      fields.push(`"phone" = $${valueIndex}`);
      values.push(profileData.phone);
      valueIndex++;
    }

    if (profileData.email !== undefined) {
      fields.push(`"email" = $${valueIndex}`);
      values.push(profileData.email);
      valueIndex++;
    }

    if (profileData.website !== undefined) {
      fields.push(`"website" = $${valueIndex}`);
      values.push(profileData.website);
      valueIndex++;
    }

    if (profileData.location !== undefined) {
      fields.push(`"location" = $${valueIndex}`);
      values.push(profileData.location);
      valueIndex++;
    }

    if (profileData.serviceLocation !== undefined) {
      fields.push(`"serviceLocation" = $${valueIndex}`);
      values.push(profileData.serviceLocation);
      valueIndex++;
    }

    if (profileData.serviceAreas !== undefined) {
      fields.push(`"serviceAreas" = $${valueIndex}`);
      values.push(profileData.serviceAreas);
      valueIndex++;
    }

    if (profileData.serviceArea !== undefined) {
      fields.push(`"serviceArea" = $${valueIndex}`);
      values.push(profileData.serviceArea);
      valueIndex++;
    }

    if (profileData.idType !== undefined) {
      fields.push(`"idType" = $${valueIndex}`);
      values.push(profileData.idType);
      valueIndex++;
    }

    if (profileData.workDays !== undefined) {
      fields.push(`"workDays" = $${valueIndex}`);
      values.push(profileData.workDays);
      valueIndex++;
    }

    if (profileData.profileImageUrl !== undefined) {
      fields.push(`"profileImageUrl" = $${valueIndex}`);
      values.push(profileData.profileImageUrl);
      valueIndex++;
    }

    if (profileData.rating !== undefined) {
      fields.push(`"rating" = $${valueIndex}`);
      values.push(parseFloat(profileData.rating as any));
      valueIndex++;
    }

    if (profileData.reviewCount !== undefined) {
      fields.push(`"reviewCount" = $${valueIndex}`);
      values.push(parseInt(profileData.reviewCount as any, 10));
      valueIndex++;
    }

    if (profileData.balance !== undefined) {
      fields.push(`"balance" = $${valueIndex}`);
      values.push(parseFloat(profileData.balance as any));
      valueIndex++;
    }

    if (profileData.confirmed !== undefined) {
      fields.push(`"confirmed" = $${valueIndex}`);
      values.push(String(profileData.confirmed) === 'true');
      valueIndex++;
    }

    if (profileData.openingHours !== undefined) {
      fields.push(`"openingHours" = $${valueIndex}`);
      values.push(profileData.openingHours);
      valueIndex++;
    }

    if (profileData.idFrontUrl !== undefined) {
      fields.push(`"idFrontUrl" = $${valueIndex}`);
      values.push(profileData.idFrontUrl);
      valueIndex++;
    }

    if (profileData.idBackUrl !== undefined) {
      fields.push(`"idBackUrl" = $${valueIndex}`);
      values.push(profileData.idBackUrl);
      valueIndex++;
    }

    if (profileData.facialVerificationUrl !== undefined) {
      fields.push(`"facialVerificationUrl" = $${valueIndex}`);
      values.push(profileData.facialVerificationUrl);
      valueIndex++;
    }

    // Handle work hours as JSON string
    if (profileData.workHours !== undefined) {
      const workHoursString =
        typeof profileData.workHours === 'string'
          ? profileData.workHours
          : JSON.stringify(profileData.workHours);
      fields.push(`"workHours" = $${valueIndex}`);
      values.push(workHoursString);
      valueIndex++;
    }

    // Handle bank details
    if (profileData.accountName !== undefined) {
      fields.push(`"accountName" = $${valueIndex}`);
      values.push(profileData.accountName);
      valueIndex++;
    }

    if (profileData.accountNumber !== undefined) {
      fields.push(`"accountNumber" = $${valueIndex}`);
      values.push(profileData.accountNumber);
      valueIndex++;
    }

    if (profileData.bankName !== undefined) {
      fields.push(`"bankName" = $${valueIndex}`);
      values.push(profileData.bankName);
      valueIndex++;
    }

    // Handle lateness fee fields
    if (profileData.latenessFeeEnabled !== undefined) {
      fields.push(`"latenessFeeEnabled" = $${valueIndex}`);
      values.push(profileData.latenessFeeEnabled);
      valueIndex++;
    }

    if (profileData.latenessFeeAmount !== undefined) {
      fields.push(`"latenessFeeAmount" = $${valueIndex}`);
      values.push(profileData.latenessFeeAmount);
      valueIndex++;
    }

    if (profileData.latenessFeeDuration !== undefined) {
      fields.push(`"latenessFeeDuration" = $${valueIndex}`);
      values.push(profileData.latenessFeeDuration);
      valueIndex++;
    }

    // Handle gallery images as JSON string
    if (profileData.galleryImages !== undefined) {
      fields.push(`"galleryImages" = $${valueIndex}`);
      // Convert array to JSON string for storage
      values.push(JSON.stringify(profileData.galleryImages));
      valueIndex++;
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(businessId);
    const query = `UPDATE "Business" SET ${fields.join(', ')}, "updatedAt" = NOW() WHERE id = $${valueIndex} RETURNING *`;

    const updatedBusinesses = await this.databaseService.query(query, values);

    // Parse galleryImages from JSON string to array like other methods do
    const updatedBusiness = updatedBusinesses[0];
    if (updatedBusiness && updatedBusiness.galleryImages) {
      try {
        updatedBusiness.galleryImages = JSON.parse(
          updatedBusiness.galleryImages,
        );
      } catch (error) {
        console.error('Error parsing galleryImages:', error);
        updatedBusiness.galleryImages = [];
      }
    } else if (updatedBusiness) {
      updatedBusiness.galleryImages = [];
    }

    return updatedBusiness;
  }

  async setWorkHours(
    businessId: string,
    workHours: { [day: string]: { open: string; close: string; breakStart?: string; breakEnd?: string } },
  ) {
    // Less strict validation - just check that we have an ID
    if (
      !businessId ||
      typeof businessId !== 'string' ||
      businessId.length === 0
    ) {
      throw new Error('businessId is required');
    }

    const workHoursString = JSON.stringify(workHours);

    const updatedBusinesses = await this.databaseService.query(
      'UPDATE "Business" SET "workHours" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
      [workHoursString, businessId],
    );

    return updatedBusinesses[0];
  }

  async getWorkHours(businessId: string) {
    // Less strict validation - just check that we have an ID
    if (
      !businessId ||
      typeof businessId !== 'string' ||
      businessId.length === 0
    ) {
      throw new Error('businessId is required');
    }

    const businesses = await this.databaseService.query(
      'SELECT "workHours" FROM "Business" WHERE id = $1',
      [businessId],
    );

    if (businesses.length === 0) {
      throw new NotFoundException(`Business with ID ${businessId} not found`);
    }

    const business = businesses[0];

    if (!business.workHours) {
      return {};
    }

    try {
      return JSON.parse(business.workHours);
    } catch (error) {
      console.error('Error parsing work hours:', error);
      return {};
    }
  }

  async uploadIdImages(
    businessId: string,
    idType: string,
    frontImage: any,
    backImage: any,
    facialImage?: any,
  ) {
    // Less strict validation - just check that we have an ID
    if (
      !businessId ||
      typeof businessId !== 'string' ||
      businessId.length === 0
    ) {
      throw new Error('businessId is required');
    }

    // Debug logging to understand what we're receiving
    console.log('Received frontImage:', frontImage);
    console.log('Received backImage:', backImage);
    console.log('Received facialImage:', facialImage);

    // Fetch current business to get existing values for partial updates
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );

    if (businesses.length === 0) {
      throw new Error(`Business with ID ${businessId} not found`);
    }
    const currentBusiness = businesses[0];

    // Handle URI-based images (from mobile app) by passing them directly to Cloudinary service
    // The Cloudinary service will need to be updated to handle URI uploads

    let frontUploadResult: CloudinaryUploadResult;
    let backUploadResult: CloudinaryUploadResult;
    let facialUploadResult: CloudinaryUploadResult | null = null;

    // Check if frontImage is a URL (existing image) or a file object (new upload)
    if (typeof frontImage === 'string' && frontImage.startsWith('http')) {
      // Existing image URL, use it directly
      console.log('Using existing front image URL:', frontImage);
      frontUploadResult = { url: frontImage, public_id: '' };
    } else if (frontImage) {
      // New file upload - validate it has the required properties
      console.log('Processing new front image upload:', frontImage);
      if (!frontImage.buffer && !frontImage.path && !frontImage.uri) {
        throw new Error(
          'Front image file format not supported. Must have buffer, path, or uri property.',
        );
      }
      frontUploadResult = await this.cloudinaryService.uploadImage(frontImage);
    } else {
      // Use existing from DB if available, otherwise null (but currently required fields in DB might fail if null?)
      // Assuming front/back are nullable in DB or we want to preserve existing
      frontUploadResult = { url: currentBusiness.idFrontUrl, public_id: '' };
    }

    // Check if backImage is a URL (existing image) or a file object (new upload)
    if (typeof backImage === 'string' && backImage.startsWith('http')) {
      // Existing image URL, use it directly
      console.log('Using existing back image URL:', backImage);
      backUploadResult = { url: backImage, public_id: '' };
    } else if (backImage) {
      // New file upload - validate it has the required properties
      console.log('Processing new back image upload:', backImage);
      if (!backImage.buffer && !backImage.path && !backImage.uri) {
        throw new Error(
          'Back image file format not supported. Must have buffer, path, or uri property.',
        );
      }
      backUploadResult = await this.cloudinaryService.uploadImage(backImage);
    } else {
      // Use existing from DB
      backUploadResult = { url: currentBusiness.idBackUrl, public_id: '' };
    }

    // Check if facialImage is provided and whether it's a URL or file object
    if (facialImage) {
      if (typeof facialImage === 'string' && facialImage.startsWith('http')) {
        // Existing image URL, use it directly
        console.log('Using existing facial image URL:', facialImage);
        facialUploadResult = { url: facialImage, public_id: '' };
      } else {
        // New file upload - validate it has the required properties
        console.log('Processing new facial image upload:', facialImage);
        if (!facialImage.buffer && !facialImage.path && !facialImage.uri) {
          throw new Error(
            'Facial image file format not supported. Must have buffer, path, or uri property.',
          );
        }
        facialUploadResult =
          await this.cloudinaryService.uploadImage(facialImage);
      }
    } else if (currentBusiness.facialVerificationUrl) {
      // Preserve existing facial image if not provided
      facialUploadResult = {
        url: currentBusiness.facialVerificationUrl,
        public_id: '',
      };
    }

    // Update business record with image URLs and ID type
    const updatedBusinesses = await this.databaseService.query(
      'UPDATE "Business" SET "idType" = $1, "idFrontUrl" = $2, "idBackUrl" = $3, "facialVerificationUrl" = $4, "updatedAt" = NOW() WHERE id = $5 RETURNING *',
      [
        idType,
        frontUploadResult.url,
        backUploadResult.url,
        facialUploadResult ? facialUploadResult.url : null,
        businessId,
      ],
    );

    return {
      ...updatedBusinesses[0],
      idFrontUrl: frontUploadResult.url,
      idBackUrl: backUploadResult.url,
      facialVerificationUrl: facialUploadResult ? facialUploadResult.url : null,
    };
  }

  async uploadGalleryImage(image: any) {
    return this.cloudinaryService.uploadImage(image);
  }

  async deleteGalleryImage(imageUrl: string) {
    // Extract public ID from Cloudinary URL
    // Cloudinary URL format: https://res.cloudinary.com/{cloud_name}/image/upload/{version}/{public_id}.{extension}
    try {
      const urlParts = imageUrl.split('/');
      const publicIdWithExtension = urlParts[urlParts.length - 1];
      const publicId = publicIdWithExtension.split('.')[0];

      await this.cloudinaryService.deleteImage(publicId);
    } catch (error) {
      console.error('Error deleting image from Cloudinary:', error);
      // Don't throw error as we still want to remove the image from our database
    }
  }

  /**
   * Get all withdrawals for a business
   */
  async getBusinessWithdrawals(businessId: string) {
    const withdrawals = await this.databaseService.query(
      'SELECT * FROM "Withdrawal" WHERE "businessId" = $1 ORDER BY "createdAt" DESC',
      [businessId],
    );

    return withdrawals;
  }

  async updateBusinessConfirmation(businessId: string, confirmed: boolean) {
    const updatedBusinesses = await this.databaseService.query(
      'UPDATE "Business" SET "confirmed" = $1, "updatedAt" = NOW() WHERE id = $2 RETURNING *',
      [confirmed, businessId],
    );

    if (updatedBusinesses.length === 0) {
      throw new Error(`Business with ID ${businessId} not found`);
    }

    const updatedBusiness = updatedBusinesses[0];

    // Parse galleryImages from JSON string to array like other methods do
    if (updatedBusiness && updatedBusiness.galleryImages) {
      try {
        updatedBusiness.galleryImages = JSON.parse(
          updatedBusiness.galleryImages,
        );
      } catch (error) {
        console.error('Error parsing galleryImages:', error);
        updatedBusiness.galleryImages = [];
      }
    } else if (updatedBusiness) {
      updatedBusiness.galleryImages = [];
    }

    return updatedBusiness;
  }

  async deleteBusiness(businessId: string) {
    console.log('Deleting business:', businessId);

    try {
      // Check if business exists
      const businesses = await this.databaseService.query(
        'SELECT id FROM "Business" WHERE id = $1',
        [businessId],
      );

      if (businesses.length === 0) {
        throw new NotFoundException(`Business with ID ${businessId} not found`);
      }

      // Delete the business (related records should cascade delete if properly configured)
      await this.databaseService.query('DELETE FROM "Business" WHERE id = $1', [
        businessId,
      ]);

      return { id: businessId };
    } catch (error) {
      console.error('Error deleting business:', error);
      throw error;
    }
  }
}
