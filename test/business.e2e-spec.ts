import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { BusinessModule } from '../src/business/business.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('BusinessController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [BusinessModule, PrismaModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Clean up database before each test
    await prisma.business.deleteMany();
    await prisma.user.deleteMany();
  });

  it('/businesses (GET)', () => {
    return request
      .default(app.getHttpServer())
      .get('/businesses')
      .expect(200)
      .expect([]);
  });

  it('/businesses/top-rated (GET)', async () => {
    // Create test user
    const user = await prisma.user.create({
      data: {
        email: 'test@example.com',
        password: 'password',
        name: 'Test User',
      },
    });

    // Create test business
    await prisma.business.create({
      data: {
        name: 'Test Business',
        rating: 4.5,
        owner: {
          connect: { id: user.id },
        },
      },
    });

    return request
      .default(app.getHttpServer())
      .get('/businesses/top-rated')
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveLength(1);
        expect(res.body[0].name).toBe('Test Business');
      });
  });

  it('/businesses/search?q=test (GET)', async () => {
    // Create test user
    const user = await prisma.user.create({
      data: {
        email: 'test2@example.com',
        password: 'password',
        name: 'Test User 2',
      },
    });

    // Create test business
    await prisma.business.create({
      data: {
        name: 'Test Business',
        description: 'A test business for testing',
        owner: {
          connect: { id: user.id },
        },
      },
    });

    return request
      .default(app.getHttpServer())
      .get('/businesses/search?q=test')
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveLength(1);
        expect(res.body[0].name).toBe('Test Business');
      });
  });
});
