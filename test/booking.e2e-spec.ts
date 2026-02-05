import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { BookingModule } from '../src/bookings/booking.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';

describe('BookingController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let clientToken: string;
  let businessToken: string;
  let clientId: string;
  let businessId: string;
  let serviceId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [BookingModule, PrismaModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Clean up database before each test
    await prisma.booking.deleteMany();
    await prisma.service.deleteMany();
    await prisma.business.deleteMany();
    await prisma.user.deleteMany();

    // Create test users
    const client = await prisma.user.create({
      data: {
        email: 'client@example.com',
        password: 'password',
        name: 'Test Client',
        role: 'client',
      },
    });

    const businessOwner = await prisma.user.create({
      data: {
        email: 'business@example.com',
        password: 'password',
        name: 'Test Business Owner',
        role: 'business',
      },
    });

    clientId = client.id;
    businessId = businessOwner.id;

    // Create test business
    const business = await prisma.business.create({
      data: {
        name: 'Test Business',
        owner: {
          connect: { id: businessOwner.id },
        },
      },
    });

    businessId = business.id;

    // Create test service
    const service = await prisma.service.create({
      data: {
        name: 'Test Service',
        category: 'Test Category',
        price: 100,
        business: {
          connect: { id: business.id },
        },
      },
    });

    serviceId = service.id;

    // Generate JWT tokens
    clientToken = jwtService.sign({
      userId: client.id,
      email: client.email,
      role: client.role,
    });

    businessToken = jwtService.sign({
      userId: businessOwner.id,
      email: businessOwner.email,
      role: businessOwner.role,
    });
  });

  it('/bookings (POST) - should create a booking', () => {
    return request
      .default(app.getHttpServer())
      .post('/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        serviceId: serviceId,
        date: new Date(Date.now() + 86400000).toISOString(), // Tomorrow
      })
      .expect(201);
  });

  it('/bookings/my-bookings (GET) - should get client bookings', async () => {
    // Create a booking first
    await prisma.booking.create({
      data: {
        date: new Date(Date.now() + 86400000),
        client: {
          connect: { id: clientId },
        },
        service: {
          connect: { id: serviceId },
        },
        business: {
          connect: { id: businessId },
        },
      },
    });

    return request
      .default(app.getHttpServer())
      .get('/bookings/my-bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveLength(1);
        expect(res.body[0].serviceId).toBe(serviceId);
      });
  });

  it('/bookings/:id (GET) - should get a specific booking', async () => {
    // Create a booking first
    const booking = await prisma.booking.create({
      data: {
        date: new Date(Date.now() + 86400000),
        client: {
          connect: { id: clientId },
        },
        service: {
          connect: { id: serviceId },
        },
        business: {
          connect: { id: businessId },
        },
      },
    });

    return request
      .default(app.getHttpServer())
      .get(`/bookings/${booking.id}`)
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.id).toBe(booking.id);
      });
  });
});
