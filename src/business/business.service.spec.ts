import { Test, TestingModule } from '@nestjs/testing';
import { BusinessService } from './business.service';
import { PrismaService } from '../prisma/prisma.service';

describe('BusinessService', () => {
  let service: BusinessService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessService,
        {
          provide: PrismaService,
          useValue: {
            business: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<BusinessService>(BusinessService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should return an array of businesses', async () => {
      const result = [
        {
          id: '1',
          name: 'Test Business',
          description: 'A test business',
        },
      ];
      
      (prisma.business.findMany as jest.Mock).mockResolvedValue(result);

      expect(await service.findAll()).toBe(result);
    });
  });

  describe('findOne', () => {
    it('should return a single business', async () => {
      const result = {
        id: '1',
        name: 'Test Business',
        description: 'A test business',
      };
      
      (prisma.business.findUnique as jest.Mock).mockResolvedValue(result);

      expect(await service.findOne('1')).toBe(result);
    });

    it('should throw an error if business is not found', async () => {
      (prisma.business.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.findOne('1')).rejects.toThrow('Business with ID 1 not found');
    });
  });
});